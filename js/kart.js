// Seven Islands Grand Prix: a small top-down kart race. Steer, collect stars, dodge hazards, beat three rivals.
import { t, L } from './i18n.js';
import { state, save } from './store.js';
import { $, esc, icon, confetti } from './ui.js';
import { sfx, music } from './audio.js';
import { ISLANDS, drawPoolCard } from './adventure.js';

const DRIVERS = [
  { id: 'pip', name: { en: 'Pip', th: 'พิป', zh: '皮普' }, speed: 3, handling: 4, color: '#2f9bd6' },
  { id: 'coral', name: { en: 'Coral', th: 'คอรัล', zh: '珊珊' }, speed: 3, handling: 5, color: '#f2709c' },
  { id: 'otto', name: { en: 'Otto', th: 'ออตโต้', zh: '奥托' }, speed: 4, handling: 3, color: '#b5722f' },
  { id: 'nori', name: { en: 'Nori', th: 'โนริ', zh: '诺莉' }, speed: 4, handling: 4, color: '#5466d8' },
  { id: 'moku', name: { en: 'Moku', th: 'โมกุ', zh: '莫库' }, speed: 5, handling: 2, color: '#6aa84f' },
];
const THEMES = [
  { ground: '#f0d98f', road: '#8a7f78', deco: ['🌴', '🐚', '🌴'], hazard: ['🥥', '🦀'] },
  { ground: '#5a2b22', road: '#3f3a40', deco: ['🌋', '🔥', '♨️'], hazard: ['🌑', '🔥'] },
  { ground: '#4e8a4a', road: '#7b6f63', deco: ['🌲', '🍄', '🌳'], hazard: ['🪵', '🍄'] },
  { ground: '#2e7d55', road: '#7a715f', deco: ['🌿', '🌺', '🦜'], hazard: ['🪵', '🐢'] },
  { ground: '#9db8c3', road: '#6c7a84', deco: ['⛵', '🪷', '☁️'], hazard: ['🪨', '💧'] },
  { ground: '#b7996a', road: '#6f6a66', deco: ['⛰️', '🚂', '🌾'], hazard: ['🪨', '🧱'] },
  { ground: '#7db386', road: '#77727c', deco: ['🏯', '🌸', '📚'], hazard: ['🪨', '🌀'] },
];
const W = 360, H = 480, ROAD = 214, KART_Y = H * 0.76;
const dots = n => '●'.repeat(n) + '○'.repeat(5 - n);
const faces = {};
function face(id) {
  if (!faces[id]) { const im = new Image(); im.src = `assets/kart/${id}.webp`; faces[id] = im; }
  return faces[id];
}

export function kartPage(ctx) { menu(ctx); }

function menu(ctx) {
  const { main } = ctx;
  let driver = DRIVERS.some(d => d.id === state.kart.driver) ? state.kart.driver : 'pip', track = Math.min(7, Math.max(1, state.kart.track || 1));
  const draw = () => {
    main.innerHTML = `<div class="back-row"><div class="grow"><div class="kicker">${icon('flag')}${t('navKart')}</div><h1>${t('kartCard')}</h1></div></div>
      <div class="section-head"><h2>${t('kartPick')}</h2></div>
      <section class="drivers">${DRIVERS.map(d => `<button class="card driver" data-driver="${d.id}" aria-pressed="${d.id === driver}"><img src="assets/kart/${d.id}.webp" alt=""><b>${esc(L(d.name))}</b><small class="muted">${t('speed')} ${dots(d.speed)}<br>${t('handling')} ${dots(d.handling)}</small></button>`).join('')}</section>
      <div class="section-head"><h2>${t('kartTrack')}</h2></div>
      <section class="island-list" style="margin-top:0">${ISLANDS.map(x => `<button class="card island-card driver-track" data-track="${x.n}" aria-pressed="${x.n === track}" style="${x.n === track ? 'outline:3px solid var(--gold-deep)' : ''}"><img src="${x.img}" alt="" loading="lazy"><span><small class="muted">${t('island', x.n)}</small><br><b>${esc(L(x.name))}</b>${state.kart.best[x.n] ? `<br><small class="muted">${t('kartBest', state.kart.best[x.n])}</small>` : ''}</span></button>`).join('')}</section>
      <div class="row" style="margin-top:18px"><button class="btn big" id="kart-go">${icon('flag')}${t('kartGo')}</button></div>
      <p class="muted" style="text-align:center;margin-top:10px">${t('kartHelp')}</p>`;
  };
  const onClick = e => {
    const b = e.target.closest('[data-driver],[data-track],#kart-go'); if (!b) return;
    if (b.dataset.driver) { driver = b.dataset.driver; sfx('tap'); draw(); }
    else if (b.dataset.track) { track = +b.dataset.track; sfx('tap'); draw(); }
    else { state.kart.driver = driver; state.kart.track = track; save(); main.removeEventListener('click', onClick); race(ctx, DRIVERS.find(d => d.id === driver), track); }
  };
  main.addEventListener('click', onClick);
  ctx.setCleanup(() => main.removeEventListener('click', onClick));
  draw(); music('kart');
}

function race(ctx, driver, trackNo) {
  const { main } = ctx, theme = THEMES[trackNo - 1], isl = ISLANDS[trackNo - 1];
  document.body.classList.add('immersive');
  main.innerHTML = `<section class="kart-wrap"><div class="kart-hud"><button class="sec-btn" id="kart-quit">${icon('back')}<span>${t('quit')}</span></button><span>⭐ <b id="k-stars">0</b></span><span>${t('kartPos')} <b id="k-pos">4</b>/4</span></div>
    <canvas id="kart" width="${W}" height="${H}" aria-label="${t('kartCard')}"></canvas>
    <div class="kart-pad"><button data-steer="-1" aria-label="left">◀</button><button data-steer="1" aria-label="right">▶</button></div></section>`;
  const cv = $('#kart'), g = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr; g.scale(dpr, dpr);
  music(isl.music);

  const LENGTH = 5200 + trackNo * 500, top = 150 + driver.speed * 22, steer = 120 + driver.handling * 34;
  const centre = d => W / 2 + Math.sin(d / 520 + trackNo) * 38 + Math.sin(d / 190) * (8 + trackNo * 2.5);
  // things on the road: [distance, offset -1..1, kind, emoji, taken]
  const items = [];
  for (let d = 500; d < LENGTH - 250; d += 150 - trackNo * 7) {
    const r = Math.random(), o = Math.random() * 1.5 - 0.75;
    if (r < 0.5) items.push({ d, o, kind: 'star', e: '⭐' });
    else if (r < 0.5 + 0.26 + trackNo * 0.02) items.push({ d, o, kind: 'hazard', e: theme.hazard[Math.random() < 0.5 ? 0 : 1] });
    else if (r < 0.9) items.push({ d, o, kind: 'boost', e: '⚡' });
  }
  const deco = [];
  for (let d = 0; d < LENGTH + 500; d += 90) deco.push({ d, side: Math.random() < 0.5 ? -1 : 1, off: 24 + Math.random() * 46, e: theme.deco[Math.floor(Math.random() * theme.deco.length)] });
  const rivals = DRIVERS.filter(d => d.id !== driver.id).sort(() => Math.random() - 0.5).slice(0, 3).map((d, i) => ({ d, dist: 30 + i * 26, o: [-0.55, 0.55, 0][i], v: 0, pace: 0.8 + i * 0.045 + trackNo * 0.012, ph: Math.random() * 6, fin: 0 }));

  let dist = 0, x = W / 2, v = 0, input = 0, dragX = null, starsGot = 0, boost = 0, spin = 0, clock = -3.2, last = 0, raf = 0, over = false, count = 4, finished = 0, lastBump = 0;
  const keys = new Set();

  let nextLava = 3;
  function step(dt) {
    clock += dt;
    const c = Math.ceil(-clock);
    if (c !== count && c >= 0 && c <= 3) { count = c; sfx(c === 0 ? 'unlock' : 'tap'); if (c === 0 && trackNo === 2) sfx('volcano'); }
    if (clock < 0) return;
    if (trackNo === 2 && clock > nextLava) { sfx('lava'); nextLava = clock + 5 + Math.random() * 4; }   // Lava Land: the lava keeps bubbling
    // player
    let dir = input + (keys.has('ArrowLeft') || keys.has('a') ? -1 : 0) + (keys.has('ArrowRight') || keys.has('d') ? 1 : 0);
    if (dragX != null) dir = Math.max(-1, Math.min(1, (dragX - x) / 18));
    dir = Math.max(-1, Math.min(1, dir));
    const cx = centre(dist), off = Math.abs(x - cx) > ROAD / 2 - 12;
    const target = (off ? top * 0.45 : top) * (boost > 0 ? 1.45 : 1) * (spin > 0 ? 0.35 : 1);
    v += (target - v) * Math.min(1, dt * (v < target ? 1.4 : 3.5));
    x = Math.max(16, Math.min(W - 16, x + dir * steer * dt * (0.4 + 0.6 * Math.min(1, v / 120))));
    dist += v * dt; boost -= dt; spin -= dt;
    if (off && clock - lastBump > 0.5 && v > 60) { lastBump = clock; sfx('bump'); }
    for (const it of items) {
      if (it.taken || Math.abs(it.d - dist) > 20) continue;
      if (Math.abs(centre(it.d) + it.o * (ROAD / 2 - 18) - x) > 24) continue;
      it.taken = true;
      if (it.kind === 'star') { starsGot++; $('#k-stars').textContent = starsGot; sfx('place'); }
      else if (it.kind === 'boost') { boost = 1.6; sfx('whoosh'); }
      else { spin = 0.7; v *= 0.4; sfx(trackNo === 2 && it.e === '🔥' ? 'fire' : 'clash'); }
    }
    // rivals: steady pace with a little rubber band so the race stays close
    for (const r of rivals) {
      if (r.fin) continue;
      const gap = r.dist - dist, band = gap > 260 ? 0.86 : gap < -260 ? 1.12 : 1;
      r.v += (top * r.pace * band * (1 + 0.06 * Math.sin(clock * 0.7 + r.ph)) - r.v) * Math.min(1, dt * 1.3);
      r.dist += r.v * dt; r.o = Math.sin(clock * 0.55 + r.ph) * 0.6;
      if (r.dist >= LENGTH) r.fin = ++finished;
    }
    $('#k-pos').textContent = 1 + rivals.filter(r => r.fin || r.dist > dist).length;
    if (dist >= LENGTH) end(1 + rivals.filter(r => r.fin).length);
  }

  function kart(px, py, color, id, tilt = 0) {
    g.save(); g.translate(px, py); g.rotate(tilt);
    g.fillStyle = '#22252b'; for (const [wx, wy] of [[-15, -12], [11, -12], [-15, 8], [11, 8]]) g.fillRect(wx, wy, 5, 10);
    g.fillStyle = color; g.beginPath(); g.roundRect(-11, -18, 22, 36, 8); g.fill();
    g.fillStyle = '#fff8'; g.fillRect(-7, -15, 14, 4);
    g.beginPath(); g.arc(0, 2, 9.5, 0, 7); g.fillStyle = '#fff4d6'; g.fill();
    const im = face(id);
    if (im.complete && im.naturalWidth) { g.save(); g.clip(); g.drawImage(im, -9.5, -7.5, 19, 19); g.restore(); }
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
  }
  function render() {
    g.fillStyle = theme.ground; g.fillRect(0, 0, W, H);
    for (let y = -8; y < H; y += 8) {
      const d = dist + (KART_Y - y), cx = centre(d), seg = Math.floor(d / 36) % 2;
      g.fillStyle = seg ? '#f4f1e8' : '#d6453d'; g.fillRect(cx - ROAD / 2 - 6, y, ROAD + 12, 9);
      g.fillStyle = theme.road; g.fillRect(cx - ROAD / 2, y, ROAD, 9);
      if (seg) { g.fillStyle = '#fff9'; g.fillRect(cx - 2, y, 4, 9); }
      if (Math.abs(d - LENGTH) < 8 || Math.abs(d) < 6) { for (let k = 0; k < 12; k++) { g.fillStyle = (k + Math.floor(d / 8)) % 2 ? '#111' : '#fff'; g.fillRect(cx - ROAD / 2 + (k * ROAD) / 12, y, ROAD / 12, 9); } }
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const sy = d => KART_Y - (d - dist);
    g.font = '26px serif';
    for (const q of deco) { const y = sy(q.d); if (y < -30 || y > H + 30) continue; g.fillText(q.e, centre(q.d) + q.side * (ROAD / 2 + q.off), y); }
    g.font = '24px serif';
    for (const it of items) { if (it.taken) continue; const y = sy(it.d); if (y < -30 || y > H + 30) continue; g.fillText(it.e, centre(it.d) + it.o * (ROAD / 2 - 18), y); }
    for (const r of rivals) { const y = sy(r.dist); if (y > -40 && y < H + 40) kart(centre(r.dist) + r.o * (ROAD / 2 - 26), y, r.d.color, r.d.id); }
    if (boost > 0) { g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(x - 7, KART_Y + 18); g.lineTo(x, KART_Y + 34 + Math.random() * 8); g.lineTo(x + 7, KART_Y + 18); g.fill(); }
    kart(x, KART_Y, driver.color, driver.id, spin > 0 ? spin * 9 : 0);
    // progress
    g.fillStyle = '#0005'; g.fillRect(12, 10, W - 24, 6); g.fillStyle = '#f4bb53'; g.fillRect(12, 10, (W - 24) * Math.min(1, dist / LENGTH), 6);
    if (clock < 0.8) { g.font = '700 72px Georgia, serif'; g.fillStyle = '#fff'; g.strokeStyle = '#173d36'; g.lineWidth = 6; const s = clock < 0 ? String(Math.ceil(-clock)) : t('kartGoNow'); g.strokeText(s, W / 2, H * 0.4); g.fillText(s, W / 2, H * 0.4); }
  }
  function frame(now) {
    if (over) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    step(dt); if (!over) { render(); raf = requestAnimationFrame(frame); }
  }
  function end(place) {
    over = true; cancelAnimationFrame(raf);
    const best = state.kart.best[trackNo];
    state.kart.best[trackNo] = best ? Math.min(best, place) : place; save();
    const card = place <= 3 ? drawPoolCard() : null;
    sfx(place === 1 ? 'win' : 'star'); if (place <= 3) confetti();
    main.innerHTML = `<section class="card result"><div class="kicker">${t('island', trackNo)} · ${esc(L(isl.name))}</div><div style="font-size:64px;line-height:1">${['🥇', '🥈', '🥉', '🏁'][place - 1]}</div><h1>${t('kartPlace', place)}</h1><p>⭐ ${t('kartStars')}: <b>${starsGot}</b></p>
      ${card ? `<p><b>${t('newCard')}</b></p><img class="reward" src="${card}" alt="">` : ''}
      <div class="row"><button class="btn" id="kart-again">${t('again')}</button><button class="sec-btn" data-go="kart">${t('kartMenu')}</button></div></section>`;
    $('#kart-again').addEventListener('click', () => { teardown(); race(ctx, driver, trackNo); });
  }

  const onKey = e => { if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) { e.type === 'keydown' ? keys.add(e.key) : keys.delete(e.key); e.preventDefault(); } };
  const toX = e => ((e.clientX - cv.getBoundingClientRect().left) / cv.getBoundingClientRect().width) * W;
  const down = e => { dragX = toX(e); cv.setPointerCapture?.(e.pointerId); };
  const move = e => { if (dragX != null) dragX = toX(e); };
  const up = () => { dragX = null; };
  const padDown = e => { const b = e.target.closest('[data-steer]'); if (b) { input = +b.dataset.steer; e.preventDefault(); } };
  const padUp = () => { input = 0; };
  const quit = e => { if (e.target.closest('#kart-quit')) ctx.go('kart'); };
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  main.addEventListener('pointerdown', padDown); window.addEventListener('pointerup', padUp); main.addEventListener('click', quit);
  function teardown() {
    over = true; cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('pointerup', padUp);
    main.removeEventListener('pointerdown', padDown); main.removeEventListener('click', quit);
  }
  ctx.setCleanup(teardown);
  raf = requestAnimationFrame(frame);
}
