"""Install the new Thai cast recording (14 Dec) to match the trimmed story text.

The recording reads the full line-by-line Thai text, the "said Pip" lines included. Steps per chapter:
1. Line up the transcript (stt/thNN.json) with the untrimmed Thai lines, so every speaker run gets a start and end.
2. Snap each boundary to the nearest pause in the audio.
3. Cut out the tag lines that were removed from the text (the same lines as in English and Chinese).
4. Write audio/story/th/chNN.mp3 and the paragraph timing for the trimmed text.

    python3 th_rebuild.py check 1,3      report how well each chapter lines up
    python3 th_rebuild.py build 1-22     write audio and timing
"""
import json, re, sys, subprocess, difflib
import numpy as np
sys.path.insert(0, '/home/user/zenjis-journey/tools')
import speaker_split as A, trim_tags as T

S = '/tmp/claude-0/s/099306903475/scratchpad/'
ROOT = '/home/user/zenjis-journey/'
SRC = S + 'th-dec14/Pip storybook audio TH/Pip_Chapter{:02d}_TH.mp3'
# consonant skeleton: speech-to-text often gets Thai vowels and tone marks wrong, and mixes up similar sounds
_SAME = str.maketrans({'ข': 'ค', 'ฆ': 'ค', 'ฅ': 'ค', 'ฃ': 'ค', 'ช': 'จ', 'ฉ': 'จ', 'ฌ': 'จ', 'ซ': 'ส', 'ศ': 'ส', 'ษ': 'ส', 'ฐ': 'ท', 'ฑ': 'ท', 'ฒ': 'ท', 'ถ': 'ท', 'ธ': 'ท', 'ฏ': 'ต', 'ฎ': 'ด', 'ภ': 'พ', 'ผ': 'พ', 'ฝ': 'ฟ', 'ญ': 'ย', 'ณ': 'น', 'ฬ': 'ล', 'ร': 'ล', 'ฮ': 'ห', 'ฤ': 'ล'})
norm = lambda t: re.sub(r'[^\u0e01-\u0e2e]', '', t).translate(_SAME)


def units(ch):
    """Speaker runs of the untrimmed chapter: dict(page, para, lines, text)."""
    out = []
    for pi, p in enumerate(ch['pages']):
        for li, (e, t) in enumerate(zip(p['en'], p['th'])):
            if out and out[-1]['page'] == pi and out[-1]['who'] == e[0] and out[-1]['para'] == e[2]: out[-1]['lines'].append(li); out[-1]['text'] += t[0]
            else: out.append(dict(page=pi, para=e[2], who=e[0], lines=[li], text=t[0]))
    return out


def place(us, segs):
    """Time for each unit from the transcript, by matching characters."""
    exp, owner = '', []
    for k, u in enumerate(us):
        s = norm(u['text']); exp += s; owner += [k] * len(s)
    got, tchar = '', []
    for a, b, txt in segs:
        s = norm(txt)
        for i in range(len(s)): tchar.append(a + (b - a) * (i + 0.5) / max(1, len(s)))
        got += s
    sm = difflib.SequenceMatcher(None, exp, got, autojunk=False)
    t = [None] * len(exp)
    for i, j, n in sm.get_matching_blocks():
        for k in range(n): t[i + k] = tchar[j + k]
    first, last, cover = [None] * len(us), [None] * len(us), [0] * len(us)
    for i, v in enumerate(t):
        if v is None: continue
        k = owner[i]; cover[k] += 1
        if first[k] is None: first[k] = v
        last[k] = v
    for k, u in enumerate(us): u['cover'] = cover[k] / max(1, len(norm(u['text'])))
    return first, last, sm.ratio()


def snap(x, first, last, total):
    """Boundaries between units at the pause nearest the transcript's estimate."""
    rms, _ = A.frames(x)
    runs = [r for r in A.quiet(rms) if r[1] - r[0] >= 0.12]
    mids = np.array([(a + b) / 2 for a, b in runs])
    n = len(first); est = []
    for k in range(1, n):
        a = last[k - 1]; b = first[k]
        if a is None or b is None: est.append(None); continue
        est.append((a + b) / 2)
    # fill gaps by interpolation
    known = [i for i, v in enumerate(est) if v is not None]
    for i, v in enumerate(est):
        if v is None:
            lo = max([j for j in known if j < i], default=None); hi = min([j for j in known if j > i], default=None)
            if lo is None: est[i] = est[hi] if hi is not None else 0
            elif hi is None: est[i] = est[lo]
            else: est[i] = est[lo] + (est[hi] - est[lo]) * (i - lo) / (hi - lo)
    cuts, prev = [], 0.0
    for v in est:
        cand = [(abs(m - v), m, r) for m, r in zip(mids, runs) if prev + 0.2 < m < v + 2.5]
        if cand:
            d, m, r = min(cand); cuts.append((r[0], r[1], d))
        else: cuts.append((v, v, 9.9))
        prev = cuts[-1][1]
    starts = [runs[0][1] if runs and runs[0][0] < 0.05 else 0.0] + [c[1] for c in cuts]
    ends = [c[0] for c in cuts] + [runs[-1][0] if runs and runs[-1][1] > total - 0.05 else total]
    return starts, ends, [c[2] for c in cuts]


def load_ch(n, before=True):
    return json.load(open((S + 'trim/book-before/' if before else ROOT + 'data/book/') + f'ch{n:02d}.json', encoding='utf-8'))


def chapter(n):
    old = load_ch(n); us = units(old)
    segs = json.load(open(S + f'stt/th{n:02d}.json', encoding='utf-8'))
    x = A.load(SRC.format(n)); total = len(x) / A.SR
    first, last, ratio = place(us, segs)
    starts, ends, miss = snap(x, first, last, total)
    for u, a, b in zip(us, starts, ends): u['t'] = (a, b)
    return old, us, total, ratio, miss


def drops():
    fe = json.load(open(S + 'trim/found-en.json')); ft = json.load(open(S + 'trim/found-th.json'))
    return {(int(k.split('|')[0]), int(k.split('|')[1]), li) for k in set(fe) & set(ft) for li in fe[k]['lines']}


def check(chs):
    for n in chs:
        old, us, total, ratio, miss = chapter(n)
        low = [u for u in us if u['cover'] < 0.4]
        far = sum(1 for m in miss if m > 0.8)
        print(f'ch{n:02d}: text match {ratio:.2f}, units {len(us)}, poorly matched {len(low)}, boundaries far from a pause {far}, {total:.0f} s')


def build(chs):
    """Cut the trimmed lines that are spoken, blank the Thai of kept lines that are not spoken, write audio and timing."""
    drop = drops(); tm = json.load(open(ROOT + 'data/book/timing-th.json'))
    for n in chs:
        old, us, total, ratio, fit = lineup_transcript(n)
        cur = load_ch(n, before=False)
        _, mp = T.new_pages(old, drop)
        isdrop = lambda u: all((n, u['page'], li) in drop for li in u['lines'])
        spoken = [k for k, u in enumerate(us) if u['t'] is not None]
        cuts = []
        for pos, k in enumerate(spoken):
            u = us[k]
            if not isdrop(u): continue
            a, b = u['t']
            nxt = us[spoken[pos + 1]]['t'][0] if pos + 1 < len(spoken) else None
            prv = us[spoken[pos - 1]]['t'][1] if pos else None
            if nxt is not None: cuts.append((a if prv is None else prv + min(0.6, a - prv), nxt))
            else: cuts.append((prv if prv is not None else a, b))
        cuts = sorted(cuts); m = T.mapper(cuts)
        dur = T.cut_audio(SRC.format(n), ROOT + f'audio/story/th/ch{n:02d}.mp3', cuts)
        pages = [[] for _ in cur['pages']]; blanked = 0
        for u in us:
            if isdrop(u): continue
            nl = sorted({mp[u['page']][li] for li in u['lines'] if li in mp[u['page']]})
            if u['t'] is None:                      # kept in the text but not in this recording: hide its Thai words
                for li in nl: cur['pages'][u['page']]['th'][li][0] = ''
                blanked += 1; continue
            a, b = round(m(u['t'][0]), 2), round(m(u['t'][1]), 2)
            pg = pages[u['page']]
            if pg and pg[-1][4] == u['para']: pg[-1][1] = b; pg[-1][3] = max(pg[-1][3], nl[-1])
            else: pg.append([a, b, nl[0], nl[-1], u['para']])
        # every line of the page must belong to some paragraph timing: fold unspoken lines into neighbours
        for pi, pg in enumerate(pages):
            nlines = len(cur['pages'][pi]['en'])
            if not pg: continue
            pg[0][2] = 0; pg[-1][3] = nlines - 1
            for q in range(1, len(pg)): pg[q][2] = pg[q - 1][3] + 1
        tm[str(n)] = {'dur': round(dur, 2), 'title': None, 'pages': [[p[:4] for p in pg] for pg in pages]}
        open(ROOT + f'data/book/ch{n:02d}.json', 'w', encoding='utf-8').write(json.dumps(cur, ensure_ascii=False, separators=(',', ':')))
        print(f'ch{n:02d}: transcript {ratio:.2f}, fit {fit:.2f}, {len(cuts)} cuts, {blanked} unspoken lines hidden, {dur:.0f} s')
    json.dump(tm, open(ROOT + 'data/book/timing-th.json', 'w'), separators=(',', ':'))


# ---------------- second method: global line-up of lines to speech stretches ----------------
TAGLIKE = re.compile(r'^(?:[฀-๿]{1,14}(?:บอก|ถาม|พูด|เรียก|นับต่อ|นับ|ตอบ|กระซิบ|ร้อง|ตะโกน|อ่าน|ทวน|หัวเราะ)[฀-๿ ]{0,16})$')


def stretches(x, gap=0.42, thr=0.02):
    rms, _ = A.frames(x)
    runs = [r for r in A.quiet(rms, thr) if r[1] - r[0] >= gap]   # 0.02: some chapters have a soft room tone between lines
    total = len(x) / A.SR
    edges = [0.0] + [t for r in runs for t in r] + [total]
    out = [(edges[i], edges[i + 1]) for i in range(0, len(edges) - 1, 2) if edges[i + 1] - edges[i] > 0.12]
    return out, total


def lineup(n):
    old = load_ch(n); us = units(old)
    segs = json.load(open(S + f'stt/th{n:02d}.json', encoding='utf-8'))
    first, last, ratio = place(us, segs)
    x = A.load(SRC.format(n)); st, total = stretches(x)
    w = [len(norm(u['text'])) + 2 for u in us]
    anchor = [((first[k] + last[k]) / 2 if us[k]['cover'] >= 0.5 and first[k] is not None else None) for k in range(len(us))]
    skippable = [u['who'] == 'narrator' and len(u['text']) <= 30 and bool(TAGLIKE.match(u['text'].strip())) and anchor[k] is None for k, u in enumerate(us)]
    speech = sum(b - a for a, b in st)
    rate = speech / sum(w)
    U, Sn, K = len(us), len(st), 10
    INF = 1e18
    cost = np.full((U + 1, Sn + 1), INF); back = np.zeros((U + 1, Sn + 1), dtype=np.int16)
    cost[0][0] = 0
    for i in range(1, U + 1):
        e = w[i - 1] * rate
        for j in range(0, Sn + 1):
            best, arg = INF, 0
            if skippable[i - 1] and cost[i - 1][j] < INF:
                best, arg = cost[i - 1][j] + 0.8, 0          # line not spoken in this recording
            for k in range(1, min(K, j) + 1):
                c0 = cost[i - 1][j - k]
                if c0 >= INF: continue
                a, b = st[j - k][0], st[j - 1][1]
                d = sum(st[q][1] - st[q][0] for q in range(j - k, j))
                c = (d - e) ** 2 / (e + 0.8) + 0.15 * (k - 1)
                if anchor[i - 1] is not None: c += min(30.0, ((a + b) / 2 - anchor[i - 1]) ** 2)   # the transcript is the stronger clue
                if c0 + c < best: best, arg = c0 + c, k
            cost[i][j], back[i][j] = best, arg
    j = Sn; spans = [None] * U
    for i in range(U, 0, -1):
        k = int(back[i][j])
        if k: spans[i - 1] = (st[j - k][0], st[j - 1][1]); j -= k
    for u, sp in zip(us, spans): u['t'] = sp
    return old, us, total, ratio, cost[U][Sn] / U


def report(chs):
    for n in chs:
        old, us, total, ratio, fit = lineup(n)
        skipped = [u['text'] for u in us if u['t'] is None]
        print(f'ch{n:02d}: transcript match {ratio:.2f}, fit {fit:.2f}, lines not spoken {len(skipped)}: {"; ".join(skipped[:12])}')


def lineup_transcript(n):
    """For chapters without clean pauses: times straight from the transcript, gaps filled by text length."""
    old = load_ch(n); us = units(old)
    segs = json.load(open(S + f'stt/th{n:02d}.json', encoding='utf-8'))
    first, last, ratio = place(us, segs)
    x = A.load(SRC.format(n)); total = len(x) / A.SR
    rms, _ = A.frames(x); quiet = [r for r in A.quiet(rms, 0.02) if r[1] - r[0] >= 0.15]
    def snap(t, lo, hi):
        c = [((a + b) / 2) for a, b in quiet if lo <= (a + b) / 2 <= hi]
        return min(c, key=lambda m: abs(m - t)) if c else t
    ok = [k for k, u in enumerate(us) if u['cover'] >= 0.5 and first[k] is not None]
    for k in ok:                                # an anchor far longer than its text swallowed its neighbours: cap it
        need = len(norm(us[k]['text'])) * 0.09
        if last[k] - first[k] > 6 and last[k] - first[k] > 3.6 * need + 2: last[k] = first[k] + 2.4 * need + 1
    # keep anchors in time order
    keep, lastt = [], -1
    for k in ok:
        if first[k] >= lastt: keep.append(k); lastt = last[k]
    # a line matched to the wrong copy of repeated words starves the gap beside it: drop such anchors
    def need_of(a, b):
        return sum(len(norm(us[k]['text'])) * 0.09 for k in range(a + 1, b)
                   if not (us[k]['who'] == 'narrator' and TAGLIKE.match(us[k]['text'].strip())))
    def span_of(a, b):
        return (first[b] - 0.25 if b < len(us) else total) - (last[a] + 0.25 if a >= 0 else 0.0)
    while True:
        bd = [-1] + keep + [len(us)]; worst = None
        for i in range(len(bd) - 1):
            nd = need_of(bd[i], bd[i + 1])
            if nd > 1 and span_of(bd[i], bd[i + 1]) < 0.5 * nd: worst = i; break
        if worst is None: break
        best = None
        for step in (-1, 1):                    # widen towards the nearer side with room to spare
            lo_, hi_ = worst, worst + 1
            for _ in range(5):
                if step < 0: lo_ -= 1
                else: hi_ += 1
                if lo_ < 0 or hi_ >= len(bd): break
                if span_of(bd[lo_], bd[hi_]) >= 0.8 * need_of(bd[lo_], bd[hi_]) + 0.5:
                    if best is None or hi_ - lo_ < best[1] - best[0]: best = (lo_, hi_)
                    break
        if best is None: break
        for j in range(best[0] + 1, best[1]): keep.remove(bd[j])
    t = [None] * len(us)
    for k in keep: t[k] = [first[k] - 0.25, last[k] + 0.25]
    bounds = [-1] + keep + [len(us)]
    for a, b in zip(bounds, bounds[1:]):
        mid = list(range(a + 1, b))
        if not mid: continue
        lo = t[a][1] if a >= 0 else 0.0; hi = t[b][0] if b < len(us) else total
        span = max(0.0, hi - lo)
        need = [len(norm(us[k]['text'])) * 0.09 for k in mid]
        tag = [us[k]['who'] == 'narrator' and bool(TAGLIKE.match(us[k]['text'].strip())) for k in mid]
        if span < 0.4 + 0.5 * sum(nd for nd, tg in zip(need, tag) if not tg):  # not enough room: the tags were not read
            mid = [k for k, tg in zip(mid, tag) if not tg]; need = [len(norm(us[k]['text'])) * 0.09 for k in mid]
        if not mid: continue
        tot = sum(need) or 1; cur = lo
        for k, nd in zip(mid, need):
            d = span * nd / tot; t[k] = [cur, cur + d]; cur += d
    # snap each boundary between consecutive spoken units to a nearby pause
    spoken = [k for k in range(len(us)) if t[k]]
    for p, q in zip(spoken, spoken[1:]):
        m = (t[p][1] + t[q][0]) / 2; s = snap(m, m - 0.8, m + 0.8)
        t[p][1] = min(t[p][1], s) if s > t[p][0] else t[p][1]; t[q][0] = max(t[q][0], s) if s < t[q][1] else t[q][0]
    for u, v in zip(us, t): u['t'] = (max(0.0, v[0]), min(total, v[1])) if v else None
    return old, us, total, ratio, 0.0


if __name__ == '__main__':
    cmd, arg = sys.argv[1], sys.argv[2]
    chs = [int(v) for v in arg.split(',')] if ',' in arg or '-' not in arg else list(range(int(arg.split('-')[0]), int(arg.split('-')[1]) + 1))
    check(chs) if cmd == 'check' else build(chs)
