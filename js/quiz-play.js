// Runs one round of questions inside a container and reports the result.
import { t, getLang } from './i18n.js';
import { $, $$, esc, icon, pick } from './ui.js';
import { sfx, say, stopVoice } from './audio.js';
import { writeHTML, mountWrite } from './write.js';

export const starsFor = (first, total) => (first / total >= 0.9 ? 3 : first / total >= 0.6 ? 2 : 1);

/**
 * @param host  element to render into
 * @param opts  { questions, title, onDone({first,total,stars}), onQuit }
 */
export function runRound(host, { questions, title, onDone, onQuit }) {
  let i = 0, first = 0, clean = true, locked = false, placed = [], misses = 0, alive = true, pad = null;
  const total = questions.length;

  async function readAloud(q, afterAnswer = false) {
    if (!alive) return;
    if (!afterAnswer) { const how = await say(q.prompt, getLang()); if (how === 'stopped' || !alive) return; }
    if (q.say && (!q.sayAfter || afterAnswer)) for (const [text, lang] of q.say) { const how = await say(text, lang, { tts: { rate: 0.8 } }); if (how === 'stopped' || !alive) return; }
  }

  function draw() {
    const q = questions[i];
    clean = true; locked = false; placed = []; misses = 0;
    pad?.stop(); pad = null;
    const body = q.kind === 'write' ? writeHTML(q) : q.kind === 'choice'
      ? `<div class="opts" style="--cols:${q.cols || 2}">${q.options.map((o, k) => `<button class="opt" data-opt="${k}">${o.html}</button>`).join('')}</div>`
      : `<div class="answer-row" id="answer" aria-label="answer"></div><div class="tray" id="tray">${q.tiles.map((x, k) => `<button class="tile" data-tile="${k}">${x.html}</button>`).join('')}</div><div class="row"><button class="sec-btn" data-quiz="clear">${t('clear')}</button></div>`;
    host.innerHTML = `<section class="play">
      <div class="play-top"><button class="sec-btn" data-quiz="quit">${icon('back')}<span>${t('quit')}</span></button><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${i}"><i style="width:${(i / total) * 100}%"></i></div><b>${i + 1} / ${total}</b></div>
      <div class="card qcard">
        ${title ? `<div class="kicker">${esc(title)}</div>` : ''}
        <div class="prompt${q.prompt.length > 70 ? ' long' : ''}"><span>${esc(q.prompt)}</span><button class="say" data-quiz="say" aria-label="${t('listen')}">${icon('sound')}</button></div>
        ${q.visual ? `<div class="visual">${q.visual}</div>` : ''}
        ${body}
        <div class="feedback" id="feedback" aria-live="polite"></div>
      </div></section>`;
    if (q.kind === 'write') pad = mountWrite(host, q, ok => {
      if (!alive || locked) return;
      if (ok) { advance(); return; }
      clean = false; misses++; sfx('wrong'); feedback(false);
      if (misses === 2 && q.mode !== 'trace') pad.reveal();   // show the answer to trace after two tries
      if (misses >= 3) { pad.reveal(); setTimeout(() => { if (alive && questions[i] === q) advance(); }, 900); }   // nobody gets stuck
    });
    readAloud(q);
  }

  function feedback(ok) {
    const f = $('#feedback', host);
    f.className = 'feedback ' + (ok ? 'good' : 'try');
    f.textContent = t(ok ? pick(['good1', 'good2', 'good3']) : pick(['try1', 'try2']));
  }
  function advance() {
    const q = questions[i];
    if (clean) first++;
    locked = true;
    sfx('right'); feedback(true);
    readAloud(q, true);
    setTimeout(() => {
      if (!alive) return;
      i++;
      if (i < total) draw();
      else { alive = false; stopVoice(); onDone({ first, total, stars: starsFor(first, total) }); }
    }, q.sayAfter && q.say ? 1700 : 1000);
  }

  function renderOrder() {
    const q = questions[i], row = $('#answer', host);
    row.innerHTML = placed.map((k, n) => `<button class="tile" data-placed="${n}">${q.tiles[k].html}</button>`).join('') + Array(q.tiles.length - placed.length).fill('<span class="tile ghost">·</span>').join('');
    $$('[data-tile]', host).forEach(b => b.classList.toggle('used', placed.includes(+b.dataset.tile)));
  }
  function checkOrder() {
    const q = questions[i], row = $('#answer', host);
    if (placed.map(k => q.tiles[k].v).join('|') === q.answer.join('|')) { row.classList.add('right'); advance(); return; }
    clean = false; misses++; sfx('wrong'); feedback(false); row.classList.add('wrong'); locked = true;
    setTimeout(() => {
      if (!alive) return;
      row.classList.remove('wrong'); locked = false;
      if (misses >= 3) { // show the answer so nobody gets stuck
        const used = new Set(); placed = q.answer.map(v => { const k = q.tiles.findIndex((x, n) => x.v === v && !used.has(n)); used.add(k); return k; });
        renderOrder(); row.classList.add('right'); advance();
      } else { placed = []; renderOrder(); }
    }, 750);
  }

  function onClick(e) {
    if (!alive) return;
    const b = e.target.closest('button'); if (!b || !host.contains(b)) return;
    const q = questions[i];
    if (b.dataset.quiz === 'quit') { alive = false; stopVoice(); onQuit(); return; }
    if (b.dataset.quiz === 'say') { readAloud(q); return; }
    if (locked) return;
    if (b.dataset.opt !== undefined) {
      const o = q.options[+b.dataset.opt];
      if (o.ok) { b.classList.add('right'); advance(); }
      else { clean = false; b.classList.add('wrong'); b.disabled = true; sfx('wrong'); feedback(false); }
    } else if (b.dataset.tile !== undefined) {
      placed.push(+b.dataset.tile); sfx('place'); renderOrder();
      if (placed.length === q.tiles.length) checkOrder();
    } else if (b.dataset.placed !== undefined) {
      placed.splice(+b.dataset.placed, 1); sfx('tap'); renderOrder();
    } else if (b.dataset.quiz === 'clear') { placed = []; renderOrder(); }
  }
  host.addEventListener('click', onClick);
  draw();
  if (questions[0].kind === 'order') renderOrder();
  // order questions need their empty answer row drawn each time
  const mo = new MutationObserver(() => { if (alive && questions[i]?.kind === 'order' && $('#answer', host) && !$('#answer', host).children.length) renderOrder(); });
  mo.observe(host, { childList: true });
  return () => { alive = false; stopVoice(); pad?.stop(); host.removeEventListener('click', onClick); mo.disconnect(); };
}
