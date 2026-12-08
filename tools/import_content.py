#!/usr/bin/env python3
"""Build the app's story data and copy art from the Zenji's Journey source packs.

Usage:
  python3 tools/import_content.py --content <content-pack> --handover <Zenji_Game_Handover>

  --content   unzipped zenjis-journey-content-pack (has content/ and assets/)
  --handover  unzipped Zenji_Game_Handover (has site/dist/book with aligned art)

Writes data/book/*.json and copies art into assets/. Chinese lines come from
tools/zh/chNN.json (one list of strings per page, same order as tools/zh-src).
Re-run any time; it only rewrites generated files. After a re-run, run tools/align_audio.py again
so the narration timing matches the rebuilt pages.
"""
import argparse, json, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HAN = re.compile(r'[㐀-鿿]')


def norm(s):
    return re.sub(r'\s+', '', s)


def load_manifest(handover):
    src = (handover / 'site/dist/book/manifest.js').read_text(encoding='utf-8')
    return json.loads(src[src.index('{'):src.rindex('}') + 1])['chapters']


def pinyin_for(text):
    """Space-joined pinyin, one syllable per Han character, in reading order."""
    try:
        from pypinyin import pinyin, Style
    except ImportError:
        return None
    out = []
    for syl, in pinyin(text, style=Style.TONE, errors=lambda x: [None] * len(x)):
        if syl is not None:
            out.append(syl)
    han = len(HAN.findall(text))
    if len(out) != han:  # fall back to per-character lookup so ruby stays aligned
        out = [pinyin(c, style=Style.TONE)[0][0] for c in text if HAN.match(c)]
    return ' '.join(out)


def split_pages(man_ch, lines):
    """Assign narration lines to the art-aligned pages of the handover manifest."""
    bounds, total = [], 0
    for p in man_ch['pages']:
        total += len(norm(p['text']['en']))
        bounds.append(total)
    n_total = sum(len(norm(l['en'])) for l in lines) or 1
    scale = total / n_total
    pages = [[] for _ in bounds]
    pos, k = 0, 0
    for l in lines:
        ln = len(norm(l['en'])) * scale
        mid = pos + ln / 2
        while k < len(bounds) - 1 and mid > bounds[k]:
            k += 1
        pages[k].append(l)
        pos += ln
    return pages


def build_words(content):
    """Vocabulary pools for the quiz generators (subject content, not UI text)."""
    w = json.loads((content / 'content/quiz/word_lists.json').read_text(encoding='utf-8'))
    one = lambda e: len(e) <= 4  # skip multi-emoji pictures
    out = {
        'en': [[x['w'], x['e']] for x in w['EV'] if one(x['e'])],
        'th': [[x['w'], x['e']] for x in w['TV'] if one(x['e'])],
        'thc': [[x['l'], x['n'], x['w'], x['e']] for x in w['TC']],
        'zh': [[x['c'], x['p'], x['e']] for x in w['ZV'] if one(x['e'])],
        'zhp': [[x[0], x[1], x[2]] for x in w['D_ZPH_ALL']],
        'zhn': w['ZNUM'], 'thn': w['TH_NUM'], 'enn': w['EN_NUM'],
        'tone': w['HW_TONE'], 'cats': w['CATS'], 'pools': w['POOLS'], 'big': w['CMP_REAL'],
        'odd': w['ODD_SETS'], 'shadow': w['SHADOW_PICS'],
        'pairs': [[q['l'], q['r']] for st in w['MATCH_SETS'] for q in st['pairs']],
    }
    (ROOT / 'data/words.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('words:', {k: len(v) for k, v in out.items()})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--content', required=True, type=Path)
    ap.add_argument('--handover', required=True, type=Path)
    ap.add_argument('--skip-art', action='store_true')
    a = ap.parse_args()

    build_words(a.content)
    narr = json.loads((a.content / 'content/storybook/storybook_narration.json').read_text(encoding='utf-8'))
    man = load_manifest(a.handover)
    meta = json.loads((a.content / 'content/storybook/storybook_meta.json').read_text(encoding='utf-8'))
    zh_titles_file = ROOT / 'tools/zh/titles.json'
    zh_titles = json.loads(zh_titles_file.read_text(encoding='utf-8')) if zh_titles_file.exists() else {}

    out_dir = ROOT / 'data/book'
    out_dir.mkdir(parents=True, exist_ok=True)
    src_dir = ROOT / 'tools/zh-src'
    src_dir.mkdir(parents=True, exist_ok=True)
    index, missing_zh, empty = [], [], 0

    for ci, (mc, nc) in enumerate(zip(man, narr['chapters'])):
        num = ci + 1
        lines = [dict(l, _j=j) for j, pg in enumerate(nc['pages']) for l in pg]
        pages = split_pages(mc, lines)
        empty += sum(1 for p in pages if not p)

        # one paragraph number per chapter (the script numbers them per page), so the reader and
        # the audio timing can group lines without guessing
        g, prev = -1, None
        for l in lines:
            key = (l['_j'], l.get('para'))
            if key != prev: g += 1; prev = key
            l['_g'] = g

        # source file for translators: same page/line order as the built chapter
        (src_dir / f'ch{num:02d}.json').write_text(json.dumps({
            'chapter': num, 'title': nc['title'],
            'pages': [[{'s': l['speaker'], 'en': l['en'], 'th': l['th']} for l in pg] for pg in pages],
        }, ensure_ascii=False, indent=1), encoding='utf-8')

        zh_file = ROOT / f'tools/zh/ch{num:02d}.json'
        zh = None
        if zh_file.exists():
            zh = json.loads(zh_file.read_text(encoding='utf-8'))
            zp = zh['pages'] if isinstance(zh, dict) else zh
            if [len(p) for p in zp] != [len(p) for p in pages]:
                print(f'!! ch{num:02d}: Chinese line counts differ from source; skipped', file=sys.stderr)
                zh = None
            else:
                zh = zp
        if zh is None:
            missing_zh.append(num)

        built = []
        for pi, (mp, pg) in enumerate(zip(mc['pages'], pages)):
            page = {'id': mp['id'], 'd': f"assets/book/d/{mp['id']}.webp", 'p': f"assets/book/p/{mp['id']}.webp",
                    'en': [[l['speaker'], l['en'], l['_g']] for l in pg],
                    # Thai line for line with the English; the hero's name uses the corrected spelling
                    'th': [[l['th'].replace('พิพ', 'พิป')] for l in pg]}
            if zh:
                page['zh'] = [[t, pinyin_for(t) or ''] for t in zh[pi]]
            built.append(page)
        (out_dir / f'ch{num:02d}.json').write_text(json.dumps({'chapter': num, 'pages': built}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

        title = dict(nc['title'])
        title['th'] = mc['title']['th']
        if str(num) in zh_titles:
            title['zh'] = zh_titles[str(num)]
            title['py'] = pinyin_for(title['zh'])
        index.append({'id': num, 'title': title, 'pages': len(built), 'cover': mc['pages'][0]['id'], 'zh': zh is not None})

    (out_dir / 'index.json').write_text(json.dumps({
        'chapters': index,
        'parts': [{'from': 1, 'to': 12, 'title': {'en': 'The Seven Islands', 'th': 'หมู่เกาะทั้งเจ็ด', 'zh': '七座岛屿'}},
                  {'from': 13, 'to': 22, 'title': {'en': 'The Great Island Sportday', 'th': 'มหกรรมกีฬาแห่งหมู่เกาะ', 'zh': '海岛运动会'}}],
        'cast': {k: {'voice': v['voice']} for k, v in narr['cast'].items()},
    }, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'book: {len(index)} chapters, {sum(c["pages"] for c in index)} pages, empty pages {empty}, chapters without Chinese: {missing_zh or "none"}')

    if a.skip_art:
        return
    book = a.handover / 'site/dist/book'
    for style in ('d', 'p'):
        dst = ROOT / 'assets/book' / style
        dst.mkdir(parents=True, exist_ok=True)
        for f in sorted((book / style).glob('*.webp')):
            shutil.copy2(f, dst / f.name)
    ui = ROOT / 'assets/ui'
    ui.mkdir(parents=True, exist_ok=True)
    for f in (a.handover / 'site/dist/assets').glob('*.webp'):
        shutil.copy2(f, ui / f.name)
    cards = ROOT / 'assets/cards'
    cards.mkdir(parents=True, exist_ok=True)
    rename = {'mario': 'pip', 'lugi': 'coral', 'yoshi': 'otto', 'lumos': 'nori', 'kaiba': 'moku', 'magnum': 'grumble',
              'roxy': 'flara', 'ronin': 'dusk', 'mario-parents': 'pip-parents', 'lugi-parents': 'coral-parents'}
    for f in (a.content / 'assets/cards/pip/full').glob('*.webp'):
        shutil.copy2(f, cards / (rename.get(f.stem, f.stem) + '.webp'))
    print('art copied')


if __name__ == '__main__':
    main()
