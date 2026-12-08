#!/usr/bin/env python3
"""Line up the chapter recordings with the storybook paragraphs.

Each recording is one MP3 per chapter: every paragraph in order, with a pause between paragraphs. This finds the pauses with ffmpeg, matches the spoken stretches to the paragraphs by length
(a paragraph may contain an extra pause, and two short paragraphs may run together), and writes the
start and end time of every paragraph to data/book/timing-<lang>.json. The reader uses those times to
highlight the paragraph being read, to turn the page at the right moment and to jump when a paragraph is tapped.

    python3 tools/align_audio.py --lang en --audio <folder of Pip_ChapterNN_EN.mp3> [--copy]

--copy also installs the recordings as audio/story/<lang>/chNN.mp3.
"""
import argparse, json, math, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def silences(mp3, noise='-40dB', min_len=0.55):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(mp3), '-af', f'silencedetect=noise={noise}:d={min_len}', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', out)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', out)]
    dur = re.search(r'Duration: (\d+):(\d+):([\d.]+)', out)
    total = int(dur[1]) * 3600 + int(dur[2]) * 60 + float(dur[3])
    return list(zip(starts, ends + [total] * (len(starts) - len(ends)))), total


def chunks(mp3, gap):
    """Spoken stretches separated by pauses of at least `gap` seconds."""
    sil, total = silences(mp3)
    out, t = [], 0.0
    for s, e in sil:
        if e - s >= gap:
            if s - t > 0.15: out.append([t, s])
            t = e
    if total - t > 0.15: out.append([t, total])
    return out, total


def weight(text, lang):
    """Rough speaking length of a text: letters, with a little extra for sentence stops."""
    if lang == 'th': n = len(re.sub(r'[^฀-๿0-9A-Za-z]', '', text))
    elif lang == 'zh': n = len(re.findall(r'[㐀-鿿0-9A-Za-z]', text)) * 2.2
    else: n = len(re.sub(r'[^0-9A-Za-z]', '', text))
    return n + 6 * len(re.findall(r'[.!?…。！？]', text)) + 4


def align(durs, weights):
    """Match chunk i.. to paragraph j.. allowing 1:1, 2:1, 3:1 (pause inside a paragraph) and 1:2 (two paragraphs run together)."""
    n, m = len(durs), len(weights)
    rate = sum(durs) / sum(weights)
    INF = float('inf')
    cost = [[INF] * (m + 1) for _ in range(n + 1)]
    back = [[None] * (m + 1) for _ in range(n + 1)]
    cost[0][0] = 0.0
    for i in range(n + 1):
        for j in range(m + 1):
            c = cost[i][j]
            if c == INF: continue
            for a, b, pen in ((1, 1, 0.0), (2, 1, 0.35), (3, 1, 0.8), (1, 2, 0.6)):
                if i + a > n or j + b > m: continue
                d, w = sum(durs[i:i + a]), sum(weights[j:j + b]) * rate
                v = c + abs(math.log((d + 0.4) / (w + 0.4))) + pen
                if v < cost[i + a][j + b]: cost[i + a][j + b], back[i + a][j + b] = v, (a, b)
    if cost[n][m] == INF: return None, INF
    steps, i, j = [], n, m
    while i or j:
        a, b = back[i][j]; steps.append((i - a, a, j - b, b)); i -= a; j -= b
    return steps[::-1], cost[n][m] / max(1, m)


def paragraphs(ch, lang):
    """[page index, first line, last line, text] in reading order. Lines of one paragraph share a number;
    a paragraph that runs over a page turn counts once per page."""
    out = []
    for pi, page in enumerate(ch['pages']):
        text = [l[1] for l in page['en']] if lang == 'en' else [l[0] for l in page.get(lang) or []]
        last = None
        for li, (l, tx) in enumerate(zip(page['en'], text)):
            if last == l[2] and out and out[-1][0] == pi: out[-1][2] = li; out[-1][3] += ' ' + tx
            else: out.append([pi, li, li, tx])
            last = l[2]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--lang', required=True, choices=['en', 'th', 'zh'])
    ap.add_argument('--audio', required=True)
    ap.add_argument('--pattern', default='Pip_Chapter{n:02d}_{L}.mp3')
    ap.add_argument('--gap', type=float, default=0.9)
    ap.add_argument('--title', type=int, default=0, help='number of spoken stretches before the first paragraph (a spoken title)')
    ap.add_argument('--copy', action='store_true')
    ap.add_argument('--chapters', default='1-22')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    lo, hi = (int(x) for x in a.chapters.split('-'))
    timing, report = {}, []
    for n in range(lo, hi + 1):
        mp3 = Path(a.audio) / a.pattern.format(n=n, L=a.lang.upper())
        if not mp3.exists(): print('missing', mp3.name); continue
        ch = json.loads((ROOT / f'data/book/ch{n:02d}.json').read_text())
        paras = paragraphs(ch, a.lang)
        ck, total = chunks(mp3, a.gap)
        head = ck[:a.title]; body = ck[a.title:]
        steps, score = align([e - s for s, e in body], [weight(p[3], a.lang) for p in paras])
        if steps is None: print(f'ch{n:02d}: could not align ({len(body)} stretches, {len(paras)} paragraphs)'); continue
        times = [None] * len(paras); merged = split = 0
        for i, na, j, nb in steps:
            s, e = body[i][0], body[i + na - 1][1]
            if nb == 1: times[j] = [s, e]; split += na > 1
            else:  # two paragraphs in one stretch: divide by length
                merged += 1
                w = [weight(paras[j + k][3], a.lang) for k in range(nb)]; t = s
                for k in range(nb): d = (e - s) * w[k] / sum(w); times[j + k] = [t, t + d]; t += d
        pages = [[] for _ in ch['pages']]
        for p, tm in zip(paras, times): pages[p[0]].append([round(tm[0], 2), round(tm[1], 2), p[1], p[2]])
        timing[n] = {'dur': round(total, 2), 'title': [round(head[0][0], 2), round(head[-1][1], 2)] if head else None, 'pages': pages}
        report.append((n, len(body), len(paras), merged, split, score))
        print(f'ch{n:02d}: {len(body)} stretches, {len(paras)} paragraphs, {merged} joined, {split} with inner pause, fit {score:.3f}')
        if a.copy and not a.dry:
            dest = ROOT / f'audio/story/{a.lang}'; dest.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(mp3, dest / f'ch{n:02d}.mp3')
    if not a.dry:
        (ROOT / f'data/book/timing-{a.lang}.json').write_text(json.dumps(timing, separators=(',', ':')))
    worst = max(report, key=lambda r: r[5]) if report else None
    print('chapters:', len(report), 'worst fit:', worst and (worst[0], round(worst[5], 3)))


if __name__ == '__main__':
    sys.exit(main())
