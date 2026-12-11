// Question generators. Every question is one of two kinds:
//   choice — pick the right option          { kind, prompt, visual, options:[{html, ok}], cols }
//   order  — tap tiles into the right order { kind, prompt, visual, tiles:[{html, v}], answer:[v...] }
// `say` lists extra things to read aloud after the prompt, in the language of the subject.
import { t, getLang } from './i18n.js';
const getLangSafe = () => getLang();
import { rnd, pick, shuffle, sample, emo, esc } from './ui.js';

let W = null, K2 = null;
const BANK = {};
const BANKS = ['english', 'chinese', 'thai', 'brain', 'k2'];
export async function loadWords() {
  if (!W) {
    [W, K2] = await Promise.all(['data/words.json', 'data/k2math.json'].map(async u => (await fetch(u)).json()));
    await Promise.all(BANKS.map(async b => { try { const r = await fetch(`data/bank/${b}.json`); if (r.ok) BANK[b] = (await r.json()).items; } catch { /* no bank yet */ } }));
  }
  return W;
}
// A question written out in a bank file (from the worksheets and books).
const visImg = q => (q.img ? `<img class="qimg${q.imgClass ? " " + q.imgClass : ""}" src="${esc(q.img)}" alt="">` : '') + vis(q.visual, q.vlang);
const vis = (text, lang) => text ? `<span class="visual word${[...text].length > 8 ? ' long' : ''}"${lang ? ` lang="${lang}"` : ''}>${esc(text)}</span>` : '';
const PIC_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u20e3\s]+$/u;
const picCount = x => [...x.replace(/\s|\ufe0f|\u200d/g, '')].length;
// options of one question share one style, so a row of 3 stars and a row of 2 look alike
const opt = (x, lang, row, long) => PIC_ONLY.test(x)
  ? (row ? `<span class="emo-row">${esc(x)}</span>` : emo(x))
  : `<span class="w${(long ?? [...x].length > 7) ? ' long' : ''}"${lang ? ` lang="${lang}"` : ''}>${esc(x)}</span>`;
const rowStyle = list => list.some(x => PIC_ONLY.test(x) && picCount(x) > 2);
function fromBankItem(q) {
  const L = getLang(), prompt = q.prompt[L] || q.prompt.en, extra = q.say ? { say: q.say, sayAfter: q.kind === 'order' || !!q.sayAfter } : {};   // a sentence to build is read after it is built
  if (q.kind === 'write') return write(prompt, visImg(q), q.target, q.mode, q.script, extra);
  if (q.kind === 'order') { const row = rowStyle(q.tiles); return order(prompt, visImg(q), q.tiles.map(x => ({ html: opt(x, q.olang || q.vlang, row), v: x })), extra); }
  const row = rowStyle([q.answer, ...q.wrong]);
  const all = [q.answer, ...q.wrong], wide = all.some(x => !PIC_ONLY.test(x) && ([...x].length > (/[\u3400-\u9fff]/.test(x) ? 5 : 12)));
  const long = !wide && all.some(x => [...x].length > 7);   // one size for every option
  return choice(prompt, visImg(q), opt(q.answer, q.olang || q.vlang, row, long), q.wrong.map(x => opt(x, q.olang || q.vlang, row, long)), wide ? { ...extra, cols: 1 } : extra);   // sentences get a whole row each
}
const bankGen = subject => lv => {
  const all = BANK[subject] || [], mine = all.filter(q => q.lv === lv);
  const pool = mine.length ? mine : all.filter(q => q.lv <= lv);
  return pool.length ? fromBankItem(pick(pool)) : null;
};

const num = n => ({ html: String(n), v: String(n) });
const choice = (prompt, visual, right, wrongs, extra = {}) => ({
  kind: 'choice', prompt, visual,
  options: shuffle([{ html: right, ok: true }, ...wrongs.map(h => ({ html: h, ok: false }))]),
  cols: wrongs.length === 2 ? 3 : 2, ...extra,
});
const order = (prompt, visual, tiles, extra = {}) => {
  let mixed = shuffle(tiles);
  let guard = 0;   // tiles like 谢 谢 can only come out one way, so give up after a few tries
  if (new Set(tiles.map(x => x.v)).size > 1) while (mixed.every((x, i) => x.v === tiles[i].v) && guard++ < 30) mixed = shuffle(tiles);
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
const write = (prompt, visual, target, mode, script = 'latin', extra = {}) => ({ kind: 'write', prompt, visual, target: String(target), mode, script, ...extra });
const word = (w, small) => `<span class="w">${esc(w)}</span>${small ? `<small>${esc(small)}</small>` : ''}`;

// ---------- Math ----------
const things = ['🍎', '🐟', '⭐', '🍓', '🐥', '🌸', '🍪', '🎈', '🐞', '🍊'];
const M = {
  writeSum(lv) {                       // answer is one digit, written by hand
    const ans = rnd(10), a = rnd(ans + 1), b = ans - a, minus = lv > 1 && rnd(2);
    const [x, y, op] = minus ? [ans + b, b, '−'] : [a, b, '+'];
    const pic = lv === 1 ? `<small>${'🍎'.repeat(x)}${op === '+' ? ' + ' + '🍎'.repeat(y) : ''}</small>` : '';
    return write(t('qWriteAns'), `<span class="sum">${x} ${op} ${y} = <span class="slot">?</span></span>${pic}`, ans, 'answer');
  },
  traceNum(lv) {
    const n = lv === 1 ? 1 + rnd(9) : 10 + rnd(lv === 2 ? 10 : 90);
    return write(t('qTraceNum'), lv === 1 ? `<small>${pick(things).repeat(n)}</small>` : '', n, 'trace', 'latin', { say: [[String(n), 'en']] });
  },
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
  traceLetter(lv) {
    const w = pick(W.en.filter(x => /^[a-z]+$/.test(x[0]) && x[0].length <= 4));
    const target = lv === 1 ? w[0][0].toUpperCase() : lv === 2 ? w[0][0] : w[0];
    return write(t(lv === 3 ? 'qTraceWord' : 'qTraceLetter'), `${emo(w[1])}<small>${esc(w[0])}</small>`, target, 'trace', 'latin', { say: [[w[0], 'en']] });
  },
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
const ZH_TRACE = ['一', '二', '三', '十', '人', '大', '小', '口', '山', '日', '月', '水', '火', '木', '上', '下', '中', '天', '土', '手'];
const Z = {
  traceChar(lv) {
    const c = lv === 1 ? W.zhn[rnd(10)][0] : pick(ZH_TRACE.concat(W.zh.filter(x => x[0].length === 1).map(x => x[0])));
    return write(t('qTraceChar'), '', c, 'trace', 'zh', { say: [[c, 'zh']] });
  },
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
  traceCons(lv) {
    const c = pick(W.thc);
    return write(t('qTraceThai'), `${emo(c[3])}<small lang="th">${c[1]}</small>`, c[0], 'trace', 'th', { say: [[c[1], 'th']] });
  },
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
    const e = pick(['🐘', '🐟', '🌳', '⭐', '🍎', '🐢', '🚗', '🏠']), sizes = lv === 1 ? [18, 30, 44] : [14, 22, 31, 42];
    return order(t('qSize'), '', sizes.map(s => ({ html: `<span class="emo" style="font-size:${s}px">${e}</span>`, v: String(s) })));
  },
  seq(lv) {
    const stepBy = pick(lv === 2 ? [1, 2] : [2, 3, 5, 10]), down = lv === 3 && rnd(3) === 0, start = down ? stepBy * (6 + rnd(4)) : 1 + rnd(9);
    const seq = [0, 1, 2, 3, 4].map(i => start + (down ? -i : i) * stepBy);
    return choice(t('qSeq'), `<span class="sum">${seq.slice(0, 4).join(', ')}, <span class="slot">?</span></span>`, String(seq[4]), near(seq[4], 3, 0, 200).map(String));
  },
};

// ---------- K2 worksheet practice ----------
// A third of the questions are the worksheet's own; the rest use the same forms with new numbers and new ways of asking.
const dots = (n, cls, crossed = 0) => `<span class="dots">${Array.from({ length: n }, (_, i) => `<i class="dot ${cls}${i >= n - crossed ? ' x' : ''}"></i>`).join('')}</span>`;
const column = (a, b, op) => `<span class="colsum"><span>${a}</span><span><b>${op}</b>${b}</span><span class="line"></span><span class="slot">?</span></span>`;
const fromBank = k => rnd(3) === 0 ? pick(K2[k]) : null;
const HEROES = { en: ['Pip', 'Coral', 'Otto', 'Nori', 'Moku'], th: ['พิป', 'คอรัล', 'ออตโต้', 'โนริ', 'โมคุ'], zh: ['皮普', '珊珊', '奥托', '诺莉', '莫库'] };
const TREATS = ['🐚', '🌸', '🥥', '🐟', '⭐', '🍪', '🎈', '🍓'];
const numOpts = (ans, lo, hi) => near(ans, 3, lo, hi).map(String);
const K = {
  add1(lv) {
    const src = fromBank('add1'); let [a, b, pic] = src || [1 + rnd(5), 1 + rnd(4), rnd(2)];
    if (!src && a + b > 9) b = 9 - a;
    const form = src ? 0 : rnd(5), ans = a + b;
    if (form === 1) return choice(t('qMissingNum'), `<span class="sum">${a} + <span class="slot">?</span> = ${ans}</span>${dots(a, 'o')}`, String(b), numOpts(b, 0, 9));
    if (form === 2) { const h = rnd(5), e = pick(TREATS); return choice(t('qStoryAdd', (HEROES[getLangSafe()] || HEROES.en)[h], a, b, e), `<small>${e.repeat(a)} + ${e.repeat(b)}</small>`, String(ans), numOpts(ans, 1, 12)); }
    if (form === 3) { const wrong = new Set(); let g = 0; while (wrong.size < 3 && g++ < 60) { const x = 1 + rnd(6), y = 1 + rnd(5); if (x + y !== ans) wrong.add(`${x} + ${y}`); } return choice(t('qWhichMakes', ans), dots(ans, 'o'), `${a} + ${b}`, [...wrong]); }
    if (form === 4) return write(t('qWriteAns'), `<span class="sum">${a} + ${b} = <span class="slot">?</span></span>${dots(a, 'o')}<b class="plus">+</b>${dots(b, 'b')}`, ans, 'answer');
    return choice(t(pic ? 'qDotsAdd' : 'qAdd'), `${pic ? `${dots(a, 'o')}<b class="plus">+</b>${dots(b, 'b')}` : ''}<span class="sum">${a} + ${b} = <span class="slot">?</span></span>`, String(ans), numOpts(ans, 1, 12));
  },
  sub1(lv) {
    const src = fromBank('sub1'); let [a, b, pic] = src || [3 + rnd(7), 1, rnd(2)];
    if (!src) b = 1 + rnd(a - 1);
    const form = src ? 0 : rnd(4), ans = a - b;
    if (form === 1) return choice(t('qMissingNum'), `<span class="sum">${a} − <span class="slot">?</span> = ${ans}</span>${dots(a, 'o', b)}`, String(b), numOpts(b, 0, 9));
    if (form === 2) { const h = rnd(5), e = pick(TREATS); return choice(t('qStorySub', (HEROES[getLangSafe()] || HEROES.en)[h], a, b, e), `<small>${e.repeat(a)}</small>`, String(ans), numOpts(ans, 0, 9)); }
    if (form === 3) return write(t('qWriteAns'), `<span class="sum">${a} − ${b} = <span class="slot">?</span></span>${dots(a, 'o', b)}`, ans, 'answer');
    return choice(t(pic ? 'qDotsSub' : 'qAdd'), `${pic ? dots(a, 'o', b) : ''}<span class="sum">${a} − ${b} = <span class="slot">?</span></span>`, String(ans), numOpts(ans, 0, 9));
  },
  add2(lv) {                               // no carrying, as on the worksheet
    const src = fromBank('add2'); let a, b;
    if (src) [a, b] = src; else { const t1 = 1 + rnd(6), u1 = rnd(9), u2 = rnd(10 - u1), t2 = rnd(2) ? 0 : 1 + rnd(8 - t1); a = t1 * 10 + u1; b = t2 * 10 + u2; if (!b) b = 1 + rnd(9 - u1 || 1); }
    const ans = a + b, form = src ? 0 : rnd(3);
    if (form === 1) return choice(t('qMissingNum'), `<span class="sum">${a} + <span class="slot">?</span> = ${ans}</span>`, String(b), numOpts(b, 0, 60));
    if (form === 2) return choice(t('qAdd'), `<span class="sum">${a} + ${b} = <span class="slot">?</span></span>`, String(ans), [ans + 10, ans - 10, ans + 1].filter(x => x > 0).map(String));
    return choice(t('qVertAdd'), column(a, b, '+'), String(ans), [...new Set([ans + 10, ans - 1, ans + 1, ans - 10])].filter(x => x > 0).slice(0, 3).map(String));
  },
  sub2(lv) {                               // no borrowing
    const src = fromBank('sub2'); let a, b;
    if (src) [a, b] = src; else { const t1 = 2 + rnd(7), u1 = 1 + rnd(9), u2 = rnd(u1 + 1), t2 = rnd(2) ? 0 : 1 + rnd(t1); a = t1 * 10 + u1; b = t2 * 10 + u2; if (!b) b = u1; }
    const ans = a - b, form = src ? 0 : rnd(3);
    if (form === 1) return choice(t('qMissingNum'), `<span class="sum">${a} − <span class="slot">?</span> = ${ans}</span>`, String(b), numOpts(b, 0, 60));
    if (form === 2) return choice(t('qAdd'), `<span class="sum">${a} − ${b} = <span class="slot">?</span></span>`, String(ans), [...new Set([ans + 10, ans + 1, Math.abs(ans - 10), ans + 2])].filter(x => x !== ans).slice(0, 3).map(String));
    return choice(t('qVertSub'), column(a, b, '−'), String(ans), [...new Set([ans + 10, ans + 1, Math.abs(ans - 1), Math.abs(ans - 10)])].filter(x => x !== ans).slice(0, 3).map(String));
  },
  cmp(lv) {
    const src = fromBank('cmp'); let [a, b, pic] = src || (rnd(2) ? [1 + rnd(9), 1 + rnd(9), rnd(2)] : [10 + rnd(89), 10 + rnd(89), 0]);
    if (!src && rnd(5) === 0) b = a;
    const form = src || a === b ? 0 : rnd(4), sign = a > b ? '>' : a < b ? '<' : '=';
    if (form === 1) return choice(t('qBigger'), '', String(Math.max(a, b)), [String(Math.min(a, b))], { cols: 2 });
    if (form === 2) return choice(t('qSmaller'), '', String(Math.min(a, b)), [String(Math.max(a, b))], { cols: 2 });
    if (form === 3) { const set = new Set([a, b]); while (set.size < 4) set.add(1 + rnd(a > 9 || b > 9 ? 98 : 9)); const up = [...set].sort((x, y) => x - y); return order(t('qSortUp'), '', up.map(num)); }
    const side = (n, cls) => (pic ? `<span class="cmpbox">${dots(n, cls)}</span>` : `<span>${n}</span>`);
    return choice(t(pic ? 'qCmpDots' : 'qSign'), `<span class="sum cmp">${side(a, 'o')} <span class="slot">?</span> ${side(b, 'b')}</span>`, sign, ['>', '<', '='].filter(x => x !== sign));
  },
};

// Which generators each subject uses at each level.
const PLAN = {
  math: { g: M, 1: ['count', 'sum', 'sign', 'missing', 'sort', 'traceNum', 'writeSum'], 2: ['count', 'sum', 'sum', 'sign', 'missing', 'sort', 'extreme', 'writeSum'], 3: ['sum', 'sum', 'sign', 'missing', 'sort', 'extreme', 'writeSum', 'traceNum'] },
  english: { g: E, 1: ['findPic', 'findPic', 'bigSmall', 'findWord', 'traceLetter', 'bank', 'bank'], 2: ['findWord', 'firstLetter', 'numWord', 'spell', 'findPic', 'traceLetter', 'bank', 'bank'], 3: ['spell', 'spell', 'firstLetter', 'findWord', 'numWord', 'traceLetter', 'bank', 'bank'] },
  chinese: { g: Z, 1: ['findPic', 'findPic', 'findWord', 'count', 'traceChar', 'bank', 'bank'], 2: ['findWord', 'pinyin', 'findPic', 'count', 'phrase', 'traceChar', 'bank', 'bank'], 3: ['findWord', 'pinyin', 'phrase', 'phrase', 'findPic', 'count', 'traceChar', 'bank', 'bank'] },
  thai: { g: T, 1: ['findPic', 'cons', 'findWord', 'numbers', 'traceCons', 'bank', 'bank'], 2: ['findWord', 'cons', 'first', 'tone', 'numbers', 'traceCons', 'bank', 'bank'], 3: ['first', 'tone', 'tone', 'findWord', 'numbers', 'cons', 'traceCons', 'bank', 'bank'] },
  k2: { g: K, 1: ['add1', 'sub1', 'bank', 'bank', 'bank'], 2: ['add2', 'sub2', 'add1', 'sub1', 'bank', 'bank', 'bank'], 3: ['cmp', 'cmp', 'add2', 'sub2', 'bank', 'bank', 'bank'] },
  brain: { g: B, 1: ['pattern', 'odd', 'belong', 'size', 'shadow', 'grow', 'bank', 'bank'], 2: ['pattern', 'odd', 'belong', 'pair', 'shadow', 'grow', 'seq', 'bank', 'bank'], 3: ['pattern', 'pair', 'belong', 'seq', 'seq', 'grow', 'odd', 'bank', 'bank'] },
};
export const SUBJECTS = [
  { id: 'math', glyph: '±', bg: '#d8e9eb', fg: '#366471' },
  { id: 'k2', glyph: '1+2', bg: '#fbe9bd', fg: '#8a5a12' },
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
    let q = name === 'bank' ? bankGen(sub)(level) : plan.g[name](level);
    if (!q) { const alt = plan[level].filter(x => x !== 'bank'); q = plan.g[pick(alt)](level); }
    q.subject = sub; q.type = name;
    out.push(q);
  }
  return out;
}
