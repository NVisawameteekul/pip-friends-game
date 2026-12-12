// Quiz + story adventure: the island map, chapter lists, the story-and-quiz episode, and the card album.
import { t, L, getLang } from './i18n.js';
import { state, save } from './store.js';
import { esc, icon, stars, toast, confetti } from './ui.js';
import { sfx, music } from './audio.js';
import { loadWords, makeRound } from './quiz-gen.js';
import { runRound, starsFor } from './quiz-play.js';
import { loadIndex, loadChapter, chapterTitle, mountPages } from './story.js';

const QUIZ_LEN = 4;   // questions after each story part
const PARTS = 3;      // story parts per chapter

export const ISLANDS = [
  { n: 1, name: { en: 'Coconut Island', th: 'เกาะมะพร้าว', zh: '椰子岛' }, pos: [16, 79], ch: [1, 2], music: 'coconut', subjects: ['math', 'english'], level: 1 },
  { n: 2, name: { en: 'Lava Land', th: 'ดินแดนลาวา', zh: '熔岩岛' }, pos: [10, 48], ch: [3], music: 'lava', subjects: ['math', 'thai', 'brain'], level: 1 },
  { n: 3, name: { en: 'The Forest of Choices', th: 'ป่าแห่งทางเลือก', zh: '选择森林' }, pos: [25, 17], ch: [4], music: 'forest', subjects: ['brain', 'english', 'chinese'], level: 1 },
  { n: 4, name: { en: 'Helping Hands Jungle', th: 'ป่าแห่งน้ำใจ', zh: '互助丛林' }, pos: [75, 17], ch: [5], music: 'jungle', subjects: ['math', 'chinese', 'thai'], level: 2 },
  { n: 5, name: { en: 'The Misty River', th: 'แม่น้ำสายหมอก', zh: '雾河' }, pos: [89, 47], ch: [6], music: 'misty', subjects: ['brain', 'english', 'math'], level: 2 },
  { n: 6, name: { en: 'Giant Island', th: 'เกาะยักษ์', zh: '巨人岛' }, pos: [80, 82], ch: [7, 8], music: 'giant', subjects: ['math', 'chinese', 'thai', 'brain'], level: 2 },
  { n: 7, name: { en: 'The Island of Wisdom', th: 'เกาะแห่งปัญญา', zh: '智慧岛' }, pos: [50, 50], ch: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22], music: 'wisdom', subjects: ['math', 'english', 'chinese', 'thai', 'brain'], level: 2 },
];
ISLANDS.forEach((x, i) => { x.img = `assets/ui/stop-${i}.webp`; });
const LAST = 22;
const GEMS = [
  { ch: 2, c: '#ff6b81', name: { en: 'Red Sea Gem', th: 'อัญมณีทะเลสีแดง', zh: '红色海洋宝石' } },
  { ch: 3, c: '#ff9a3d', name: { en: 'Orange Sea Gem', th: 'อัญมณีทะเลสีส้ม', zh: '橙色海洋宝石' } },
  { ch: 4, c: '#ffd23f', name: { en: 'Yellow Sea Gem', th: 'อัญมณีทะเลสีเหลือง', zh: '黄色海洋宝石' } },
  { ch: 5, c: '#3ddc84', name: { en: 'Green Sea Gem', th: 'อัญมณีทะเลสีเขียว', zh: '绿色海洋宝石' } },
  { ch: 6, c: '#4cc9f0', name: { en: 'Light Blue Sea Gem', th: 'อัญมณีทะเลสีฟ้า', zh: '浅蓝色海洋宝石' } },
  { ch: 7, c: '#5b7cfa', name: { en: 'Blue Sea Gem', th: 'อัญมณีทะเลสีน้ำเงิน', zh: '蓝色海洋宝石' } },
  { ch: 8, c: '#a66cff', name: { en: 'Purple Sea Gem', th: 'อัญมณีทะเลสีม่วง', zh: '紫色海洋宝石' } },
];
// one card for finishing each chapter, one more for three stars, and a pool the kart podium draws from
const MAIN = ['pip', 'otto', 'lava-mountain', 'giant-spider', 'elder-turtle', 'nori', 'moku', 'grumble', 'pajinko', 'flara', 'dusk', 'philosopher', 'port-baker', 'suriya', 'coach-parrot', 'nimble-runner', 'rope-puller', 'beanbag-thrower', 'planning-athlete', 'chandra', 'sportday-judges', 'lumina-king'];
const BONUS = ['coral', 'beach-crab', 'reef-crab', 'deer', 'buffalo', 'nori-grandma', 'giant-kids', 'glim-mum', 'dusk-shadow', 'kite-girl', 'moon-queen', 'sun-moon-parents', 'port-spectators', 'demon-athletes', 'kangaroo', 'rabbit', 'camels', 'cricket-train', 'dinosaurs', 'lumina-queen', 't-rex', 'great-whale'];
const POOL = ['pip-dad', 'pip-parents', 'coral-dad', 'coral-parents', 'glim-dad', 'glim-granny', 'penguin-elder', 'kaia', 'mimi', 'sela', 'tom', 'tuk', 'ansel', 'bram', 'angler', 'angler-family', 'blue-whale', 'narwhal', 'orca', 'rainbow-jellyfish', 'village-farmer', 'village-girl', 'village-grandpa'];
const ALL_CARDS = [...MAIN, ...BONUS, ...POOL];
const cardImg = id => `assets/cards/${id}.webp`;

/** Give one card the player does not own yet from the bonus pool (used by the kart podium). */
export function drawPoolCard() {
  const left = POOL.filter(id => !state.cards.includes(id));
  if (!left.length) return null;
  const id = left[Math.floor(Math.random() * left.length)];
  state.cards.push(id); save();
  return cardImg(id);
}

const done = ch => !!state.adv[ch];
const open = ch => ch === 1 || done(ch - 1);
const islandOf = ch => ISLANDS.find(x => x.ch.includes(ch));
const islandDone = x => x.ch.every(done);
const gemsRow = () => `<div class="gems" aria-label="${t('gems')}">${GEMS.map(g => `<span class="gem ${done(g.ch) ? 'on' : ''}" style="--c:${g.c}" title="${esc(L(g.name))}"></span>`).join('')}</div>`;

export function adventureMap({ main }) {
  const next = ISLANDS.find(x => !islandDone(x)) || ISLANDS[ISLANDS.length - 1];
  const cls = x => (islandDone(x) ? 'done' : open(x.ch[0]) ? (x === next ? 'next' : '') : 'locked');
  const nextCh = next.ch.find(c => !done(c)) || next.ch[0];
  main.innerHTML = `<div class="back-row"><div class="grow"><div class="kicker">${icon('map')}${t('navAdv')}</div><h1>${t('advOf', esc(state.name))}</h1></div>${gemsRow()}</div>
    <p class="muted" style="margin:6px 0 14px">${t('advIntro')}</p>
    <div class="map-wrap"><img src="assets/ui/archipelago.webp" alt="">
      ${ISLANDS.map(x => `<button class="pin ${cls(x)}" style="left:${x.pos[0]}%;top:${x.pos[1]}%" data-go="island/${x.n}" aria-label="${t('island', x.n)}: ${esc(L(x.name))}">${islandDone(x) ? icon('check') : x.n}</button>`).join('')}
    </div>
    <div class="row" style="margin:16px 0"><button class="btn big" data-go="episode/${nextCh}">${icon('play')}${t('chapter', nextCh)} · ${t('continue')}</button>${state.cards.length ? `<button class="sec-btn" data-go="cards">${icon('cards')}${t('myCards')}</button>` : ''}</div>
    <section class="island-list">${ISLANDS.map(x => `<button class="card island-card" data-go="island/${x.n}" ${open(x.ch[0]) ? '' : 'style="opacity:.6"'}><img src="${x.img}" alt="" loading="lazy"><span><small class="muted">${t('island', x.n)} · ${t('episodesIn', x.ch.length)}</small><br><b>${esc(L(x.name))}</b><br>${open(x.ch[0]) ? stars(Math.min(...x.ch.map(c => state.adv[c] || 0))) : icon('lock')}</span></button>`).join('')}</section>`;
  music('main');
}

export async function islandPage({ main, go, stale }, n) {
  const x = ISLANDS.find(i => i.n === +n);
  if (!x) return go('adventure');
  if (!open(x.ch[0])) { toast(t('lockedIsland')); return go('adventure'); }
  const ix = await loadIndex();
  if (stale()) return;
  main.innerHTML = `<div class="back-row"><button class="sec-btn" data-go="adventure">${icon('back')}${t('toMap')}</button><div class="grow"><div class="kicker">${t('island', x.n)}</div><h1>${esc(L(x.name))}</h1></div>${gemsRow()}</div>
    <p class="muted" style="margin:6px 0 14px">${t('bonusHint')}</p>
    <section class="episodes">${x.ch.map(c => {
      const m = ix.chapters.find(k => k.id === c), ok = open(c);
      return `<button class="card episode" data-go="episode/${c}" ${ok ? '' : 'style="opacity:.55"'}><img src="assets/book/${state.reader.style}/${m.cover}.webp" alt="" loading="lazy"><span><small class="muted">${t('chapter', c)}</small><br><b>${esc(chapterTitle(m))}</b></span>${ok ? (done(c) ? stars(state.adv[c]) : `<span class="pill">${icon('play')}${t('startChapter')}</span>`) : icon('lock')}</button>`;
    }).join('')}</section>`;
  music(x.music);
  if (x.n === 2) setTimeout(() => { if (!stale()) sfx('volcano'); }, 600);   // Lava Land greets you with a rumble
}

export async function episodePage({ main, go, setCleanup, stale }, n) {
  const ch = +n, isl = islandOf(ch);
  if (!isl) return go('adventure');
  if (!open(ch)) { toast(t('lockedEp')); return go('island/' + isl.n); }
  const [ix, chapter] = await Promise.all([loadIndex(), loadChapter(ch), loadWords()]);
  if (stale()) return;
  const meta = ix.chapters.find(c => c.id === ch), P = chapter.pages.length;
  const cut = i => Math.round((P * i) / PARTS);
  let step = 0, first = 0, total = 0, stop = null, gone = false;
  document.body.classList.add('immersive');
  music(isl.music);
  setCleanup(() => { gone = true; stop?.(); });

  function run() {
    stop?.(); stop = null;
    if (gone) return;
    window.scrollTo(0, 0);
    const part = step >> 1;
    if (part >= PARTS) return finish();
    if (step % 2 === 0) {
      stop = mountPages(main, {
        chapter, from: cut(part), to: cut(part + 1), lang: getLang(), autoplay: true,
        top: `<button class="sec-btn" data-go="island/${isl.n}">${icon('back')}<span>${t('quit')}</span></button><div class="grow"><div class="sub">${t('storyTime')} · ${t('chapter', ch)} · ${t('partOf', part + 1, PARTS)}</div><h1>${esc(chapterTitle(meta))}</h1></div><button class="sec-btn" id="skip-story">${t('skipStory')} ${icon('fwd')}</button>`,
        finishLabel: t('quizTime'),
        onFinish: () => { sfx('magic'); step++; run(); },
      });
      // the reader redraws its top bar on each page, so the skip button is handled by delegation
      const skip = e => { if (e.target.closest('#skip-story')) { step++; run(); } };
      main.addEventListener('click', skip);
      const inner = stop; stop = () => { main.removeEventListener('click', skip); inner(); };
    } else {
      stop = runRound(main, {
        questions: makeRound(isl.subjects, isl.level, QUIZ_LEN),
        title: `${t('quizTime')} ${t('partOf', part + 1, PARTS)}`,
        onQuit: () => go('island/' + isl.n),
        onDone: r => { first += r.first; total += r.total; step++; run(); },
      });
    }
  }

  function finish() {
    const got = starsFor(first, total), before = state.adv[ch] || 0, won = [];
    const give = id => { if (id && !state.cards.includes(id)) { state.cards.push(id); won.push(id); } };
    state.adv[ch] = Math.max(before, got);
    give(MAIN[ch - 1]); if (got === 3) give(BONUS[ch - 1]);
    save();
    const gem = !before && GEMS.find(g => g.ch === ch), nextCh = ch < LAST ? ch + 1 : 0;
    sfx(gem ? 'gem' : got === 3 ? 'win' : 'star'); confetti();
    main.innerHTML = `<section class="card result"><div class="kicker">${t('chapter', ch)} · ${esc(chapterTitle(meta))}</div>${stars(got)}<h1>${t(ch === LAST ? 'treasure' : 'episodeDone')}</h1>
      <p>${t('firstTry', first, total)}</p>
      ${gem ? `<p class="pill"><span class="gem on" style="--c:${gem.c}"></span>&nbsp; ${t('gemWon', esc(L(gem.name)))}</p>` : ''}
      ${won.length ? `<p><b>${t('newCard')}</b></p><div class="row">${won.map(id => `<img class="reward" src="${cardImg(id)}" alt="">`).join('')}</div>` : got < 3 ? `<p class="muted">${t('bonusHint')}</p>` : ''}
      <div class="row">${nextCh ? `<button class="btn" data-go="episode/${nextCh}">${t('nextChapter')} ${icon('fwd')}</button>` : ''}<button class="sec-btn" data-go="episode/${ch}">${t('again')}</button><button class="sec-btn" data-go="adventure">${icon('map')}${t('toMap')}</button></div></section>`;
  }
  run();
}

export function albumPage({ main }) {
  const have = new Set(state.cards);
  main.innerHTML = `<div class="back-row"><button class="sec-btn" data-go="${state.parent.adventure ? 'adventure' : 'quiz'}">${icon('back')}${t('back')}</button><div class="grow"><div class="kicker">${icon('cards')}${t('navCards')}</div><h1>${t('myCards')}</h1></div><span class="pill">${t('cardsCount', have.size, ALL_CARDS.length)}</span></div>
    <section class="album" style="margin-top:14px">${ALL_CARDS.map(id => (have.has(id) ? `<img src="${cardImg(id)}" alt="" loading="lazy">` : '<div class="missing">?</div>')).join('')}</section>`;
  music('main');
}
