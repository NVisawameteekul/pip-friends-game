// Writing questions: the child writes with a finger (or mouse) on a big pad.
//   trace  — a faint guide shows the letter; the child goes over it
//   answer — no guide; the written digit is recognised against drawn templates
import { $ } from './ui.js';

const FONTS = { latin: '"Comic Sans MS","Chalkboard SE","Segoe Print","Trebuchet MS",sans-serif', zh: '"Kaiti SC","KaiTi","STKaiti","Noto Sans SC","PingFang SC",sans-serif', th: '"Sarabun","Noto Sans Thai","Thonburi","Tahoma",sans-serif' };
const TEMPLATE_FONTS = ['sans-serif', 'serif', 'monospace', '"Comic Sans MS",cursive', '"Trebuchet MS",sans-serif'];
const N = 32;                          // recognition grid

export function writeHTML(q) {
  return `<div class="write-wrap"><div class="write-pad${q.target.length > 1 ? ' wide' : ''}"><canvas class="write-guide"></canvas><canvas class="write-ink" aria-label="writing pad"></canvas></div>
    <div class="row write-btns"><button class="sec-btn" data-write="clear">✕</button><button class="btn" data-write="check">✓</button></div></div>`;
}

function fontFor(q) { return FONTS[q.script || 'latin']; }

function drawGlyph(g, text, w, h, font, fill) {
  g.clearRect(0, 0, w, h);
  let size = h * 0.78;
  g.font = `${size}px ${font}`;
  const m = g.measureText(text); if (m.width > w * 0.86) size *= (w * 0.86) / m.width;
  g.font = `${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill;
  g.fillText(text, w / 2, h * 0.53);
}

function mask(canvas) {
  const g = canvas.getContext('2d'), { width: w, height: h } = canvas;
  const d = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = d[i * 4 + 3] > 40 ? 1 : 0;
  return { m, w, h };
}
function dilate({ m, w, h }, r) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x])
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && dx * dx + dy * dy <= r * r) out[Y * w + X] = 1;
    }
  return { m: out, w, h };
}
function small(src, scale) {             // shrink a canvas for fast pixel work
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * scale)); c.height = Math.max(1, Math.round(src.height * scale));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c;
}
function normalize(canvas) {             // ink box -> N x N grid, aspect kept
  const { m, w, h } = mask(canvas); let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, s = (N - 6) / Math.max(bw, bh);
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.drawImage(canvas, x0, y0, bw, bh, (N - bw * s) / 2, (N - bh * s) / 2, bw * s, bh * s);
  return dilate(mask(c), 1);
}
const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.m.length; k++) { i += a.m[k] & b.m[k]; u += a.m[k] | b.m[k]; } return u ? i / u : 0; };

let templates = null;
function digitTemplates() {
  if (templates) return templates;
  templates = [];
  const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
  for (const f of TEMPLATE_FONTS) for (let d = 0; d <= 9; d++) {
    drawGlyph(g, String(d), 96, 96, f, '#000');
    g.lineWidth = 7; g.strokeStyle = '#000'; g.font = g.font; g.strokeText(String(d), 48, 96 * 0.53);
    templates.push({ d: String(d), t: normalize(c) });
  }
  return templates;
}
function recognise(ink) {
  const n = normalize(ink); if (!n) return null;
  const best = {};
  for (const { d, t } of digitTemplates()) best[d] = Math.max(best[d] || 0, iou(n, t));
  return Object.entries(best).sort((a, b) => b[1] - a[1]);
}

/** Wire a write question. onResult(ok) is called after each check. Returns a function that shows the answer as a guide. */
export function mountWrite(host, q, onResult) {
  const pad = $('.write-pad', host), guide = $('.write-guide', host), ink = $('.write-ink', host);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let showGuide = q.mode === 'trace', drawing = false, last = null, strokes = 0;
  function size() {
    const r = pad.getBoundingClientRect();
    for (const c of [guide, ink]) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    paintGuide();
  }
  function paintGuide() {
    const g = guide.getContext('2d'); g.clearRect(0, 0, guide.width, guide.height);
    // writing lines
    g.strokeStyle = '#e3d6b8'; g.lineWidth = 2 * dpr; g.setLineDash([8 * dpr, 8 * dpr]);
    for (const f of [0.22, 0.5, 0.84]) { g.beginPath(); g.moveTo(0, guide.height * f); g.lineTo(guide.width, guide.height * f); g.stroke(); }
    g.setLineDash([]);
    if (showGuide) drawGlyph(g, q.target, guide.width, guide.height, fontFor(q), 'rgba(185,141,81,.28)');
  }
  const pen = () => Math.max(10, Math.min(ink.width, ink.height) * 0.055);
  const pos = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };
  ink.addEventListener('pointerdown', e => { drawing = true; ink.setPointerCapture(e.pointerId); last = pos(e); strokes++; dot(last); e.preventDefault(); });
  ink.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e), g = ink.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = pen(); g.strokeStyle = '#173d36'; g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; e.preventDefault(); });
  const end = () => { drawing = false; };
  ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end); ink.addEventListener('pointerleave', end);
  function dot(p) { const g = ink.getContext('2d'); g.fillStyle = '#173d36'; g.beginPath(); g.arc(p[0], p[1], pen() / 2, 0, 7); g.fill(); }
  function clear() { ink.getContext('2d').clearRect(0, 0, ink.width, ink.height); strokes = 0; }

  function check() {
    if (!strokes) return;
    let ok;
    if (showGuide) {                     // trace: ink must cover the letter and stay near it
      const scale = 160 / Math.max(ink.width, ink.height);
      const tg = document.createElement('canvas'); tg.width = ink.width; tg.height = ink.height;
      drawGlyph(tg.getContext('2d'), q.target, tg.width, tg.height, fontFor(q), '#000');
      const T = mask(small(tg, scale)), I = mask(small(ink, scale));
      const r = Math.max(3, Math.round(pen() * scale * 1.3));
      const Td = dilate(T, r), Id = dilate(I, r);
      let tIn = 0, tAll = 0, iIn = 0, iAll = 0;
      for (let k = 0; k < T.m.length; k++) { if (T.m[k]) { tAll++; tIn += Id.m[k]; } if (I.m[k]) { iAll++; iIn += Td.m[k]; } }
      ok = tAll > 0 && iAll > 0 && tIn / tAll >= 0.55 && iIn / iAll >= 0.65; window.__trace = [tIn / tAll, iIn / iAll];
    } else {                             // answer: recognise the written digit
      const ranked = recognise(ink); const top = ranked && ranked[0];
      const mine = ranked && ranked.find(([d]) => d === q.target);
      ok = !!(top && mine && (top[0] === q.target || mine[1] >= top[1] - 0.03));
    }
    onResult(ok);
    if (!ok) setTimeout(clear, 700);
  }
  host.querySelectorAll('[data-write]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation(); if (b.dataset.write === 'clear') clear(); else check();
  }));
  const ro = new ResizeObserver(() => { const keep = strokes; size(); if (keep) clear(); });
  ro.observe(pad); size();
  requestAnimationFrame(() => $('.write-btns', host)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  return { reveal() { showGuide = true; paintGuide(); clear(); }, stop() { ro.disconnect(); } };
}
