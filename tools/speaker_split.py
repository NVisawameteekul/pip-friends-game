"""Find where one speaker stops and the next starts inside a recorded paragraph (used by trim_tags.py)."""
import json, sys, subprocess, re, numpy as np
from functools import lru_cache
SR = 16000; HOP = 160
ROOT = str(__import__('pathlib').Path(__file__).resolve().parent.parent)

def load(p):
    raw = subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-ac','1','-ar',str(SR),'-f','s16le','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.int16).astype(np.float32)/32768

def frames(x):
    fr = x[:len(x)//HOP*HOP].reshape(-1,HOP); rms = np.sqrt((fr**2).mean(1))
    # f0 per 10 ms using 40 ms windows (voiced frames only)
    f0 = np.zeros(len(fr)); n = 640; lo, hi = SR//500, SR//70
    for k in range(0, len(fr)-4):
        if rms[k] < 0.02: continue
        w = x[k*HOP:k*HOP+n]; w = w - w.mean()
        ac = np.correlate(w, w, 'full')[n-1:]
        if ac[0] <= 0: continue
        j = lo + int(np.argmax(ac[lo:hi]))
        if ac[j]/ac[0] > 0.5: f0[k] = SR/j
    return rms, f0

def quiet(rms, thr=0.01):
    q = rms < thr; runs=[]; i=0
    while i < len(q):
        if q[i]:
            j=i
            while j<len(q) and q[j]: j+=1
            runs.append((i*HOP/SR, j*HOP/SR)); i=j
        else: i+=1
    return runs

def weight(t, lang):
    if lang == 'th': return len(re.sub(r'\s|[“”"!?.,…]', '', t)) * 0.075 + 0.25
    return len(re.findall(r"[A-Za-z0-9']+", t)) * 0.33 + 0.25

def seg_pitch(f0, a, b):
    v = f0[int(a*100):int(b*100)]; v = v[v > 0]
    return float(np.median(np.log2(v))) if len(v) >= 8 else None

def split(units, s, e, runs, f0, lang, gap_ref):
    """units: list of texts. Returns list of (start,end) per unit, and a confidence note."""
    k = len(units)
    cands = [r for r in runs if r[0] > s+0.05 and r[1] < e-0.05 and r[1]-r[0] >= 0.08]
    if len(cands) < k-1: return None, 'too few pauses'
    W = np.array([weight(u, lang) for u in units]); tot = e - s
    best = {}
    # dp over (unit index, candidate index of its end)
    import math
    INF = 1e9
    m = len(cands)
    # boundaries: start= s, ends = cands chosen, last end = e
    def segcost(i, a, b, gapbefore):
        exp = W[i]/W.sum()*tot
        c = ((b-a) - exp)**2 / (exp + 0.6)
        return c
    @lru_cache(None)
    def go(i, c0):  # unit i starts after candidate c0 (-1 = paragraph start)
        a = s if c0 < 0 else cands[c0][1]
        if i == k-1: return segcost(i, a, e, None), ()
        bestv = (INF, ())
        for c in range(c0+1, m-(k-2-i)):
            b = cands[c][0]
            v = segcost(i, a, b, None) - 2.0*min(cands[c][1]-cands[c][0], gap_ref*1.3)
            pa = seg_pitch(f0, a, b); pb_end = cands[c+1][0] if c+1 < m else e
            pb = seg_pitch(f0, cands[c][1], pb_end)
            if pa is not None and pb is not None: v -= 1.2*min(abs(pa-pb), 0.6)
            r, path = go(i+1, c)
            if v + r < bestv[0]: bestv = (v + r, (c,) + path)
        return bestv
    v, path = go(0, -1)
    if v >= INF: return None, 'no split'
    edges = [s] + [x for c in path for x in cands[c]] + [e]
    return [(edges[2*i], edges[2*i+1]) for i in range(k)], 'ok'
