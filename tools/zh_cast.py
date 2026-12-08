#!/usr/bin/env python3
"""Chinese storybook narration with a voice per character.

The book is cut into units (one speaker's words inside one paragraph). Units are grouped by voice into
batches, each batch is one text for the speech engine with a two-second pause marker (<#2#>) between
units. A finished batch recording is cut back into units at those pauses, and the units are put together
again in story order, which also gives the exact paragraph times for data/book/timing-zh.json.

    python3 tools/zh_cast.py plan <work folder>                  write batch texts and plan.json
    python3 tools/zh_cast.py fetch <work folder> <batch> <url>   download one batch recording and check it
    python3 tools/zh_cast.py save <work folder> <batch> <file>   same, from a stored result file
    python3 tools/zh_cast.py status <work folder>                which batches are still missing
    python3 tools/zh_cast.py build <work folder> [--chapters 1-22] [--install]
                                                                 make chapter MP3s and the timing file
    python3 tools/zh_cast.py samples <work folder> <out folder>  one short clip per character

Needs numpy and ffmpeg.
"""
import argparse, base64, json, re, subprocess, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 24000
MARK = '<#2#>'
V = 'Chinese (Mandarin)_'
# speaker -> (voice, semitones). 'all' is spoken by the three friends together.
CAST = {
    'narrator': ('Sweet_Lady', 0),
    'pip': ('Pure-hearted_Boy', 3), 'coral': ('Crisp_Girl', 3), 'otto': ('Cute_Spirit', 0),
    'nori': ('Soft_Girl', 1), 'moku': ('Straightforward_Boy', -1),
    'philosopher': ('Humorous_Elder', 0), 'suriya': ('Gentleman', 0), 'chandra': ('Warm_Girl', 0),
    'parrot': ('Radio_Host', 2), 'bram': ('Male_Announcer', 0), 'spider': ('Kind-hearted_Elder', -2),
    'pajinko': ('Stubborn_Friend', 0), 'tom': ('Gentle_Youth', 2), 'kaia': ('Warm_Bestie', 0),
    'ansel': ('Lyrical_Voice', 0), 'turtle': ('Humorous_Elder', -3), 'flara': ('Mature_Woman', 0),
    'dusk': ('Reliable_Executive', 0), 'grumble': ('Reliable_Executive', -2), 'glim': ('Straightforward_Boy', 4),
    'king': ('Lyrical_Voice', -1), 'queen': ('Wise_Women', 0), 'penguin_elder': ('Humorous_Elder', -2),
    'cricket_conductor': ('Radio_Host', 4), 'demon_girl': ('Soft_Girl', -1), 'pip_mum': ('Warm_Bestie', -1),
    'coral_mum': ('Wise_Women', 1), 'pip_dad': ('Gentleman', -2), 'coral_dad': ('Male_Announcer', -2),
    'small_runner': ('Warm_Girl', 2), 'sela': ('Crisp_Girl', 1), 'old_athlete': ('Lyrical_Voice', 1),
    'camel': ('Reliable_Executive', 1), 'farmer': ('Gentle_Youth', -1), 'fallen_athlete': ('Gentle_Youth', 0),
    'orca': ('Stubborn_Friend', -3), 'whale': ('Reliable_Executive', -3), 'demon_guard_a': ('Male_Announcer', -1),
    'demon_guard_b': ('Stubborn_Friend', -2), 'seagull': ('Cute_Spirit', 3),
}
GROUP = ['pip', 'coral', 'otto']          # who speaks an 'all' line
MAX_CHARS, MAX_UNITS = 1100, 50           # per batch
GAP_UNIT, GAP_PARA, LEAD, TAIL = 0.28, 0.80, 0.30, 0.60
TARGET_RMS = 0.145                        # speech level every voice is brought to (close to the English and Thai recordings)


def units():
    """Every unit of the book in story order: dict(ch, page, para, first, last, who, text)."""
    out = []
    for n in range(1, 23):
        ch = json.loads((ROOT / f'data/book/ch{n:02d}.json').read_text(encoding='utf-8'))
        for pi, page in enumerate(ch['pages']):
            last = None
            for li, (en, zh) in enumerate(zip(page['en'], page['zh'])):
                who, para = en[0], en[2]
                if who not in CAST and who != 'all': sys.exit(f'no voice for speaker {who!r}')
                if last and last['who'] == who and last['para'] == para: last['text'] += zh[0]; last['last'] = li
                else: last = dict(ch=n, page=pi, para=para, first=li, last=li, who=who, text=zh[0]); out.append(last)
    for i, u in enumerate(out): u['id'] = i
    return out


def plan(work):
    us = units(); jobs = {}                      # voice -> [(unit id, role)]
    for u in us:
        for role in (GROUP if u['who'] == 'all' else [u['who']]): jobs.setdefault(CAST[role][0], []).append((u['id'], role))
    batches = []
    for voice in sorted(jobs, key=lambda v: (v != 'Sweet_Lady', v)):
        cur = None
        for uid, role in jobs[voice]:
            n = len(us[uid]['text'])
            if cur is None or cur['chars'] + n > MAX_CHARS or len(cur['units']) >= MAX_UNITS:
                cur = dict(id=f'b{len(batches) + 1:03d}', voice=V + voice, chars=0, units=[]); batches.append(cur)
            cur['units'].append([uid, role]); cur['chars'] += n
    (work / 'text').mkdir(parents=True, exist_ok=True); (work / 'wav').mkdir(exist_ok=True)
    for b in batches:
        text = MARK.join(us[uid]['text'] for uid, _ in b['units'])
        bad = [c for c in '"\\\n\r\t' if c in text]
        if bad: sys.exit(f'{b["id"]}: text holds characters that are unsafe to pass on: {bad}')
        (work / 'text' / f'{b["id"]}.txt').write_text(text, encoding='utf-8')
    (work / 'plan.json').write_text(json.dumps(dict(units=us, batches=batches), ensure_ascii=False), encoding='utf-8')
    chars = sum(len(u['text']) for u in us); sent = sum(b['chars'] + (len(b['units']) - 1) * len(MARK) for b in batches)
    print(f'{len(us)} units, {chars} characters of story, {len(batches)} batches, {sent} characters to send')
    for b in batches: print(b['id'], b['voice'].replace(V, ''), len(b['units']), 'units', b['chars'], 'chars')


def load_plan(work):
    p = json.loads((work / 'plan.json').read_text(encoding='utf-8'))
    return p['units'], {b['id']: b for b in p['batches']}


def read_wav(path):
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def split(x, n):
    """Cut a batch recording into n spoken stretches at its n-1 longest pauses. Returns (spans, note)."""
    hop = SR // 100
    fr = x[:len(x) // hop * hop].reshape(-1, hop)
    quiet = np.sqrt((fr ** 2).mean(axis=1)) < 0.01           # -40 dBFS
    runs, i = [], 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]: j += 1
            runs.append((i, j)); i = j
        else: i += 1
    loud = np.flatnonzero(~quiet)
    if not len(loud): return None, 'silent recording'
    first, end = loud[0], loud[-1] + 1
    inner = sorted((r for r in runs if r[0] > first and r[1] < end), key=lambda r: r[0] - r[1])
    if len(inner) < n - 1: return None, f'{len(inner)} pauses for {n} units'
    cut = sorted(inner[:n - 1]); rest = inner[n - 1:]
    short = min((b - a) / 100 for a, b in cut) if cut else 9
    other = max((b - a) / 100 for a, b in rest) if rest else 0
    if n > 1 and (short < 1.8 or other > short - 0.5): return None, f'unclear pauses: shortest marker pause {short:.2f} s, longest other pause {other:.2f} s'
    edges = [first] + [e for a, b in cut for e in (a, b)] + [end]
    spans = [(max(0, edges[k] * hop - 1920), min(len(x), edges[k + 1] * hop + 3600)) for k in range(0, len(edges), 2)]   # keep soft starts and tails
    return spans, f'shortest marker pause {short:.2f} s, longest other pause {other:.2f} s'


def check(work, bid):
    us, bs = load_plan(work); b = bs[bid]; path = work / 'wav' / f'{bid}.wav'
    x = read_wav(path); spans, note = split(x, len(b['units']))
    if spans is None: return False, f'PROBLEM {bid}: {note} ({len(x) / SR:.0f} s)'
    odd = []
    for (s, e), (uid, _) in zip(spans, b['units']):
        n = max(1, len(re.findall(r'[\u4e00-\u9fff0-9A-Za-z]', us[uid]['text']))); per = ((e - s) / SR - 0.23) / n   # seconds per spoken character
        if not (0.07 <= per <= (0.75 if n > 4 else 2.0)): odd.append(f'{uid}:{per:.2f}')
    if len(odd) > max(1, len(spans) // 12): return False, f'PROBLEM {bid}: {len(odd)} of {len(spans)} units have an unlikely length ({", ".join(odd[:6])})'
    return True, f'OK {bid}: {len(spans)} units, {len(x) / SR:.0f} s, {note}' + (f', {len(odd)} unusual' if odd else '')


def fetch(work, bid, url):
    out = work / 'wav' / f'{bid}.wav'; tmp = out.with_suffix('.part')
    r = subprocess.run(['curl', '-sS', '--fail', '--retry', '2', '-o', str(tmp), url], capture_output=True, text=True)
    if r.returncode: sys.exit(f'PROBLEM {bid}: download failed: {r.stderr.strip()[:200]}')
    tmp.replace(out); done(work, bid, out)


def save(work, bid, src):
    obj = None
    for part in json.load(open(src)):
        try:
            o = json.loads(part['text'])
            if isinstance(o, dict) and ('audio_base64' in o or 'url' in o): obj = o; break
        except Exception: pass
    if obj is None: sys.exit(f'PROBLEM {bid}: no result object in {src}')
    out = work / 'wav' / f'{bid}.wav'
    if obj.get('audio_base64'): out.write_bytes(base64.b64decode(obj['audio_base64'])); done(work, bid, out)
    else: fetch(work, bid, obj['url'])


def done(work, bid, out):
    ok, msg = check(work, bid)
    if not ok: out.replace(out.with_suffix('.bad'))
    print(msg)


def status(work):
    us, bs = load_plan(work); missing = [b for b in bs if not (work / 'wav' / f'{b}.wav').exists()]
    print(f'{len(bs) - len(missing)} of {len(bs)} batches recorded; missing: {" ".join(missing) or "none"}')
    return missing


def shift(x, semitones):
    if not semitones or len(x) < SR // 10: return x
    r = 2 ** (semitones / 12)
    p = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-af', f'rubberband=pitch={r:.5f}', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-'],
                       input=(np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.int16).astype(np.float32) / 32768


def speech_rms(x):
    hop = SR // 50; fr = x[:len(x) // hop * hop].reshape(-1, hop)
    rms = np.sqrt((fr ** 2).mean(axis=1)) if len(fr) else np.zeros(0); act = rms[rms > 0.02]
    return float(np.sqrt((act ** 2).mean())) if len(act) else 0.0


def limit(y):
    """Leave normal levels alone and round off only the loudest peaks."""
    a = np.abs(y); over = a > 0.7
    if over.any(): y = y.copy(); y[over] = np.sign(y[over]) * (0.7 + 0.25 * np.tanh((a[over] - 0.7) / 0.25))
    return y


def fade(x):
    n = min(240, len(x) // 2)
    if n: x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-n:] *= np.linspace(1, 0, n)
    return x


def clips(work, chapters=None):
    """unit id -> {role: samples} for every recorded batch (only units of the chapters asked for)."""
    us, bs = load_plan(work); got = {}
    for bid, b in bs.items():
        if chapters and not any(us[uid]['ch'] in chapters for uid, _ in b['units']): continue
        path = work / 'wav' / f'{bid}.wav'
        if not path.exists(): continue
        x = read_wav(path); spans, note = split(x, len(b['units']))
        if spans is None: print(f'skip {bid}: {note}'); continue
        loud = speech_rms(np.concatenate([x[s:e] for s, e in spans]))      # one gain per batch keeps a voice's own dynamics
        gain = min(4.0, TARGET_RMS / loud) if loud else 1.0
        for (s, e), (uid, role) in zip(spans, b['units']):
            if chapters and us[uid]['ch'] not in chapters: continue
            got.setdefault(uid, {})[role] = x[s:e] * gain
    return us, got


def voiced(us, got, uid):
    u = us[uid]; roles = GROUP if u['who'] == 'all' else [u['who']]
    parts = [fade(limit(shift(got[uid][r], CAST[r][1]))) for r in roles]
    if len(parts) == 1: return parts[0]
    n = max(len(p) for p in parts); mix = np.zeros(n, dtype=np.float32)
    for p in parts: mix[:len(p)] += p
    return limit(mix / len(parts) * 1.6)


def build(work, chapters, install):
    us, got = clips(work, set(chapters)); out = work / 'out'; out.mkdir(exist_ok=True)
    tfile = ROOT / 'data/book/timing-zh.json'
    timing = json.loads(tfile.read_text()) if tfile.exists() else {}
    made = []
    for n in chapters:
        mine = [u for u in us if u['ch'] == n]
        lack = [u['id'] for u in mine if any(r not in got.get(u['id'], {}) for r in (GROUP if u['who'] == 'all' else [u['who']]))]
        if lack: print(f'ch{n:02d}: {len(lack)} of {len(mine)} units not recorded yet, skipped'); continue
        pages = [[] for _ in range(max(u['page'] for u in mine) + 1)]
        parts, t, prev = [np.zeros(int(LEAD * SR), dtype=np.float32)], LEAD, None
        for u in mine:
            key = (u['page'], u['para'])
            if prev is not None:
                g = GAP_UNIT if key == prev else GAP_PARA
                parts.append(np.zeros(int(g * SR), dtype=np.float32)); t += int(g * SR) / SR
            a = voiced(us, got, u['id']); parts.append(a)
            if key == prev: pages[u['page']][-1][1] = round(t + len(a) / SR, 2); pages[u['page']][-1][3] = u['last']
            else: pages[u['page']].append([round(t, 2), round(t + len(a) / SR, 2), u['first'], u['last']])
            t += len(a) / SR; prev = key
        parts.append(np.zeros(int(TAIL * SR), dtype=np.float32))
        x = np.concatenate(parts); mp3 = out / f'ch{n:02d}.mp3'
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-b:a', '64k', str(mp3)], input=(np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes(), check=True)
        timing[str(n)] = {'dur': round(len(x) / SR, 2), 'title': None, 'pages': pages}
        made.append(n); print(f'ch{n:02d}: {len(mine)} units, {len(x) / SR:.0f} s')
        if install:
            dest = ROOT / 'audio/story/zh'; dest.mkdir(parents=True, exist_ok=True)
            (dest / f'ch{n:02d}.mp3').write_bytes(mp3.read_bytes())
    if install and made:
        tfile.write_text(json.dumps({k: timing[k] for k in sorted(timing, key=int)}, separators=(',', ':')))
    print('chapters built:', made)


def samples(work, dest):
    us, got = clips(work); dest.mkdir(parents=True, exist_ok=True); seen = {}
    for u in us:
        w = u['who']
        if w == 'all' or w not in got.get(u['id'], {}): continue
        if 8 <= len(u['text']) <= 60 and len(seen.setdefault(w, [])) < 2: seen[w].append(u['id'])
    for w, ids in seen.items():
        x = np.concatenate([np.concatenate([voiced(us, got, i), np.zeros(SR // 2, dtype=np.float32)]) for i in ids])
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-b:a', '64k', str(dest / f'{w}.mp3')], input=(np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes(), check=True)
    (dest / 'lines.json').write_text(json.dumps({w: [us[i]['text'] for i in ids] for w, ids in seen.items()}, ensure_ascii=False, indent=1), encoding='utf-8')
    print('samples for', len(seen), 'characters in', dest)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('work'); ap.add_argument('rest', nargs='*')
    ap.add_argument('--chapters', default='1-22'); ap.add_argument('--install', action='store_true')
    a = ap.parse_args(); work = Path(a.work)
    if a.cmd == 'plan': plan(work)
    elif a.cmd == 'fetch': fetch(work, a.rest[0], a.rest[1])
    elif a.cmd == 'save': save(work, a.rest[0], a.rest[1])
    elif a.cmd == 'check': print(check(work, a.rest[0])[1])
    elif a.cmd == 'status': status(work)
    elif a.cmd == 'build':
        lo, hi = (int(v) for v in a.chapters.split('-')) if '-' in a.chapters else (int(a.chapters),) * 2
        build(work, list(range(lo, hi + 1)), a.install)
    elif a.cmd == 'samples': samples(work, Path(a.rest[0]))
    else: sys.exit(__doc__)


if __name__ == '__main__':
    main()
