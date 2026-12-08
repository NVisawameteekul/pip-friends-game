// Question generators. Every question is one of two kinds:
//   choice — pick the right option          { kind, prompt, visual, options:[{html, ok}], cols }
//   order  — tap tiles into the right order { kind, prompt, visual, tiles:[{html, v}], answer:[v...] }
// `say` lists extra things to read aloud after the prompt, in the language of the subject.
import { t } from './i18n.js';
import { rnd, pick, shuffle, sample, emo, esc } from './ui.js';

let W = null;
export async function loadWords() {
  if (!W) W = await (await fetch('data/words.json')).json();
  return W;
}

const num = n => ({ html: String(n), v: String(n) });
const choice = (prompt, visual, right, wrongs, extra = {}) => ({
  kind: 'choice', prompt, visual,
  options: shuffle([{ html: right, ok: true }, ...wrongs.map(h => ({ html: h, ok: false }))]),
  cols: wrongs.length === 2 ? 3 : 2, ...extra,
});
const order = (prompt, visual, tiles, extra = {}) => {
  let mixed = shuffle(tiles);
  if (tiles.length > 1) while (mixed.every((x, i) => x.v === tiles[i].v)) mixed = shuffle(tiles);
  return { kind: 'order', prompt, visual, tiles: mixed, answer: tiles.map(x => x.v), ...extra };
};
function near(n, count, lo = 0, hi = 999) {
  const s = new Set();
  let guard = 0;
  while (s.size < count && guard++ < 200) { const v = n + rnd(7) - 3; if (v !== n && v >= lo && v <= hi) s.add(v); }
  for (let v = lo; s.size < count; v++) if (v !== n) s.add(v);
  return [...s];
}
const others = (list, item, n, key = x => x[0]) => sample(list.filter(x => key(x) !== key(item)), n);
const word = (w, small) => `<span class="w">${esc(w)}</span>${small ? `<small>${esc(small)}</small>` : ''}`;

// ---------- Math ----------
const things = ['🍎', '🐟', '⭐', '🍓', '🐥', '🌸', '🍪', '🎈', '🐞', '🍊'];
const M = {
  count(lv) {
    const n = lv === 1 ? 1 + rnd(9) : lv === 2 ? 6 + rnd(10) : 11 + rnd(10), e = pick(things);
    return choice(t('qCount'), `<span style="letter-spacing:.08em">${e.repeat(n)}</span>`, String(n), near(n, 3, 1, 20).map(String));
  },
  sum(lv) {
    let a, b, op = rnd(2) ? '+' : '−';
    if (lv === 1) { a = 1 + rnd(5); b = 1 + rnd(4); }
    else if (lv === 2) { a = 4 + rnd(9); b = 2 + rnd(7); }
    else { const t1 = 1 + rnd(7), u1 = rnd(8); const t2 = 1 + rnd(8 - t1), u2 = rnd(9 - u1) ; a = t1 * 10 + u1; b = t2 * 10 + u2; }
    if (op === '−' && b > a) [a, b] = [b, a];
    if (op === '−' && lv === 3) { const t1 = 2 + rnd(7), u1 = 2 + rnd(8); a = t1 * 10 + u1; b = (1 + rnd(t1 - 1)) * 10 + rnd(u1 + 1); }
    const ans = op === '+' ? a + b : a - b;
    const pic = lv === 1 ? `<small>${op === '+' ? things[0].repeat(a) + ' + ' + things[0].repeat(b) : things[0].repeat(a)}</small>` : '';
    return choice(t('qAdd'), `<span class="sum">${a} ${op} ${b} = <span class="slot">?</span></span>${pic}`, String(ans), near(ans, 3, 0, 99).map(String));
  },
  sign(lv) {
    const max = lv === 1 ? 10 : lv === 2 ? 20 : 99;
    const a = 1 + rnd(max), b = rnd(4) === 0 ? a : 1 + rnd(max);
    const ans = a > b ? '>' : a < b ? '<' : '=';
    return choice(t('qSign'), `<span class="sum">${a} <span class="slot">?</span> ${b}</span>`, ans, ['>', '<', '='].filter(s => s !== ans));
  },
  missing(lv) {
    const stepBy = lv === 1 ? 1 : pick(lv === 2 ? [1, 2] : [2, 5, 10]), start = stepBy === 1 ? 1 + rnd(lv === 1 ? 6 : 15) : stepBy * (1 + rnd(4));
    const seq = [0, 1, 2, 3, 4].map(i => start + i * stepBy), gap = 1 + rnd(4);
    return choice(t('qMissing'), `<span class="sum">${seq.map((n, i) => i === gap ? '<span class="slot">?</span>' : n).join(', ')}</span>`, String(seq[gap]), near(seq[gap], 3, 0, 200).map(String));
  },
  sort(lv) {
    const n = lv === 1 ? 4 : 5, max = lv === 1 ? 10 : lv === 2 ? 20 : 99, set = new Set();
    while (set.size < n) set.add(1 + rnd(max));
    const up = lv === 1 || rnd(2) === 0, sorted = [...set].sort((a, b) => up ? a - b : b - a);
    return order(t(up ? 'qSortUp' : 'qSortDown'), '', sorted.map(num));
  },
  extreme(lv) {
    const max = lv === 2 ? 20 : 99, set = new Set();
    while (set.size < 4) set.add(1 + rnd(max));
    const big = rnd(2) === 0, all = [...set], ans = big ? Math.max(...all) : Math.min(...all);
    return choice(t(big ? 'qBiggest' : 'qSmallest'), '', String(ans), all.filter(n => n !== ans).map(String));
  },
};

// ---------- English ----------
const E = {
  findPic(lv) {
    const w = pick(W.en);
    return choice(t('qFindPic'), `<span class="visual word">${esc(w[0])}</span>`, emo(w[1]), others(W.en, w, 3, x => x[1]).map(x => emo(x[1])), { say: [[w[0], 'en']] });
  },
  findWord(lv) {
    const w = pick(W.en);
    return choice(t('qFindWord'), emo(w[1]), word(w[0]), others(W.en, w, 3).map(x => word(x[0])), { say: [[w[0], 'en']], sayAfter: true });
  },
  firstLetter(lv) {
    const w = pick(W.en), l = w[0][0], wrong = sample('abcdefghijklmnoprstw'.split('').filter(c => c !== l), 3);
    return choice(t('qFirstLetter'), `${emo(w[1])}<small>_${esc(w[0].slice(1))}</small>`, l, wrong, { say: [[w[0], 'en']] });
  },
  spell(lv) {
    const w = pick(W.en.filter(x => /^[a-z]+$/.test(x[0]) && x[0].length >= 3 && x[0].length <= (lv === 3 ? 6 : 4)));
    return order(t('qSpell'), emo(w[1]), w[0].split('').map(c => ({ html: c, v: c })), { say: [[w[0], 'en']] });
  },
  bigSmall(lv) {
    const l = pick('ABDEFGHIJLMNQRT'.split('')), wrong = sample('abdefghijlmnqrt'.split('').filter(c => c !== l.toLowerCase()), 3);
    return choice(t('qBigSmall'), `<span class="visual word">${l}</span>`, l.toLowerCase(), wrong);
  },
  numWord(lv) {
    const n = 1 + rnd(lv === 3 ? 20 : 10);
    return choice(t('qNumWord'), `<span class="visual word">${W.enn[n]}</span>`, String(n), near(n, 3, 0, 20).map(String), { say: [[W.enn[n], 'en']] });
  },
};

// ---------- Chinese ----------
const zhOpt = (x, showPy) => word(x[0], showPy ? x[1] : '');
const Z = {
  findPic(lv) {
    const w = pick(W.zh);
    return choice(t('qFindPic'), `<span class="visual word" lang="zh">${w[0]}${lv < 3 ? `<small>${w[1]}</small>` : ''}</span>`, emo(w[2]), others(W.zh, w, 3, x => x[2]).map(x => emo(x[2])), { say: [[w[0], 'zh']] });
  },
  findWord(lv) {
    const w = pick(W.zh);
    return choice(t('qFindWord'), emo(w[2]), zhOpt(w, lv === 1), others(W.zh, w, 3).map(x => zhOpt(x, lv === 1)), { say: [[w[0], 'zh']], sayAfter: true });
  },
  pinyin(lv) {
    const w = pick(W.zh);
    return choice(t('qPinyin'), `<span class="visual word">${w[1]}</span>`, zhOpt(w), others(W.zh, w, 3, x => x[1]).filter(x => x[0] !== w[0]).map(x => zhOpt(x)), { say: [[w[0], 'zh']] });
  },
  count(lv) {
    let idx = [0, 1, 2, 3, 4];
    if (lv > 1) idx = sample([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 5).sort((a, b) => a - b);
    return order(t(lv === 1 ? 'qZhCount' : 'qSortUp'), '', idx.map(i => ({ html: word(W.zhn[i][0], lv < 3 ? W.zhn[i][1] : ''), v: W.zhn[i][0] })), { say: lv === 1 ? [['一二三四五', 'zh']] : [] });
  },
  phrase(lv) {
    const p = pick(W.zhp.filter(x => x[0].length >= 2 && x[0].length <= (lv === 3 ? 6 : 4)));
    return order(t('qZhOrder'), `${emo(p[2])}<small>${p[1]}</small>`, p[0].split('').map(c => ({ html: c, v: c })), { say: [[p[0], 'zh']] });
  },
};

// ---------- Thai ----------
const thLead = 'เแโใไ';
const thFirst = w => (thLead.includes(w[0]) ? w[1] : w[0]);
const T = {
  findPic(lv) {
    const w = pick(W.th);
    return choice(t('qFindPic'), `<span class="visual word" lang="th">${w[0]}</span>`, emo(w[1]), others(W.th, w, 3, x => x[1]).map(x => emo(x[1])), { say: [[w[0], 'th']] });
  },
  findWord(lv) {
    const w = pick(W.th);
    return choice(t('qFindWord'), emo(w[1]), word(w[0]), others(W.th, w, 3).map(x => word(x[0])), { say: [[w[0], 'th']], sayAfter: true });
  },
  cons(lv) {
    const c = pick(W.thc);
    return choice(t('qThCons'), `<span class="visual word" lang="th">${c[0]}${lv === 1 ? `<small>${c[1]}</small>` : ''}</span>`, emo(c[3]), others(W.thc, c, 3, x => x[3]).map(x => emo(x[3])), { say: [[c[1], 'th']] });
  },
  first(lv) {
    const w = pick(W.th), f = thFirst(w[0]);
    const wrong = sample([...new Set(W.thc.map(x => x[0]))].filter(c => c !== f), 3);
    return choice(t('qThFirst'), `${emo(w[1])}<small lang="th">${w[0]}</small>`, f, wrong, { say: [[w[0], 'th']] });
  },
  tone(lv) {
    const x = pick(W.tone);
    return choice(t('qThTone'), emo(x[0]), word(x[1]), [word(x[2]), word(x[3])], { say: [[x[1], 'th']] });
  },
  numbers(lv) {
    const d = '๐๑๒๓๔๕๖๗๘๙', idx = lv === 1 ? [1, 2, 3, 4, 5] : sample([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 5).sort((a, b) => a - b);
    return order(t('qThNum'), '', idx.map(i => ({ html: word(d[i], lv === 1 ? String(i) : ''), v: d[i] })));
  },
};

// ---------- Brain teasers ----------
const B = {
  pattern(lv) {
    const p = sample(pick(W.pools), 3), shapes = lv === 1 ? ['ABABAB'] : lv === 2 ? ['AABAAB', 'ABCABC', 'ABBABB'] : ['ABCABCAB', 'AABBAABB', 'ABACABAC'];
    const full = pick(shapes).split('').map(c => p['ABC'.indexOf(c)]), shown = full.slice(0, -1), ans = full[full.length - 1];
    return choice(t('qPattern'), shown.join(' ') + ' <span class="slot">?</span>', emo(ans), p.filter(x => x !== ans).concat(lv > 1 ? [] : [pick(W.pools.flat().filter(x => !p.includes(x)))]).slice(0, 2).map(emo));
  },
  odd(lv) {
    const s = pick(W.odd), flip = rnd(2), a = s[flip], b = s[1 - flip], n = lv === 1 ? 4 : 6;
    return { kind: 'choice', prompt: t('qOdd'), visual: '', cols: n === 4 ? 2 : 3, options: shuffle([{ html: emo(b), ok: true }, ...Array(n - 1).fill(0).map(() => ({ html: emo(a), ok: false }))]) };
  },
  belong(lv) {
    const [c1, c2] = sample(W.cats, 2);
    return choice(t('qBelong'), '', emo(pick(c2)), sample(c1, 3).map(emo));
  },
  size(lv) {
    const p = pick(W.big), big = rnd(2) === 0;
    return choice(t(big ? 'qBigger' : 'qSmaller'), '', emo(p[big ? 0 : 1]), [emo(p[big ? 1 : 0])], { cols: 2 });
  },
  shadow(lv) {
    const s = pick(W.shadow);
    return choice(t('qShadow'), `<span class="emo" style="filter:brightness(0) opacity(.8)">${s}</span>`, emo(s), others(W.shadow, s, 3, x => x).map(emo));
  },
  pair(lv) {
    const p = pick(W.pairs), wrong = sample(W.pairs.filter(x => x[1] !== p[1] && x[0] !== p[0]).map(x => x[1]).filter((x, i, a) => a.indexOf(x) === i), 3);
    return choice(t('qPair'), emo(p[0]), emo(p[1]), wrong.map(emo));
  },
  grow(lv) {
    const e = pick(['🐘', '🐟', '🌳', '⭐', '🍎', '🐢', '🚗', '🏠']), sizes = lv === 1 ? [20, 34, 50] : [18, 28, 40, 54];
    return order(t('qSize'), '', sizes.map(s => ({ html: `<span class="emo" style="font-size:${s}px">${e}</span>`, v: String(s) })));
  },
  seq(lv) {
    const stepBy = pick(lv === 2 ? [1, 2] : [2, 3, 5, 10]), down = lv === 3 && rnd(3) === 0, start = down ? stepBy * (6 + rnd(4)) : 1 + rnd(9);
    const seq = [0, 1, 2, 3, 4].map(i => start + (down ? -i : i) * stepBy);
    return choice(t('qSeq'), `<span class="sum">${seq.slice(0, 4).join(', ')}, <span class="slot">?</span></span>`, String(seq[4]), near(seq[4], 3, 0, 200).map(String));
  },
};

// Which generators each subject uses at each level.
const PLAN = {
  math: { g: M, 1: ['count', 'sum', 'sign', 'missing', 'sort'], 2: ['count', 'sum', 'sum', 'sign', 'missing', 'sort', 'extreme'], 3: ['sum', 'sum', 'sign', 'missing', 'sort', 'extreme'] },
  english: { g: E, 1: ['findPic', 'findPic', 'bigSmall', 'findWord'], 2: ['findWord', 'firstLetter', 'numWord', 'spell', 'findPic'], 3: ['spell', 'spell', 'firstLetter', 'findWord', 'numWord'] },
  chinese: { g: Z, 1: ['findPic', 'findPic', 'findWord', 'count'], 2: ['findWord', 'pinyin', 'findPic', 'count', 'phrase'], 3: ['findWord', 'pinyin', 'phrase', 'phrase', 'findPic', 'count'] },
  thai: { g: T, 1: ['findPic', 'cons', 'findWord', 'numbers'], 2: ['findWord', 'cons', 'first', 'tone', 'numbers'], 3: ['first', 'tone', 'tone', 'findWord', 'numbers', 'cons'] },
  brain: { g: B, 1: ['pattern', 'odd', 'belong', 'size', 'shadow', 'grow'], 2: ['pattern', 'odd', 'belong', 'pair', 'shadow', 'grow', 'seq'], 3: ['pattern', 'pair', 'belong', 'seq', 'seq', 'grow', 'odd'] },
};
export const SUBJECTS = [
  { id: 'math', glyph: '±', bg: '#d8e9eb', fg: '#366471' },
  { id: 'english', glyph: 'Aa', bg: '#e4ead4', fg: '#4b693b' },
  { id: 'chinese', glyph: '中', bg: '#f4dcdb', fg: '#99574d' },
  { id: 'thai', glyph: 'ก', bg: '#f7dfbf', fg: '#925223' },
  { id: 'brain', glyph: '◇', bg: '#eae1f0', fg: '#715685' },
];

/** Build a round of n questions drawn from one or more subjects. */
export function makeRound(subjects, level, n) {
  const out = [];
  let last = '';
  for (let i = 0; i < n; i++) {
    const sub = subjects[i % subjects.length], plan = PLAN[sub];
    let name, guard = 0;
    do { name = pick(plan[level]); } while (sub + name === last && guard++ < 8);
    last = sub + name;
    const q = plan.g[name](level);
    q.subject = sub; q.type = name;
    out.push(q);
  }
  return out;
}
