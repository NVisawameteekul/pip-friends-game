// App shell: masthead, router, home and pure-quiz pages.
import { t, L, LANGS, getLang, setLang } from './i18n.js';
import { state, save, loadActive, addPlayer, selectPlayer, signOut, players, cleanName, totalStars } from './store.js';
import { $, esc, icon, stars, toast, openDialog, closeDialog, confetti } from './ui.js';
import { initAudio, music, sfx, stopVoice, refreshMusic } from './audio.js';
import { SUBJECTS, loadWords, makeRound } from './quiz-gen.js';
import { runRound } from './quiz-play.js';
import { adventureMap, islandPage, episodePage, albumPage } from './adventure.js';
import { shelfPage, readerPage } from './story.js';
import { kartPage } from './kart.js';
import { bindParentGate } from './parent.js';

const main = $('#main');
let cleanup = null;            // teardown for the page being left
let nav = 0;                   // counts navigations, so a page that finishes loading late can tell it was left
export const go = hash => { if (location.hash === '#' + hash) route(); else location.hash = hash; };
const QUESTIONS = 8;

// ---------- shell ----------
function navItems() {
  if (!state) return [];
  const p = state.parent, items = [['quiz', 'pencil', t('navQuiz')]];
  if (p.adventure) items.push(['adventure', 'map', t('navAdv')]);
  if (p.story) items.push(['story', 'book', t('navStory')]);
  if (p.kart) items.push(['kart', 'flag', t('navKart')]);
  if ((p.adventure || p.kart) && state.cards.length) items.push(['cards', 'cards', t('navCards')]);
  return items;
}
function shell(section) {
  const items = navItems(), nav = items.map(([k, ic, label]) => `<button data-go="${k}" ${k === section ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></button>`).join('');
  const langLabel = LANGS.find(x => x[0] === getLang())[1];
  const soundOn = !state || state.sound.music || state.sound.sfx || state.sound.voice;
  $('#mast').innerHTML = `<div class="mast-inner"><button class="brand" data-go="" aria-label="${t('app')}">${icon('brand')}<span>Zenji’s Journey</span></button>
    <nav class="mast-nav" aria-label="Sections">${nav}</nav>
    <div class="tools"><button class="tool" data-act="sound" aria-label="${t('sound')}">${icon(soundOn ? 'sound' : 'mute')}</button>
    <button class="tool" data-act="lang" aria-label="${t('language')}">${icon('globe')}<b>${langLabel}</b></button>
    ${state ? `<button class="avatar" data-act="profile" aria-label="${t('profile')}">${esc((Array.from(state.name)[0] || '✦').toLocaleUpperCase())}</button>` : ''}</div></div>`;
  $('#tabs').innerHTML = items.length > 1 ? nav : '';
  $('#foot').innerHTML = `<div><span>${icon('compass')} ${t('app')}</span>${state ? `<button class="lock-hold" id="parent-lock" title="${t('holdLock')}"><i></i>${icon('lock')}<span>${t('parentCorner')}</span></button>` : ''}</div>`;
  bindParentGate(() => route());
}

// ---------- pages ----------
function welcome() {
  const known = players();
  main.innerHTML = `<section class="welcome card"><div class="welcome-art" style="background-image:url(assets/ui/archipelago.webp)"><span class="pill">${icon('compass')}${t('sevenIslands')}</span></div>
    <div class="welcome-copy"><h1>${t('whatName')}</h1><p class="muted">${t('nameHelp')}</p>
    <form id="player-form"><label for="player-name">${t('playerName')}</label><input id="player-name" maxlength="24" dir="auto" autocomplete="off" placeholder="${t('nickname')}">
    <button class="btn big">${icon('pencil')}${t('start')}</button><p class="form-note" id="name-error" role="status"></p></form>
    ${known.length ? `<div><b>${t('choosePlayer')}</b><div class="known">${known.map(p => `<button class="sec-btn" data-player="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div></div>` : ''}</div></section>`;
  $('#player-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = cleanName($('#player-name').value);
    if (!name) { $('#name-error').textContent = t('needName'); return; }
    addPlayer(name, getLang()); sfx('unlock'); go('quiz');
  });
}
const subjectCard = s => `<button class="card subject-card" data-go="quiz/${s.id}"><span class="glyph" style="--bg:${s.bg};--fg:${s.fg}">${s.glyph}</span><b>${t(s.id)}</b><small>${t(s.id + 'Sub')}</small>${stars(Math.max(0, ...Object.values(state.quiz[s.id] || {})))}</button>`;
function home() {
  const p = state.parent, last = SUBJECTS.find(s => s.id === state.lastSubject) || SUBJECTS[0];
  const modes = [
    p.adventure && `<button class="card mode-card" data-go="adventure"><img src="assets/ui/archipelago.webp" alt=""><div><b>${t('advOf', esc(state.name))}</b><small>${t('advCardSub')}</small></div></button>`,
    p.story && `<button class="card mode-card" data-go="story"><img src="assets/book/${state.reader.style}/p003.webp" alt=""><div><b>${t('storyCard')}</b><small>${t('storyCardSub')}</small></div></button>`,
    p.kart && `<button class="card mode-card" data-go="kart"><img src="assets/ui/stop-6.webp" alt=""><div><b>${t('kartCard')}</b><small>${t('kartCardSub')}</small></div></button>`,
  ].filter(Boolean);
  main.innerHTML = `<section class="hero"><div class="hero-copy"><div class="kicker">${icon('compass')}${t('quizCove')}</div><h1>${t('advOf', esc(state.name))}</h1><p>${t('pickSubject')}</p>
    <button class="btn big" data-go="quiz/${last.id}">${icon('pencil')}${t('play')} · ${t(last.id)}</button></div><img src="assets/ui/archipelago.webp" alt=""></section>
    <div class="section-head"><h2>${t('chooseSubject')}</h2><span class="pill">${icon('star')} ${totalStars()}</span></div>
    <section class="subjects">${SUBJECTS.map(subjectCard).join('')}</section>
    <div class="section-head"><h2>${t('moreToPlay')}</h2></div>
    ${modes.length ? `<section class="modes">${modes.join('')}</section>` : `<p class="locked-note">${icon('lock')}<span>${t('storyLocked')}</span></p>`}`;
  music('main');
}
function subjectPage(id) {
  const s = SUBJECTS.find(x => x.id === id); if (!s) return go('quiz');
  state.lastSubject = id; save();
  const best = state.quiz[id] || {};
  main.innerHTML = `<div class="back-row"><button class="sec-btn" data-go="quiz">${icon('back')}${t('back')}</button><span class="glyph" style="--bg:${s.bg};--fg:${s.fg}">${s.glyph}</span><h1>${t(id)}</h1></div>
    <div class="chips" style="margin-bottom:16px">${SUBJECTS.map(x => `<button class="chip" data-go="quiz/${x.id}" aria-current="${x.id === id}">${x.glyph} ${t(x.id)}</button>`).join('')}</div>
    <section class="levels">${[1, 2, 3].map(lv => `<button class="card level-card" data-go="quiz/${id}/${lv}"><span class="pill">${t('level', lv)}</span><b>${t('lv' + lv)}</b><small class="muted">${t('questions', QUESTIONS)}</small>${stars(best[lv] || 0)}</button>`).join('')}</section>`;
  music('main');
}
async function playPage(id, lv, stale) {
  const s = SUBJECTS.find(x => x.id === id); lv = Math.min(3, Math.max(1, +lv || 1));
  if (!s) return go('quiz');
  await loadWords();
  if (stale()) return;
  document.body.classList.add('immersive'); music('quiz');
  const stop = runRound(main, {
    questions: makeRound([id], lv, QUESTIONS), title: `${t(id)} · ${t('lv' + lv)}`,
    onQuit: () => go('quiz/' + id),
    onDone: r => {
      state.quiz[id] = { ...state.quiz[id], [lv]: Math.max(state.quiz[id]?.[lv] || 0, r.stars) };
      state.rounds++; save();
      sfx(r.stars === 3 ? 'win' : 'star'); if (r.stars >= 2) confetti();
      main.innerHTML = `<section class="card result"><div class="kicker">${t(id)} · ${t('lv' + lv)}</div>${stars(r.stars)}<h1>${t('roundDone')}</h1><p>${t('firstTry', r.first, r.total)}</p>
        <div class="row"><button class="btn" data-go="quiz/${id}/${lv}">${t('again')}</button>${lv < 3 ? `<button class="sec-btn" data-go="quiz/${id}/${lv + 1}">${t('lv' + (lv + 1))} ${icon('fwd')}</button>` : ''}<button class="sec-btn" data-go="quiz">${t('toQuizzes')}</button></div></section>`;
    },
  });
  cleanup = stop;
}

// ---------- router ----------
const GATED = { adventure: 'adventure', island: 'adventure', episode: 'adventure', cards: 'adventure', story: 'story', read: 'story', kart: 'kart' };
async function route() {
  const me = ++nav, stale = () => me !== nav;
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  stopVoice(); closeDialog();
  document.body.classList.remove('immersive');
  const [view = '', a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (!state) { shell(''); welcome(); music('main'); return; }
  if (view === 'cards' ? !(state.parent.adventure || state.parent.kart) : GATED[view] && !state.parent[GATED[view]]) return go('quiz');
  const section = { '': 'quiz', island: 'adventure', episode: 'adventure', read: 'story' }[view] ?? view;
  shell(section);
  const ctx = { main, go, stale, setCleanup: fn => { if (!stale()) cleanup = fn; else { try { fn(); } catch { /* ignore */ } } } };
  if (view === '' || (view === 'quiz' && !a)) home();
  else if (view === 'quiz' && !b) subjectPage(a);
  else if (view === 'quiz') await playPage(a, b, stale);
  else if (view === 'adventure') adventureMap(ctx);
  else if (view === 'island') islandPage(ctx, a);
  else if (view === 'episode') await episodePage(ctx, a);
  else if (view === 'cards') albumPage(ctx);
  else if (view === 'story') await shelfPage(ctx);
  else if (view === 'read') await readerPage(ctx, a);
  else if (view === 'kart') kartPage(ctx);
  else return go('quiz');
  if (stale()) return;
  main.focus({ preventScroll: true }); window.scrollTo(0, 0);
}

// ---------- dialogs ----------
function soundDialog() {
  const row = k => `<div class="toggle-row"><span>${t(k)}</span><button class="switch" role="switch" data-sound="${k}" aria-checked="${state.sound[k]}" aria-label="${t(k)}"></button></div>`;
  openDialog(icon('sound'), t('audio'), row('music') + row('sfx') + row('voice') + `<button class="btn" data-act="dialog-close">${t('done')}</button>`);
}
function profileDialog() {
  openDialog(esc((Array.from(state.name)[0] || '✦').toLocaleUpperCase()), esc(state.name),
    `<div class="toggle-row"><span>${t('rounds')}</span><b>${state.rounds}</b></div><div class="toggle-row"><span>${t('starsTotal')}</span><b>${totalStars()}</b></div>
     ${state.parent.adventure || state.parent.kart ? `<div class="toggle-row"><span>${t('myCards')}</span><b>${state.cards.length}</b></div>` : ''}
     <div class="row"><button class="sec-btn" data-act="switch-player">${t('switchPlayer')}</button><button class="btn" data-act="dialog-close">${t('done')}</button></div>`);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-go],[data-act],[data-player],[data-sound]');
  if (!el) return;
  if (el.dataset.go !== undefined) { sfx('tap'); go(el.dataset.go); return; }
  if (el.dataset.player) { selectPlayer(el.dataset.player); setLang(state.lang); sfx('unlock'); go('quiz'); return; }
  if (el.dataset.sound) {
    const k = el.dataset.sound; state.sound[k] = !state.sound[k]; save();
    el.setAttribute('aria-checked', state.sound[k]);
    if (k === 'music') refreshMusic(); if (k === 'voice' && !state.sound.voice) stopVoice();
    sfx('tap'); return;
  }
  const act = el.dataset.act;
  if (act === 'lang') {
    const i = LANGS.findIndex(x => x[0] === getLang()), next = LANGS[(i + 1) % LANGS.length][0];
    setLang(next); if (state) { state.lang = next; save(); }
    sfx('tap'); route();
  } else if (act === 'sound') { if (state) soundDialog(); }
  else if (act === 'profile') profileDialog();
  else if (act === 'dialog-close') { closeDialog(); shell(currentSection()); }
  else if (act === 'switch-player') { closeDialog(); signOut(); go(''); route(); }
});
const currentSection = () => { const v = location.hash.replace(/^#\/?/, '').split('/')[0]; return { '': 'quiz', island: 'adventure', episode: 'adventure', read: 'story' }[v] ?? v; };
$('#dialog').addEventListener('close', () => { $('#dialog').innerHTML = ''; });
window.addEventListener('hashchange', route);

// ---------- boot ----------
loadActive();
setLang(state?.lang || (navigator.language || 'en').slice(0, 2).toLowerCase());
initAudio().then(route);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
export { toast };
