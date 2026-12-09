#!/usr/bin/env python3
"""Check a question bank file (data/bank/<subject>.json) before the game uses it.

    python3 tools/check_bank.py data/bank/thai.json [...]

Item format (one question each):
  {"lv": 1|2|3, "src": "where it came from", "kind": "choice"|"order"|"write",
   "prompt": {"en": "...", "th": "...", "zh": "..."},
   "visual": "emoji and/or short text shown big (plain text, no HTML), may be empty",
   "vlang": "en"|"th"|"zh"|"" (language of text inside visual, for the right font),
   "answer": "right option (choice)", "wrong": ["2 or 3 wrong options"],
   "tiles": ["tiles in the RIGHT order (order)"],
   "target": "what to write (write)", "mode": "trace"|"answer", "script": "latin"|"th"|"zh",
   "say": [["text to read aloud", "en"|"th"|"zh"]]   (optional)}
"""
import json, re, sys
EMOJI_OR_TEXT = re.compile(r'[<>]')
bad = 0
for path in sys.argv[1:]:
    items = json.load(open(path, encoding='utf-8'))['items']; seen = set(); errs = []
    for i, q in enumerate(items):
        e = lambda m: errs.append(f'{i}: {m} :: {json.dumps(q, ensure_ascii=False)[:160]}')
        if q.get('lv') not in (1, 2, 3): e('lv must be 1, 2 or 3')
        p = q.get('prompt', {})
        if not all(isinstance(p.get(k), str) and p[k].strip() for k in ('en', 'th', 'zh')): e('prompt needs en, th and zh')
        if EMOJI_OR_TEXT.search(q.get('visual', '')) : e('visual must be plain text (no < or >)')
        k = q.get('kind')
        if k == 'choice':
            w = q.get('wrong', [])
            if not q.get('answer') or not 2 <= len(w) <= 3: e('choice needs answer and 2-3 wrong')
            if q.get('answer') in w or len(set(w)) != len(w): e('options must all differ')
            key = (q.get('visual'), q.get('answer'), tuple(sorted(w)))
        elif k == 'order':
            t = q.get('tiles', [])
            if not 2 <= len(t) <= 8: e('order needs 2-8 tiles')
            key = tuple(t)
        elif k == 'write':
            if not q.get('target') or q.get('mode') not in ('trace', 'answer') or q.get('script') not in ('latin', 'th', 'zh'): e('write needs target, mode, script')
            if q.get('mode') == 'answer' and not re.fullmatch(r'\d', q.get('target', '')): e('answer mode only for one digit')
            if len(q.get('target', '')) > 6: e('write target too long (max 6)')
            key = (q.get('target'), q.get('visual'))
        else: e('kind must be choice, order or write'); continue
        for s in q.get('say', []):
            if not (isinstance(s, list) and len(s) == 2 and s[1] in ('en', 'th', 'zh')): e('say entries are [text, lang]')
        if key in seen: e('duplicate question')
        seen.add(key)
    bad += len(errs)
    print(f'{path}: {len(items)} items, levels', {l: sum(1 for q in items if q.get("lv") == l) for l in (1, 2, 3)}, 'kinds', {k: sum(1 for q in items if q.get("kind") == k) for k in ('choice', 'order', 'write')}, f'{len(errs)} problems')
    for x in errs[:25]: print('  ', x)
sys.exit(1 if bad else 0)
