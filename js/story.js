// Storybook: chapter shelf, the narrated reader, and the page player the adventure reuses for story scenes.
import { t, L, getLang } from './i18n.js';
import { state, save } from './store.js';
import { $, $$, esc, icon } from './ui.js';
import { say, stopVoice, sfx, music, track, playTrack, voiceOn } from './audio.js';

let index = null;
const chapters = new Map();
export async function loadIndex() { if (!index) index = await (await fetch('data/book/index.json')).json(); return index; }
export async function loadChapter(n) {
  n = +n;
  if (!chapters.has(n)) chapters.set(n, await (await fetch(`data/book/ch${String(n).padStart(2, '0')}.json`)).json());
  return chapters.get(n);
}
export const chapterTitle = c => L(c.title);

// recorded narration: paragraph times per chapter and page, made by tools/align_audio.py
const timings = {};
async function loadTiming(lang) {
  if (!(lang in timings)) { try { const r = await fetch(`data/book/timing-${lang}.json`); timings[lang] = r.ok ? await r.json() : null; } catch { timings[lang] = null; } }
  return timings[lang];
}
// device-voice fallback: [pitch, rate] per speaker, so characters still sound different
const TTS = { narrator: [1, 0.92], pip: [1.35, 1], coral: [1.55, 0.98], otto: [1.45, 1.08], nori: [1.75, 1], moku: [0.8, 0.84], philosopher: [0.7, 0.86], suriya: [0.6, 0.95], chandra: [0.85, 0.9], dusk: [0.65, 0.84], flara: [1.25, 1.02], pajinko: [1.15, 1.1], grumble: [0.5, 0.9], glim: [0.9, 1], parrot: [1.3, 1.1], turtle: [0.6, 0.76], spider: [1.1, 0.86], bram: [0.75, 0.95], king: [0.7, 0.9], queen: [1.2, 0.9] };
const HAN = /[\u3400-\u9fff]/;
// story sound effects: the first cue word found in a paragraph plays its effect once
const CUES = [[/\b(volcano\w*|erupt\w*)\b/i, 'volcano'], [/\b(lava|magma|molten)\b/i, 'lava'], [/\b(swords?|clang|clash|shields?|spears?)\b/i, 'clash'], [/\b(fire|flames?|blaz\w*)\b/i, 'fire'], [/\b(magic\w*|spell|sparkl\w*|shimmer\w*|glow\w*)\b/i, 'magic'], [/\b(splash\w*|plunged|dived?)\b/i, 'splash'], [/\b(whoosh\w*|zoom\w*|swoosh\w*|gust)\b/i, 'whoosh']];
const cueFor = (text, ch) => (ch === 3 && /\b(BOOM|RUMBL\w*)\b/.test(text) ? 'volcano' : (CUES.find(([re]) => re.test(text)) || [])[1]);   // chapter 3 is Lava Land

/** Lines of one page in a language: [{ s, text, py, para }] */
export function linesFor(page, lang) {
  if (lang === 'th') return page.th.map(([text], i) => ({ s: page.en[i][0], text, para: page.en[i][2] }));
  if (lang === 'zh' && page.zh) return page.zh.map(([text, py], i) => ({ s: page.en[i][0], text, py, para: page.en[i][2] }));
  return page.en.map(([s, text, para]) => ({ s, text, para }));
}
function ruby(text, py) {
  const syl = (py || '').split(' ').filter(Boolean); let k = 0;
  return Array.from(text).map(c => (HAN.test(c) && syl[k] ? `<ruby>${c}<rt>${syl[k++]}</rt></ruby>` : esc(c))).join('');
}
function textHTML(lines, lang, pinyin) {
  const paras = []; let last = null;
  lines.forEach((l, i) => {
    const span = `<span data-line="${i}">${lang === 'zh' && pinyin && l.py ? ruby(l.text, l.py) : esc(l.text)}</span>`;
    if (last && last.para === l.para) last.html += lang === 'zh' ? span : ' ' + span;
    else paras.push(last = { para: l.para, html: span });
  });
  return paras.map(p => `<p>${p.html}</p>`).join('');
}
const seg = (name, items, active) => `<div class="seg" role="group">${items.map(([k, label]) => `<button data-${name}="${k}" aria-pressed="${k === active}">${label}</button>`).join('')}</div>`;

/**
 * Show pages [from, to) of a chapter with art, text and narration.
 * opts: { chapter, from, to, start, lang, allowLang, top, finishLabel, onFinish, onPage }
 */
export function mountPages(host, opts) {
  const { chapter, from = 0, to = chapter.pages.length } = opts;
  let idx = Math.min(to - 1, Math.max(from, opts.start ?? from)), lang = opts.lang, playing = false, alive = true, noteKey = '';
  let hl = [0, 0], timer = 0, cued = '';
  const r = state.reader;
  const file = () => `audio/story/${lang}/ch${String(chapter.chapter).padStart(2, '0')}.mp3`;
  const shown = () => (lang === 'zh' && !chapter.pages[idx].zh ? 'en' : lang);   // language actually on the page

  function draw() {
    const page = chapter.pages[idx], lines = linesFor(page, shown()), last = idx === to - 1;
    host.innerHTML = `<section class="reader">
      <div class="reader-top">${opts.top || ''}</div>
      <div class="options">
        ${opts.allowLang ? `<span><span class="opt-label">${t('storyLang')}</span>${seg('lang', [['en', 'English'], ['th', 'ไทย'], ['zh', '中文']], lang)}</span>` : ''}
        <span><span class="opt-label">${t('art')}</span>${seg('style', [['d', t('drawing')], ['p', `<span title="${t('painterly')}">${t('painterlyShort')}</span>`]], r.style)}</span>
        ${lang === 'zh' ? `<button class="chip" data-toggle="pinyin" aria-pressed="${r.pinyin}">${t('pinyin')}</button>` : ''}
        <button class="chip" data-toggle="auto" aria-pressed="${r.auto}">${t('autoTurn')}</button>
      </div>
      <div class="spread">
        <div class="art card"><img src="${page[r.style]}" alt="" id="art-img"></div>
        <div class="card text" lang="${shown()}" id="story-text">${textHTML(lines, shown(), r.pinyin)}</div>
      </div>
      <div class="transport">
        <button class="sec-btn" data-turn="-1" ${idx === from ? 'disabled' : ''} aria-label="${t('prevPage')}">${icon('back')}</button>
        <button class="btn" data-voice aria-label="${t(playing ? 'pauseVoice' : 'playVoice')}">${icon(playing ? 'pause' : 'play')}</button>
        <span class="page-no">${idx - from + 1} / ${to - from}</span>
        ${last ? `<button class="btn" data-finish>${opts.finishLabel || t('next')} ${icon('fwd')}</button>` : `<button class="sec-btn" data-turn="1" aria-label="${t('nextPage')}">${icon('fwd')}</button>`}
      </div>
      <p class="voice-note" id="voice-note"></p></section>`;
    const nx = chapter.pages[idx + 1]; if (nx && idx + 1 < to) { const im = new Image(); im.src = nx[r.style]; }   // warm the next picture
    note(); mark();
  }
  function mark() {
    let cur = null;
    $$('[data-line]', host).forEach(el => {
      const i = +el.dataset.line, on = playing && i >= hl[0] && i <= hl[1];
      el.classList.toggle('reading', on);
      if (on && !cur) cur = el;
    });
    if (cur) cur.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const note = () => { const n = $('#voice-note', host); if (n) n.textContent = lang !== shown() ? t('zhPending') : noteKey ? t(noteKey) : ''; };
  function setNote(k) { if (noteKey !== k) { noteKey = k; note(); } }
  function setPlaying(v) {
    playing = v;
    const b = $('[data-voice]', host);
    if (b) { b.innerHTML = icon(v ? 'pause' : 'play'); b.setAttribute('aria-label', t(v ? 'pauseVoice' : 'playVoice')); }
    mark();
  }
  function focus(a, b) {
    hl = [a, b]; mark();
    const page = chapter.pages[idx], key = idx + ':' + a, cue = cueFor(page.en.slice(a, b + 1).map(l => l[1]).join(' '), chapter.chapter);
    if (cue && cued !== key) { cued = key; setTimeout(() => { if (alive && playing) sfx(cue); }, 500); }
  }
  function halt() { clearInterval(timer); timer = 0; stopVoice(); }

  async function narrate(startLine = 0) {
    halt();
    if (!voiceOn()) { setNote('voiceOff'); setPlaying(false); return; }
    const here = idx, tm = lang === shown() ? (await loadTiming(lang))?.[chapter.chapter] : null;
    if (!alive || idx !== here) return;
    if (tm?.pages[idx]?.length && await recorded(tm, startLine)) return;
    if (!alive || idx !== here) return;
    spoken(startLine);
  }
  // recorded chapter: play from the paragraph that holds startLine and follow the clock
  async function recorded(tm, startLine) {
    let paras = tm.pages[idx];
    const k = Math.max(0, paras.findIndex(p => startLine <= p[3])), here = idx;
    setPlaying(true); focus(paras[k][2], paras[k][3]);
    if (!(await playTrack(file(), Math.max(0, paras[k][0] - 0.1)))) { if (alive && idx === here) setPlaying(false); return !alive || idx !== here; }
    if (!alive || idx !== here) { stopVoice(); return true; }
    setNote('');
    timer = setInterval(() => {
      if (!alive) return halt();
      const now = track.currentTime, at = paras.findIndex(p => now < p[1] + 0.3);
      if (at >= 0) { if (paras[at][2] !== hl[0]) focus(paras[at][2], paras[at][3]); if (track.ended) { halt(); setPlaying(false); } return; }
      // this page has been read
      const next = tm.pages[idx + 1];
      if (r.auto && idx < to - 1 && next?.length && !track.ended) {
        idx++; sfx('page'); opts.onPage?.(idx); draw(); paras = next; focus(paras[0][2], paras[0][3]);
        if (Math.abs(track.currentTime - paras[0][0]) > 4) track.currentTime = Math.max(0, paras[0][0] - 0.1);
      } else { halt(); hl = [0, 0]; setPlaying(false); }
    }, 120);
    return true;
  }
  // no recording: the device voice reads line by line
  async function spoken(startLine) {
    const here = idx, lines = linesFor(chapter.pages[idx], shown());
    setPlaying(true);
    for (let i = startLine; i < lines.length; i++) {
      focus(i, i);
      const l = lines[i], [pitch, rate] = TTS[l.s] || TTS.narrator;
      const how = await say(l.text, shown(), { tts: { pitch, rate } });
      if (!alive || how === 'stopped' || idx !== here) return;
      if (how === 'none') { setNote('noVoice'); setPlaying(false); return; }
      setNote('deviceVoice');
    }
    if (r.auto && idx < to - 1) turn(1, true); else { hl = [0, 0]; setPlaying(false); }
  }
  function turn(d, keepPlaying = false) {
    const n = idx + d; if (n < from || n >= to) return;
    const was = keepPlaying || playing;
    halt(); idx = n; hl = [0, 0]; sfx('page');
    opts.onPage?.(idx);
    playing = was; draw();
    if (was) narrate(0);
  }
  function onClick(e) {
    const b = e.target.closest('button,[data-line]'); if (!b || !host.contains(b)) return;
    if (b.dataset.turn) turn(+b.dataset.turn);
    else if (b.dataset.voice !== undefined) { if (playing) { halt(); setPlaying(false); } else narrate(hl[0]); }
    else if (b.dataset.line !== undefined) narrate(+b.dataset.line);
    else if (b.dataset.style) { r.style = b.dataset.style; save(); sfx('tap'); $('#art-img', host).src = chapter.pages[idx][r.style]; $$('[data-style]', host).forEach(x => x.setAttribute('aria-pressed', x.dataset.style === r.style)); }
    else if (b.dataset.lang) { const was = playing; halt(); lang = b.dataset.lang; r.lang = lang; save(); playing = false; noteKey = ''; sfx('tap'); draw(); if (was) narrate(hl[0]); }
    else if (b.dataset.toggle) { const k = b.dataset.toggle; r[k] = !r[k]; save(); sfx('tap'); if (k === 'pinyin') draw(); else b.setAttribute('aria-pressed', r[k]); }
    else if (b.dataset.finish !== undefined) { halt(); alive = false; opts.onFinish?.(); }
  }
  function onKey(e) {
    if (e.target.closest('input,textarea')) return;
    if (e.key === 'ArrowRight') turn(1); else if (e.key === 'ArrowLeft') turn(-1);
  }
  host.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey);
  draw();
  if (opts.autoplay) narrate(0);
  return () => { alive = false; halt(); host.removeEventListener('click', onClick); window.removeEventListener('keydown', onKey); };
}

// ---------- Storytelling mode ----------
export async function shelfPage({ main, stale }) {
  const ix = await loadIndex(), r = state.reader, lang = getLang();
  if (stale()) return;
  const mark = ix.chapters.find(c => c.id === r.ch) || ix.chapters[0];
  const card = c => `<button class="card chapter-card" data-go="read/${c.id}"><img loading="lazy" src="assets/book/${r.style}/${c.cover}.webp" alt=""><span><small>${t('chapter', c.id)}</small><b>${esc(chapterTitle(c))}</b></span></button>`;
  main.innerHTML = `<div class="back-row"><div><div class="kicker">${icon('book')}${t('family')}</div><h1>${t('bookTitle')}</h1></div></div>
    <div class="card bookmark"><img src="assets/book/${r.style}/${mark.cover}.webp" alt=""><div><span class="muted">${t('bookmark')}</span><h2>${esc(chapterTitle(mark))}</h2><p class="muted">${t('chapter', mark.id)} · ${t('page', Math.min(r.page + 1, mark.pages), mark.pages)}</p></div><button class="btn" data-go="read/${mark.id}">${icon('book')}${t('read')}</button></div>
    ${ix.parts.map(p => `<div class="section-head"><h2>${esc(L(p.title))}</h2></div><div class="shelf">${ix.chapters.filter(c => c.id >= p.from && c.id <= p.to).map(card).join('')}</div>`).join('')}`;
  music('story');
}
export async function readerPage({ main, go, setCleanup, stale }, n) {
  const ix = await loadIndex(), meta = ix.chapters.find(c => c.id === +n);
  if (stale()) return;
  if (!meta) return go('story');
  const chapter = await loadChapter(meta.id), r = state.reader;
  if (stale()) return;
  const start = r.ch === meta.id ? r.page : 0;
  r.ch = meta.id; r.page = start; save();
  document.body.classList.add('immersive'); music('story');
  const next = ix.chapters.find(c => c.id === meta.id + 1);
  setCleanup(mountPages(main, {
    chapter, start, lang: ['en', 'th', 'zh'].includes(r.lang) ? r.lang : getLang(), allowLang: true,
    top: `<button class="sec-btn" data-go="story">${icon('grid')}${t('chapters')}</button><div class="grow"><div class="sub">${t('chapter', meta.id)}</div><h1>${esc(chapterTitle(meta))}</h1></div>`,
    finishLabel: next ? t('nextChapter') : t('chapters'),
    onPage: i => { r.page = i; save(); },
    onFinish: () => { sfx('star'); if (next) { r.ch = next.id; r.page = 0; save(); go('read/' + next.id); } else go('story'); },
  }));
}
