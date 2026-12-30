// The site's own layer over the games: sound, bits of paper, shakes, big words, a score between two friends and
// the place behind the board. It fills the effect calls the games already make; the rules are never touched.
import { drawScene, W, H } from '../../../src/lib/gamesShelf/scenes.mjs';
import { sound } from './sound.mjs';
import { art } from './art.mjs';

const C = window.Chogan, query = new URLSearchParams(window.EKQ || location.search), audio = sound(window), calm = () => C.ui.reduceMotion();
const PARTY = ['#98D8AA', '#4A90D9', '#FFD700', '#ff6b4a', '#ffffff', '#ff8fab'];

// The games look for a dark or light screen; here they always get the site's own colours.
const media = window.matchMedia && window.matchMedia.bind(window);
if (media) window.matchMedia = (q) => (/prefers-color-scheme/.test(q) ? { matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));

/* ---- Bits of paper: one see-through sheet over the game that exists only while something is in the air ---- */
let sheet = null, g = null, bits = [], raf = 0, last = 0;
function fly(now) {
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
  g.clearRect(0, 0, sheet.width, sheet.height);
  bits = bits.filter((b) => (b.life -= dt) > 0 && b.y < sheet.height + 20);
  for (const b of bits) { b.vy += b.fall * dt; b.vx *= 1 - .9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.turn += b.spin * dt; g.globalAlpha = Math.min(1, b.life * 3); g.fillStyle = b.c; const w = b.flat ? b.s * Math.abs(Math.cos(b.turn)) + 1 : b.s; g.fillRect(Math.round(b.x - w / 2), Math.round(b.y - b.s / 2), Math.round(w), b.s); }
  if (bits.length) raf = requestAnimationFrame(fly); else { raf = 0; sheet.remove(); sheet = null; }
}
function throwBits(x, y, o = {}) {
  if (calm()) return;
  if (!sheet) { sheet = C.el('canvas', { class: 'kit-sheet', 'aria-hidden': 'true' }); sheet.width = innerWidth; sheet.height = innerHeight; document.body.appendChild(sheet); g = sheet.getContext('2d'); }
  const n = Math.min(o.count || 18, 260 - bits.length), v = (o.speed || 1) * 260, cs = o.colors || PARTY;
  for (let i = 0; i < n; i++) { const a = o.up ? -Math.PI / 2 + (Math.random() - .5) * 1.3 : Math.random() * Math.PI * 2, k = v * (.35 + Math.random() * .9); bits.push({ x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, fall: o.fall ?? 620, life: (o.life || .8) * (.6 + Math.random() * .6), s: (o.size || 6) * (Math.random() > .5 ? 1 : .66), c: cs[(Math.random() * cs.length) | 0], turn: Math.random() * 6, spin: 4 + Math.random() * 9, flat: o.flat }); }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(fly); }
}
function party() { [.12, .88].forEach((k, i) => [0, 380].forEach((ms) => setTimeout(() => throwBits(innerWidth * k, innerHeight * .92, { count: 46, up: true, speed: 2.9 * Math.min(1.2, Math.max(.8, innerHeight / 700)), life: 2.4, flat: true, size: 9, fall: 520 }), ms + i * 90))); }
function shake(node, power = 6, ms = 280) { const n = node && node.animate ? node : document.querySelector('.ch-gamemain'); if (!n || calm()) return; const f = []; for (let i = 0; i <= 8; i++) { const k = (1 - i / 8) * power; f.push({ transform: `translate(${(i % 2 ? k : -k).toFixed(1)}px,${((i % 4 < 2 ? k : -k) * .5).toFixed(1)}px)` }); } n.animate(f, { duration: ms }); }
function banner(words, colour = '#FFD700') {
  document.querySelectorAll('.kit-banner').forEach((n) => n.remove());
  const n = C.el('div', { class: 'kit-banner', 'aria-hidden': 'true', text: words, style: { color: colour } }); document.body.appendChild(n); setTimeout(() => n.remove(), 1300);
  throwBits(innerWidth / 2, innerHeight * .38, { count: 40, speed: 1.6, life: 1.1 });
}

/* ---- The calls the games already make ---- */
const FEEL = { boom: () => shake(null, 8, 380), thud: () => shake(null, 3, 180) };
C.feedback = (kind) => { audio.play(kind); if (FEEL[kind]) FEEL[kind](); };
C.audio.sfx = (kind) => C.feedback(kind);
C.audio.sfxOn = audio.isOn;
C.audio.piano = (f, voice) => audio.piano(f, voice);
C.audio.pianoPedal = audio.pedal;
C.ui.burst = (at, o) => { const r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : at; if (r) throwBits(r.width ? r.left + r.width / 2 : r.x, r.width ? r.top + r.height / 2 : r.y, o); };
C.ui.shake = (n) => shake(n, 5, 260);
/* A piece glides from where it was to where it is now. */
C.ui.fly = (to, from, o = {}) => {
  if (calm() || !to || !from || !to.animate || !from.getBoundingClientRect) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(); if (!a.width || !b.width) return;
  to.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width})`, transformOrigin: '0 0', zIndex: 9 }, { transform: 'none', transformOrigin: '0 0', zIndex: 9 }], { duration: o.ms || 200, easing: 'cubic-bezier(.2,.8,.3,1)' });
};

/* ---- The end of a round: a fanfare, and the score between the two friends for as long as the game stays open ---- */
const wins = [0, 0], begin = C.game;
C.game = (cfg) => {
  const ctx = begin(cfg), mount = ctx.mount, finish = ctx.finish;
  ctx.mount = () => { const r = mount(); place(ctx.main, cfg.id); return r; };
  ctx.finish = (o) => {
    const won = /player\s*([12])\b/i.exec(o.title || ''), after = o.wait || 0;
    if (won && query.get('players') === '2') { wins[won[1] - 1]++; o = { ...o, lines: [...(o.lines || []), { label: 'Games won', value: `Player 1: ${wins[0]} · Player 2: ${wins[1]}` }] }; }
    setTimeout(() => { audio.play(o.won === false ? 'lose' : 'win'); if (o.won !== false) party(); }, after);
    finish(o);
  };
  return ctx;
};

/* ---- The place behind the board: the shelf's own pixel scene, standing still and dimmed ---- */
function place(main, key) {
  const c = document.createElement('canvas'); c.width = W * 4; c.height = H * 4; const q = c.getContext('2d'); q.scale(4, 4); drawScene(q, key, 0, false);
  main.style.setProperty('--place', `url(${c.toDataURL()})`); main.classList.add('kit-place');
}

window.addEventListener('message', (e) => { if (e.source === parent && e.data && typeof e.data.sound === 'boolean') audio.set(e.data.sound); });
if (query.get('sound') === '0') audio.set(false);

/* ---- Fewer repaints ---- */
const seen = new Map();
/** True when this picture is the one already on the screen. It is painted again twice a second all the same. */
function same(slot, mark) {
  const now = performance.now(), was = seen.get(slot);
  if (mark && was && was.mark === mark && now - was.at < 500) return true;
  seen.set(slot, { mark, at: now }); return false;
}
/** True when nothing but a slow glow is moving and the last picture is fresh enough. */
function lull(slot, quiet) {
  const now = performance.now(), was = seen.get(slot);
  if (quiet && was && now - was.at < 62) return true;
  seen.set(slot, { at: now }); return false;
}

window.Kit = {
  ...art, banner, throwBits, shake, same, lull, play: audio.play,
  /** Brick Tumble tells what happened; this gives it sound and pieces. */
  tumble(e) {
    if (e.type === 'brick' && e.brick.node) { audio.play(e.brick.hp > 0 ? 'hit' : 'brick'); if (e.brick.hp <= 0) { const r = e.brick.node.getBoundingClientRect(); throwBits(r.left + r.width / 2, r.top + r.height / 2, { count: 9, speed: .7, life: .5, size: 7, colors: [getComputedStyle(e.brick.node).backgroundColor, '#ffffff'] }); } }
    else if (e.type === 'lost') { audio.play('thud'); shake(null, 5, 240); } else if (e.type === 'wall') { audio.play('good'); banner('NEXT WALL!'); }
    else if (e.type === 'won') { audio.play('win'); party(); }
    else audio.play({ paddle: 'tick', helper: 'pick', extra: 'good', over: 'lose' }[e.type] || 'soft');
  },
};
