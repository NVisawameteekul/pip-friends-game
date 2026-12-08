// Small DOM helpers shared by every view.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const sample = (a, n) => shuffle(a).slice(0, n);

const PATHS = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-3 6-6 3 3-6z"/>',
  pencil: '<path d="M14 4H4v17h14v-8M7 16h3m-3 2h6M11 11.5 19 3a1.5 1.5 0 0 1 2.5 2L13 14l-3.3.7zM17.5 5l2 2"/>',
  map: '<path d="m2.5 5 6-2 7 3 6-2v15l-6 2-7-3-6 2zM8.5 3v15m7-12v15"/>',
  book: '<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1zm0 0v14"/>',
  flag: '<path d="M5 22V3c6-4 8 3 15-1v11c-7 4-9-3-15 1"/>',
  cards: '<path d="m6 17-3-1 3-13 10 2m-6 2 10 1-1.5 13-11-1z"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8c3 2 3 6 0 8m2-11c5 4 5 10 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  fwd: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  play: '<path d="M8 5.2v13.6L19.2 12z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  star: '<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1z"/>',
  brand: '<circle cx="12" cy="12" r="9"/><path d="M12 1.5 14 10l8.5 2-8.5 2-2 8.5-2-8.5L1.5 12 10 10z" fill="currentColor" stroke="none"/>',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ''}</svg>`;
export const stars = n => `<span class="stars" role="img" aria-label="${n} / 3">${[1, 2, 3].map(i => `<svg viewBox="0 0 24 24" class="${i <= n ? 'on' : ''}">${PATHS.star}</svg>`).join('')}</span>`;
export const emo = e => `<span class="emo">${e}</span>`;

let toastTimer;
export function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

const dlg = () => $('#dialog');
export function openDialog(glyph, title, body) {
  const d = dlg();
  d.innerHTML = `<div class="dlg"><div class="dlg-head"><span class="glyph">${glyph}</span><h2 id="dialog-title">${title}</h2><button class="x" data-act="dialog-close" aria-label="Close">${icon('x')}</button></div>${body}</div>`;
  if (!d.open) d.showModal();
  return d;
}
export function closeDialog() { const d = dlg(); if (d.open) d.close(); d.innerHTML = ''; }

export function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const colours = ['#f4bb53', '#ff6b81', '#4cc9f0', '#3ddc84', '#a66cff', '#ff9a3d'];
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('i');
    s.style.cssText = `left:${rnd(100)}%;background:${pick(colours)};animation-delay:${rnd(500)}ms;transform:rotate(${rnd(90)}deg)`;
    box.appendChild(s);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 2400);
}
