// Parent corner: hold the lock for two seconds, prove you are a grown-up, then switch story modes on or off.
import { t } from './i18n.js';
import { state, save, hasPin, setPin, checkPin } from './store.js';
import { $, esc, icon, openDialog, closeDialog, rnd } from './ui.js';
import { sfx } from './audio.js';

let onChange = () => {};
export function bindParentGate(refresh) {
  onChange = refresh;
  const b = $('#parent-lock'); if (!b) return;
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); b.classList.add('holding');
    timer = setTimeout(() => { cancel(); openGate(); }, 2000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, cancel));
  b.addEventListener('contextmenu', e => e.preventDefault());
  // keyboard and assistive tech: activation goes straight to the gate, which still asks for the sum or PIN
  b.addEventListener('click', e => { if (e.detail === 0) openGate(); });
}

const note = () => '<p class="form-note" id="gate-note" role="status"></p>';
function openGate() {
  sfx('tap');
  if (hasPin()) return pinStep(false);
  const a = 11 + rnd(8), b = 4 + rnd(6);
  openDialog(icon('lock'), t('parentCorner'), `<p>${t('solveFirst')}</p><form id="gate-sum"><label for="gate-answer">${a} × ${b} = ?</label><input id="gate-answer" inputmode="numeric" pattern="[0-9]*" autocomplete="off" required><button class="btn">${t('continue')}</button>${note()}</form>`);
  $('#gate-sum').addEventListener('submit', e => {
    e.preventDefault();
    if (Number($('#gate-answer').value) !== a * b) { $('#gate-note').textContent = t('checkAnswer'); return; }
    pinStep(true);
  });
  $('#gate-answer').focus();
}
function pinStep(setup) {
  openDialog(icon('lock'), setup ? t('setPin') : t('enterPin'), `<form id="gate-pin"><label for="pin-1">${t('pin4')}</label><input id="pin-1" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required>
    ${setup ? `<label for="pin-2">${t('pinAgain')}</label><input id="pin-2" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required>` : ''}
    <button class="btn">${icon('lock')}${t('unlock')}</button>${note()}</form>`);
  $('#gate-pin').addEventListener('submit', async e => {
    e.preventDefault();
    const pin = $('#pin-1').value;
    if (!/^\d{4}$/.test(pin)) return;
    if (setup) {
      if (pin !== $('#pin-2').value) { $('#gate-note').textContent = t('pinDiffer'); return; }
      await setPin(pin);
    } else if (!(await checkPin(pin))) { $('#gate-note').textContent = t('pinWrong'); $('#pin-1').value = ''; return; }
    sfx('unlock'); settings();
  });
  $('#pin-1').focus();
}
function settings() {
  const row = (k, title, sub) => `<div class="toggle-row"><span>${t(title)}<small>${t(sub)}</small></span><button class="switch" role="switch" data-parent="${k}" aria-checked="${state.parent[k]}" aria-label="${t(title)}"></button></div>`;
  const d = openDialog(icon('lock'), t('parentCorner'), `<p><b>${t('settings', esc(state.name))}</b></p>
    ${row('adventure', 'setAdv', 'setAdvSub')}${row('story', 'setStory', 'setStorySub')}${row('kart', 'setKart', 'setKartSub')}
    <p class="muted" style="font-size:14px">${t('setNote')}</p><button class="btn" id="parent-done">${t('done')}</button>`);
  d.querySelectorAll('[data-parent]').forEach(sw => sw.addEventListener('click', () => {
    const k = sw.dataset.parent; state.parent[k] = !state.parent[k]; save();
    sw.setAttribute('aria-checked', state.parent[k]); sfx(state.parent[k] ? 'unlock' : 'tap');
  }));
  $('#parent-done').addEventListener('click', () => closeDialog());
  d.addEventListener('close', () => onChange(), { once: true });
}
