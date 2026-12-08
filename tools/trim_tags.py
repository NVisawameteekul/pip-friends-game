#!/usr/bin/env python3
"""Find the "said Pip" style speech tags that the story can do without.

A tag goes when it only says who spoke (and perhaps how: softly, with a giggle), and the
reader already knows who speaks: the voices in the recordings tell the listener, and on the
page the speaker has already spoken on this page or is named just before. A tag that carries
an action ("called Pip, kicking his feet") stays. Whole lines go, in all three languages at
once, so the recorded English and Thai can be cut to match without new recordings.

    python3 tools/trim_tags.py list     what would go, chapter by chapter
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERBS = r'said|asked|called|shouted|cried|whispered|replied|added|answered|yelled|giggled|laughed|sighed|squeaked|boomed|gasped|murmured|explained|agreed|cheered|exclaimed|smiled|grinned|announced|declared|chuckled|muttered|wondered|begged|puffed|panted|squawked|huffed|counted|read|repeated|sang|told|called out|piped up|whimpered|sniffed|roared|growled|chirped|beamed|laughed'
MANNER = r'softly|slowly|quietly|happily|proudly|loudly|gently|sadly|bravely|kindly|together|excitedly|shyly|firmly|warmly|nervously|cheerfully|brightly|calmly|again|too|out loud|aloud|with a giggle|with a smile|with a grin|with a laugh|with a big smile|in a small voice|in a tiny voice|smiling|grinning|giggling|laughing|nodding|at once|all together|everybody together|everyone together|and|the friends|to the friends|to everyone|to pip|to coral|to otto|to nori|to moku|to him|to her|to them'
NAMES_EXTRA = ['he', 'she', 'they', 'everybody', 'everyone', 'the friends', 'both']


def display_names(chs):
    """speaker key -> how the English text names them (learnt from the tags themselves)."""
    names = {}
    for ch in chs:
        for p in ch['pages']:
            en = p['en']
            for i, (s, t, para) in enumerate(en):
                if s != 'narrator' or i == 0: continue
                prev = en[i - 1]
                if prev[0] in ('narrator', 'all') or prev[2] != para: continue
                m = re.match(rf'^(?:{VERBS}) (.+?)[.,]?$', t.strip())
                if m and ',' not in m[1] and len(m[1].split()) <= 3 and not re.search(rf'\b(?:{MANNER})\b', m[1].lower()):
                    names.setdefault(prev[0], set()).add(m[1].lower())
    return names


def is_pure_tag(text, who_names):
    t = text.strip().rstrip('.,!').lower()
    t = re.sub(r'’s\b', "'s", t)
    for v in sorted(VERBS.split('|'), key=len, reverse=True):
        t = re.sub(rf'\b{re.escape(v)}\b', ' ', t)
    for n in sorted(set(who_names) | set(NAMES_EXTRA), key=len, reverse=True):
        t = re.sub(rf'\b{re.escape(n)}\b', ' ', t)
    for m in sorted(MANNER.split('|'), key=len, reverse=True):
        t = re.sub(rf'\b{re.escape(m)}\b', ' ', t)
    t = re.sub(r"[,.;:!—–-]", ' ', t)
    return not t.split()


def choose(chs):
    """[(chapter, page, line)] of tag lines to remove."""
    names = display_names(chs); out = []
    allnames = sorted({n for v in names.values() for n in v}, key=len, reverse=True)
    for ch in chs:
        for pi, p in enumerate(ch['pages']):
            en = p['en']
            for i, (s, t, para) in enumerate(en):
                if s != 'narrator': continue
                same = [x for x in en if x[2] == para]
                if not any(x[0] != 'narrator' for x in same) or len(t.split()) > 9: continue
                # the dialogue line this tag belongs to: just before it in the paragraph, else just after
                if i and en[i - 1][2] == para and en[i - 1][0] != 'narrator': j = i - 1
                elif i + 1 < len(en) and en[i + 1][2] == para and en[i + 1][0] != 'narrator': j = i + 1
                else: continue
                who = en[j][0]
                if not is_pure_tag(t, allnames): continue
                start = min(i, j)
                earlier = {x[0] for x in en[:start] if x[0] != 'narrator'}
                before = ' '.join(x[1] for x in en[max(0, start - 2):start] if x[0] == 'narrator').lower()
                known = who in earlier or who == 'all' or any(n.replace('the ', '') in before for n in names.get(who, ()))
                if not known and who not in ('pip', 'coral', 'otto', 'nori', 'moku'): continue
                out.append((ch['chapter'], pi, i))
    return out


def load():
    return [json.loads((ROOT / f'data/book/ch{n:02d}.json').read_text(encoding='utf-8')) for n in range(1, 23)]


if __name__ == '__main__':
    chs = load(); pick = choose(chs)
    if sys.argv[1:] == ['list']:
        kept = 0
        for ch in chs:
            for pi, p in enumerate(ch['pages']):
                for i, (s, t, para) in enumerate(p['en']):
                    if (ch['chapter'], pi, i) in pick: print(f"- ch{ch['chapter']:02d} p{pi} {t}")
        print(len(pick), 'tags to remove')


# ---------------------------------------------------------------- applying the cut
import subprocess
import numpy as np

OUT_SR = 24000


def units_of(page, a, b, lang):
    """Speaker runs of lines a..b: [(speaker, [line ids], text)]."""
    out = []
    for li in range(a, b + 1):
        sp = page['en'][li][0]; t = page['en'][li][1] if lang == 'en' else page['th'][li][0]
        if out and out[-1][0] == sp: out[-1][1].append(li); out[-1][2] += ' ' + t
        else: out.append([sp, [li], t])
    return out


def narrator_pitch(f0, tm, ch):
    vals = []
    for pi, pg in enumerate(tm['pages']):
        for s, e, a, b in pg:
            if all(l[0] == 'narrator' for l in ch['pages'][pi]['en'][a:b + 1]):
                v = f0[int(s * 100):int(e * 100)]; vals.extend(np.log2(v[v > 0]))
    return float(np.median(vals)) if vals else None


REASONS = {}


def locate(chs, pick, lang):
    """For every picked tag, the stretch of its chapter recording that holds it, or None if not found safely."""
    import speaker_split as A
    tm_all = json.loads((ROOT / f'data/book/timing-{lang}.json').read_text())
    gref = 0.64 if lang == 'en' else 0.33
    found = {}; picked = set(pick)
    for ch in chs:
        n = ch['chapter']; tm = tm_all[str(n)]
        x = A.load(str(ROOT / f'audio/story/{lang}/ch{n:02d}.mp3')); rms, f0 = A.frames(x); runs = A.quiet(rms)
        npitch = narrator_pitch(f0, tm, ch)
        for pi, pg in enumerate(tm['pages']):
            page = ch['pages'][pi]
            for s, e, a, b in pg:
                tags = [li for li in range(a, b + 1) if (n, pi, li) in picked]
                if not tags: continue
                us = units_of(page, a, b, lang)
                spans, note = A.split([u[2] for u in us], s, e, runs, f0, lang, gref)
                for k, (sp, lines, text) in enumerate(us):
                    mine = [li for li in lines if li in tags]
                    if not mine: continue
                    key = (n, pi, lines[0])
                    if spans is None or mine != lines: REASONS[key] = 'no split ' + str(note); continue
                    a0, a1 = spans[k]; d = a1 - a0
                    exp = A.weight(text, lang)
                    if not (0.3 <= d <= exp * 2.2 + 0.5): REASONS[key] = f'length {d:.2f} expected {exp:.2f}'; continue
                    p = A.seg_pitch(f0, a0, a1)
                    if npitch is not None and p is not None and not (-0.55 <= p - npitch <= 0.35):
                        # still fine if the stretch sounds more like the storyteller than like the characters beside it
                        nb = [A.seg_pitch(f0, *spans[j]) for j in (k - 1, k + 1) if 0 <= j < len(spans) and us[j][0] != 'narrator']
                        nb = [q for q in nb if q is not None]
                        if not nb or abs(p - npitch) > min(abs(p - q) for q in nb) - 0.1 or abs(p - npitch) > 0.8:
                            REASONS[key] = f'pitch {p - npitch:+.2f}'; continue
                    prev_end = spans[k - 1][1] if k else None
                    next_start = spans[k + 1][0] if k + 1 < len(spans) else None
                    found[(n, pi, lines[0])] = dict(lines=lines, span=(a0, a1), prev_end=prev_end, next_start=next_start, para=(s, e))
    return found


def cut_plan(found_ch):
    """Intervals to remove from one chapter recording."""
    cuts = []
    for f in found_ch:
        a0, a1 = f['span']
        if f['prev_end'] is not None and f['next_start'] is not None:   # between two lines: keep a short pause
            cuts.append((f['prev_end'] + min(a0 - f['prev_end'], 0.45), f['next_start']))
        elif f['next_start'] is not None:                              # opens the paragraph
            cuts.append((a0, f['next_start']))
        elif f['prev_end'] is not None:                                # closes the paragraph
            cuts.append((f['prev_end'], a1))
    return sorted(cuts)


def mapper(cuts):
    def m(t):
        shift = 0.0
        for a, b in cuts:
            if t >= b: shift += b - a
            elif t > a: return a - shift
        return t - shift
    return m


def cut_audio(src, dst, cuts):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(src), '-ac', '1', '-ar', str(OUT_SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.int16)
    keep, pos = [], 0
    for a, b in cuts:
        ia, ib = int(a * OUT_SR), int(b * OUT_SR)
        piece = x[pos:ia].astype(np.float32)
        if len(piece) > 240: piece[-240:] *= np.linspace(1, 0, 240)
        keep.append(piece); pos = ib
        nxt = x[pos:pos + 240].astype(np.float32)
    keep.append(x[pos:].astype(np.float32))
    y = np.concatenate(keep)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(OUT_SR), '-ac', '1', '-i', '-', '-b:a', '64k', str(dst)],
                   input=np.clip(y, -32768, 32767).astype(np.int16).tobytes(), check=True)
    return len(y) / OUT_SR


def join_quotes(a, b, lang):
    if lang == 'zh':
        a = re.sub(r'，”$', '。”', a)
        if a.endswith('”') and b.startswith('“'): return a[:-1] + b[1:]
        return a + b
    if lang == 'th':
        if a.endswith('”') and b.startswith('“'): return a[:-1].rstrip() + ' ' + b[1:]
        return a + ' ' + b
    a2 = re.sub(r',”$', '.”', a)
    if a2.endswith('”') and b.startswith('“'): return a2[:-1] + ' ' + b[1:]
    return a2 + ' ' + b


def new_pages(ch, drop):
    """Remove dropped lines, merge what becomes the same speaker's one line. Returns pages and old->new line map."""
    pages, maps = [], []
    for pi, p in enumerate(ch['pages']):
        en, th, zh = [], [], []; mp = {}; last = None
        for li, (E, T, Z) in enumerate(zip(p['en'], p['th'], p['zh'])):
            if (ch['chapter'], pi, li) in drop: continue
            if last is not None and li - last > 1 and en[-1][0] == E[0] != 'narrator' and en[-1][2] == E[2]:
                en[-1][1] = join_quotes(en[-1][1], E[1], 'en'); th[-1][0] = join_quotes(th[-1][0], T[0], 'th')
                zh[-1] = [join_quotes(zh[-1][0], Z[0], 'zh'), (zh[-1][1] + ' ' + Z[1]).strip()]
            else:
                en.append(list(E)); th.append(list(T)); zh.append(list(Z))
            mp[li] = len(en) - 1; last = li
        # a quote left ending in a comma now ends its sentence
        for k, E in enumerate(en):
            nxt = en[k + 1] if k + 1 < len(en) else None
            if E[0] != 'narrator' and (nxt is None or nxt[2] != E[2] or nxt[0] != 'narrator'):
                E[1] = re.sub(r',”$', '.”', E[1]); zh[k][0] = re.sub(r'，”$', '。”', zh[k][0])
        q = dict(p); q['en'], q['th'], q['zh'] = en, th, zh
        pages.append(q); maps.append(mp)
    return pages, maps


def run_locate(lang):
    chs = load(); pick = choose(chs)
    found = locate(chs, pick, lang)
    (Path(sys.argv[2]) / f'found-{lang}.json').write_text(json.dumps({f'{k[0]}|{k[1]}|{k[2]}': v for k, v in found.items()}))
    print(lang, 'tags picked', len(pick), 'located safely', len(found))
    (Path(sys.argv[2]) / f'why-{lang}.json').write_text(json.dumps({f'{k[0]}|{k[1]}|{k[2]}': v for k, v in REASONS.items()}))


if __name__ == '__main__' and sys.argv[1:2] == ['locate']:
    sys.path.insert(0, str(Path(__file__).parent)); run_locate(sys.argv[3])


def apply(work, zh_work):
    """Cut the located tags from text and from all three recordings."""
    sys.path.insert(0, str(Path(__file__).parent)); import zh_cast as z
    fe = json.loads((work / 'found-en.json').read_text()); ft = json.loads((work / 'found-th.json').read_text())
    keys = sorted(set(fe) & set(ft))
    drop = {(int(k.split('|')[0]), int(k.split('|')[1]), li) for k in keys for li in fe[k]['lines']}
    chs = load(); maps = {}
    # English and Thai recordings
    for lang, found in (('en', fe), ('th', ft)):
        tfile = ROOT / f'data/book/timing-{lang}.json'; tm_all = json.loads(tfile.read_text())
        for ch in chs:
            n = ch['chapter']
            mine = [found[k] for k in keys if int(k.split('|')[0]) == n]
            cuts = cut_plan(mine); m = mapper(cuts)
            src = ROOT / f'audio/story/{lang}/ch{n:02d}.mp3'; tmp = work / f'{lang}-ch{n:02d}.mp3'
            dur = cut_audio(src, tmp, cuts)
            _, mp = new_pages(ch, drop)
            pages = []
            for pi, pg in enumerate(tm_all[str(n)]['pages']):
                out = []
                for s, e, a, b in pg:
                    kept = [mp[pi][li] for li in range(a, b + 1) if li in mp[pi]]
                    out.append([round(m(s), 2), round(m(e), 2), min(kept), max(kept)])
                pages.append(out)
            tm_all[str(n)] = {'dur': round(dur, 2), 'title': None, 'pages': pages}
            tmp.replace(src)
            print(lang, f'ch{n:02d}', len(cuts), 'cuts', f'{sum(b - a for a, b in cuts):.0f} s removed')
        tfile.write_text(json.dumps(tm_all, separators=(',', ':')))
    # Chinese: rebuild from the recorded lines, leaving the tags out
    us_old, got = z.clips(zh_work)
    linemap = {}
    for ch in chs:
        pages, mp = new_pages(ch, drop); maps[ch['chapter']] = mp
        new = dict(ch); new['pages'] = pages
        (ROOT / f'data/book/ch{ch["chapter"]:02d}.json').write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    us_new = z.units()
    owner = {}                                     # (ch, page, new line) -> old unit ids in order
    for u in us_old:
        lines = [li for li in range(u['first'], u['last'] + 1) if (u['ch'], u['page'], li) not in drop]
        if not lines: continue
        owner.setdefault((u['ch'], u['page'], maps[u['ch']][u['page']][lines[0]]), []).append(u['id'])
    tfile = ROOT / 'data/book/timing-zh.json'; timing = json.loads(tfile.read_text())
    for n in range(1, 23):
        mine = [u for u in us_new if u['ch'] == n]
        pages = [[] for _ in range(max(u['page'] for u in mine) + 1)]
        parts, t, prev = [np.zeros(int(z.LEAD * z.SR), dtype=np.float32)], z.LEAD, None
        for u in mine:
            ids = []
            for li in range(u['first'], u['last'] + 1): ids += [i for i in owner.get((n, u['page'], li), []) if i not in ids]
            pieces = []
            for k, i in enumerate(ids):
                if k: pieces.append(np.zeros(int(0.35 * z.SR), dtype=np.float32))
                pieces.append(z.voiced(us_old, got, i))
            a = np.concatenate(pieces)
            key = (u['page'], u['para'])
            if prev is not None:
                g = z.GAP_UNIT if key == prev else z.GAP_PARA
                parts.append(np.zeros(int(g * z.SR), dtype=np.float32)); t += int(g * z.SR) / z.SR
            parts.append(a)
            if key == prev: pages[u['page']][-1][1] = round(t + len(a) / z.SR, 2); pages[u['page']][-1][3] = u['last']
            else: pages[u['page']].append([round(t, 2), round(t + len(a) / z.SR, 2), u['first'], u['last']])
            t += len(a) / z.SR; prev = key
        parts.append(np.zeros(int(z.TAIL * z.SR), dtype=np.float32))
        x = np.concatenate(parts)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(z.SR), '-ac', '1', '-i', '-', '-b:a', '64k',
                        str(ROOT / f'audio/story/zh/ch{n:02d}.mp3')], input=(np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes(), check=True)
        timing[str(n)] = {'dur': round(len(x) / z.SR, 2), 'title': None, 'pages': pages}
        print('zh', f'ch{n:02d}', f'{len(x) / z.SR:.0f} s')
    tfile.write_text(json.dumps(timing, separators=(',', ':')))
    print('removed', len(drop), 'tag lines')


if __name__ == '__main__' and sys.argv[1:2] == ['apply']:
    apply(Path(sys.argv[2]), Path(sys.argv[3]))
