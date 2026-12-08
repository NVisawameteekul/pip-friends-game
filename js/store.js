// Player profiles and progress. Everything stays in this browser (localStorage).
const KEY = 'zenji.journey.v1';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
let ledger = read();
if (!ledger || !Array.isArray(ledger.players)) ledger = { players: [], active: '', gate: null };

export const cleanName = s => String(s || '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ').slice(0, 24);

function blank(id, name, lang) {
  return {
    id, name, lang,
    sound: { music: true, sfx: true, voice: true },
    quiz: {},            // { math: { 1: stars, 2: stars } }
    rounds: 0,
    adv: {},             // { chapterNumber: stars }
    cards: [],
    reader: { ch: 1, page: 0, lang, style: 'd', pinyin: true, auto: true },
    parent: { adventure: false, story: false, kart: false },
    kart: { driver: 'pip', best: {} },
  };
}
function normalise(p) {
  const b = blank(p.id, p.name, p.lang || 'en');
  return { ...b, ...p, sound: { ...b.sound, ...p.sound }, reader: { ...b.reader, ...p.reader }, parent: { ...b.parent, ...p.parent }, kart: { ...b.kart, ...p.kart } };
}

export let state = null;
export const players = () => ledger.players.map(p => ({ id: p.id, name: p.name }));
export function save() {
  if (state) {
    const i = ledger.players.findIndex(p => p.id === state.id);
    if (i < 0) ledger.players.push(state); else ledger.players[i] = state;
    ledger.active = state.id;
  }
  try { localStorage.setItem(KEY, JSON.stringify(ledger)); } catch { /* private mode: play without saving */ }
}
export function loadActive() {
  const p = ledger.players.find(x => x.id === ledger.active);
  state = p ? normalise(p) : null;
  return state;
}
export function selectPlayer(id) {
  const p = ledger.players.find(x => x.id === id);
  if (!p) return null;
  state = normalise(p); save();
  return state;
}
export function addPlayer(name, lang) {
  const match = ledger.players.find(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (match) return selectPlayer(match.id);
  const id = globalThis.crypto?.randomUUID?.() || 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  state = blank(id, name, lang); save();
  return state;
}
export function signOut() { state = null; ledger.active = ''; save(); }

export const totalStars = () => state ? Object.values(state.quiz).reduce((n, lv) => n + Object.values(lv).reduce((a, b) => a + b, 0), 0) + Object.values(state.adv).reduce((a, b) => a + b, 0) : 0;

// Parent gate: a sum to prove a grown-up is here, then a 4-digit PIN stored as a salted hash.
export const hasPin = () => !!ledger.gate;
async function digest(pin, salt) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}
let sessionPin = '';
export async function setPin(pin) {
  if (globalThis.crypto?.subtle) {
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
    ledger.gate = { salt, hash: await digest(pin, salt) };
  } else { sessionPin = pin; ledger.gate = { temporary: true }; }
  save();
}
export async function checkPin(pin) {
  if (!ledger.gate) return false;
  if (ledger.gate.temporary) return pin === sessionPin;
  return (await digest(pin, ledger.gate.salt)) === ledger.gate.hash;
}
if (ledger.gate?.temporary) ledger.gate = null;
