// Pixel scenes, 96 × 60, one for each game. The shelf cards play them; inside a game the same
// place, without its actors, stands behind the board. Everything is drawn from small blocks: no pictures.
export const W = 96, H = 60;
const TAU = Math.PI * 2;
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const wave = (t, s = 1, p = 0) => Math.sin(t * s + p);
const step = (v, n) => ((v % n) + n) % n;

/** @param {CanvasRenderingContext2D} g */
function pen(g, star = 1) {
  /** @param {string} c @param {number} x @param {number} y @param {number} w @param {number} h */
  const p = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  /** @param {string} c @param {number} x @param {number} y @param {number} r */
  const disc = (c, x, y, r) => { g.fillStyle = c; for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r + r * 0.8 - dy * dy)); if (w >= 0) g.fillRect(Math.round(x) - w, Math.round(y) + dy, w * 2 + 1, 1); } };
  /** @param {string[]} cs @param {number} y0 @param {number} y1 */
  const bands = (cs, y0 = 0, y1 = H) => { const n = cs.length, h = (y1 - y0) / n; cs.forEach((c, i) => { p(c, 0, y0 + i * h, W, h + 1); if (i) for (let x = i % 2; x < W; x += 2) p(cs[i], x, y0 + i * h - 1); }); };
  /** @param {string} c @param {number} base @param {number} amp @param {number} k @param {number} s */
  const hills = (c, base, amp, k, s = 0) => { for (let x = 0; x < W; x++) { const y = Math.round(base - amp * (0.5 + 0.5 * Math.sin(x * k + s)) - amp * 0.4 * Math.sin(x * k * 2.3 + s * 2)); p(c, x, y, 1, H - y); } };
  /** @param {number} n @param {number} y1 @param {number} t @param {string} c */
  const stars = (n, y1, t, c = '#ffffff') => { for (let i = 0; i < n; i++) if (hash(i + Math.floor(t * 1.5 + hash(i) * 9) * 0.01) > 0.12) { g.fillStyle = hash(i * 3) > 0.7 ? '#FFD700' : c; g.fillRect(Math.round(hash(i) * W), Math.round(hash(i + 50) * y1), star, star); } };
  /** @param {number} x @param {number} y @param {string} c */
  const cloud = (x, y, c = '#ffffff') => { p(c, x + 3, y, 6, 1); p(c, x + 1, y + 1, 11, 1); p(c, x, y + 2, 14, 2); };
  return { p, disc, bands, hills, stars, cloud };
}

/** Back: the place. Play: who moves in it. @type {Record<string, { back: (d: any, t: number) => void, play: (d: any, t: number) => void }>} */
export const scenes = {
  fourrow: {
    back({ p, bands, stars }, t) { bands(['#141233', '#1d1a4a', '#2a2566', '#3b2f7d']); stars(26, 44, t); for (let x = 0; x < W; x += 8) p(x % 16 ? '#23204f' : '#2d2963', x, 52, 8, 8); },
    play({ p, disc }, t) {
      const drops = [3, 2, 3, 4, 2, 4, 3, 1, 1, 5, 0, 3], k = Math.floor(t * 1.4) % (drops.length + 4), f = t * 1.4 % 1, hgt = [0, 0, 0, 0, 0, 0, 0];
      const x0 = 17, y0 = 13; p('#0d0b22', x0 - 2, y0 - 1, 66, 46); const all = [];
      drops.forEach((c, i) => { if (i > k) return; const r = 4 - hgt[c]++; all.push([c, r, i]); });
      all.forEach(([c, r, i]) => { const ty = y0 + 4 + r * 8.6, y = i === k ? ty - (1 - f * f) * (ty - 2) : ty; disc(i % 2 ? '#FFD700' : '#ff6b4a', x0 + 4 + c * 9, y, 3); p(i % 2 ? '#fff0a3' : '#ffb3a1', x0 + 3 + c * 9, y - 2, 2, 1); });
      for (let c = 0; c < 7; c++) for (let r = 0; r < 5; r++) { const x = x0 + c * 9 - 1, y = y0 + r * 8.6 - 0.5; p('#4A90D9', x, y, 10, 1); p('#4A90D9', x, y, 1, 9); p('#7db8f0', x, y, 2, 1); p('#2f6cb0', x + 9, y, 1, 9); p('#4A90D9', x + 1, y + 1, 1, 1); p('#4A90D9', x + 8, y + 1, 1, 1); }
      p('#4A90D9', x0 - 2, y0 + 43, 66, 3); p('#2f6cb0', x0 - 4, y0 + 45, 6, 3); p('#2f6cb0', x0 + 60, y0 + 45, 6, 3);
    },
  },
  minigolf: {
    back({ p, disc, bands, hills, cloud }, t) { bands(['#5fb8ea', '#8bd0f2', '#bfe6f5'], 0, 30); disc('#FFD700', 82, 9, 4); cloud(step(t * 1.5, 120) - 18, 6); cloud(step(t + 60, 120) - 18, 14); hills('#6fb06a', 30, 7, 0.09, 1); for (let y = 28; y < H; y++) p(Math.floor(y / 5) % 2 ? '#5fae5a' : '#6fbf66', 0, y, W, 1); for (let i = 0; i < 26; i++) p(i % 5 ? '#7fd072' : '#fff0a3', hash(i) * W, 30 + hash(i + 9) * 30); },
    play({ p, disc }, t) {
      const q = step(t, 5), roll = Math.min(1, q / 2.2), e = 1 - (1 - roll) ** 2; p('#EBD9A0', 40, 48, 16, 6); p('#d6bf7c', 42, 53, 12, 1);
      const cx = 74, cy = 42; p('#24532a', cx - 4, cy - 1, 9, 3); p('#12301a', cx - 3, cy, 7, 2);
      p('#f4f1e8', cx, cy - 22, 1, 22); for (let i = 0; i < 9; i++) p(i > 6 ? '#c93a2b' : '#ff6b4a', cx + 1 + i, cy - 22 + Math.round(wave(t, 6, i * 0.7)) + (i >> 2), 1, 7 - (i >> 1));
      if (q < 2.3) { const x = 14 + e * 60, y = 52 - e * 10; p('#3f8a3f', x - 1, y + 2, 5, 1); disc('#ffffff', x, y, 1); }
      else for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = (q - 2.3) * 14; if (q < 3.6) p(['#FFD700', '#ff6b4a', '#4A90D9'][i % 3], cx + Math.cos(a) * r, cy - 6 + Math.sin(a) * r + (q - 2.3) ** 2 * 7, 2, 2); }
      const sw = q < 0.35 ? -4 + q * 24 : 4; p('#8a5a34', 9 + sw * 0.4, 34, 1, 18); p('#c9c9c9', 9 + sw * 0.6, 51, 4, 2);
    },
  },
  bowling: {
    back({ p, bands }, t) {
      bands(['#160d2b', '#23123f', '#321a55'], 0, 22); for (let i = 0; i < 12; i++) p(['#ff4fa0', '#4fe0ff', '#FFD700'][(i + Math.floor(t * 3)) % 3], i * 8 + 2, 3, 4, 2);
      p('#0c0818', 0, 20, W, 5); for (let y = 24; y < H; y++) { const k = (y - 24) / 36, w = 9 + k * 27; p('#1b1230', 0, y, W, 1); p('#0f0a1c', 48 - w - 3 - k * 6, y, w * 2 + 6 + k * 12, 1); for (let b = 0; b < 8; b++) p(b % 2 ? '#d9a764' : '#e6b876', 48 - w + b * w / 4, y, w / 4 + 1, 1); }
    },
    play({ p, disc }, t) {
      p('#ff4fa0', 9, 36, 1, 24); p('#4fe0ff', 86, 36, 1, 24);
      const q = step(t, 4.4), hit = 1.7, y = 56 - Math.min(1, q / hit) ** 0.8 * 32, k = Math.max(0, (y - 24) / 36);
      for (let i = 0; i < 6; i++) { const a = [48, 45, 51, 42, 48, 54][i], b = [27, 25, 25, 23, 23, 23][i], f = Math.max(0, q - hit - i * 0.04); if (f > 1.4) continue; const x = a + (f ? (a - 47.5) * f * 5 : 0), yy = b - 8 + (f ? -f * 22 + f * f * 34 : 0); p('#ffffff', x, yy, 2, 7); p('#ffffff', x - 0.4, yy + 3, 3, 3); p('#ff4a4a', x, yy + 2, 2, 1); }
      if (q < hit + 0.15) { const r = 2 + Math.round(k * 3); disc('#2F6FDE', 48, y - r, r); p('#a9cbff', 47 - r / 3, y - r * 1.6, 2, 1); }
      if (q > hit && q < 3.4) { const w = '#FFD700'; [[0, 'X'], [1, 'X'], [2, 'X']].forEach(([i]) => { const x = 33 + Number(i) * 11, yy = 34 + Math.round(wave(t, 8, Number(i))); for (let d = 0; d < 8; d++) { p(w, x + d, yy + d, 2, 1); p(w, x + 7 - d, yy + d, 2, 1); } }); }
    },
  },
  carrom: {
    back({ p }, t) { for (let y = 0; y < H; y += 6) for (let x = (y / 6 % 2) * -12; x < W; x += 24) { p(hash(x + y * 7) > 0.5 ? '#5a2f3c' : '#4d2834', x, y, 24, 6); p('#3a1d27', x, y + 5, 24, 1); p('#3a1d27', x + 23, y, 1, 6); } p('rgba(255,190,90,.10)', 20, 0, 56, 60); void t; },
    play({ p, disc }, t) {
      p('#3a2212', 20, 2, 56, 56); p('#8a5a34', 21, 3, 54, 54); p('#EBD5A8', 25, 7, 46, 46); [[27, 9], [68, 9], [27, 50], [68, 50]].forEach(([x, y]) => disc('#1A120C', x, y, 3)); p('#a5713d', 32, 46, 32, 1); p('#a5713d', 32, 13, 32, 1); disc('#c23a3a', 32, 46, 1); disc('#c23a3a', 64, 46, 1);
      const q = step(t, 4), h = 0.7, a = Math.max(0, q - h), s = 1 - Math.exp(-a * 1.6);
      [[48, 30, 0, 0], [44, 28, -17, -19], [52, 28, 16, -19], [44, 33, -12, 8], [52, 33, 13, 7], [48, 25, 2, -10], [48, 35, 0, 0]].forEach(([x, y, dx, dy], i) => { const xx = x + dx * s, yy = y + dy * s; if (Math.abs(dx) > 15 && s > 0.9) return; disc(i ? (i % 2 ? '#2D2926' : '#fffaf0') : '#D0263C', xx, yy, 1); });
      const y = q < h ? 46 : 46 - Math.min(1, a * 5) * 7 + Math.min(3, a) * 2; disc('#ffffff', 48, y, 2); p('#98D8AA', 47, y, 3, 1); if (q < h) for (let i = 0; i < 4; i++) p('#ff6b4a', 48, 40 - i * 2, 1, 1);
    },
  },
  tanks: {
    back({ p, disc, bands, hills, cloud }, t) { bands(['#2b2d6b', '#5b3f8c', '#a8528f', '#ec7a72', '#ffb36b'], 0, 46); disc('#ffe28a', 48, 32, 8); cloud(step(t * 2, 124) - 20, 8, '#e79ab8'); hills('#5a3b78', 40, 9, 0.11, 2); hills('#3d6b46', 49, 8, 0.13, 0.4); hills('#2c4f34', 53, 7, 0.13, 0.4); void p; },
    play({ p, disc }, t) {
      const y = (/** @type {number} */ x) => 49 - 8 * (0.5 + 0.5 * Math.sin(x * 0.13 + 0.4)) - 3.2 * Math.sin(x * 0.299 + 0.8);
      const tank = (/** @type {number} */ x, /** @type {string} */ c, /** @type {string} */ l, /** @type {number} */ d) => { const g = y(x); p('#1a1a1a', x - 5, g - 2, 11, 3); p(c, x - 5, g - 5, 11, 3); p(l, x - 5, g - 5, 11, 1); p(c, x - 2, g - 8, 5, 3); for (let i = 0; i < 6; i++) p(c, x + d * (2 + i), g - 8 - i, 2, 1); };
      tank(14, '#2F6FD0', '#7fb0ff', 1); tank(80, '#C8473A', '#ff9a86', -1);
      const q = step(t, 4), turn = Math.floor(t / 4) % 2, a = turn ? 74 : 20, b = turn ? 20 : 76, f = q / 1.8;
      if (f < 1) for (let i = 0; i < 6; i++) { const u = f - i * 0.03; if (u > 0) p(i ? '#ffffff' : '#1a1a1a', a + (b - a) * u, 34 - Math.sin(u * Math.PI) * 28 + u * 4, i ? 1 : 2, i ? 1 : 2); }
      else if (f < 1.5) { const r = (f - 1) * 18; disc('#ff6b4a', b, 39, Math.min(8, Math.round(r))); disc('#FFD700', b, 39, Math.min(5, Math.round(r * 0.6))); if (r > 4) disc('#ffffff', b, 39, 2); }
    },
  },
  chess: {
    back({ p, bands }, t) { bands(['#1f2b3f', '#2a3a55', '#34486a']); for (let x = 0; x < W; x += 12) { p('#3d5379', x + 2, 4, 6, 40); p('#4b6592', x + 2, 4, 1, 40); } for (let r = 0; r < 4; r++) for (let c = -1; c < 17; c++) p((r + c) % 2 ? '#b98a5e' : '#f0dcb8', c * 6 + 0, 44 + r * 4, 6, 4); void t; },
    play({ p }, t) {
      const K = ['..1..', '.111.', '..1..', '.111.', '11111', '11111', '.111.', '.111.', '11111'], N = ['..1..', '.111.', '11111', '11.11', '1..11', '..111', '.111.', '.111.', '11111'], Pn = ['.....', '.....', '..1..', '.111.', '.111.', '..1..', '.111.', '.111.', '11111'];
      const put = (/** @type {string[]} */ m, /** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ c, /** @type {string} */ l) => m.forEach((r, j) => [...r].forEach((v, i) => { if (v === '1') p(i < 2 ? l : c, x + i * 2, y + j * 2, 2, 2); }));
      const q = step(t, 5), m = Math.min(1, Math.max(0, q - 0.6)), hop = Math.sin(m * Math.PI) * 12, fall = Math.max(0, q - 1.6);
      put(K, 72, 34, '#2d2926', '#5b534d'); if (fall < 0.7) put(Pn, 56 + fall * 24, 34 - fall * 20 + fall * fall * 60, '#2d2926', '#5b534d'); put(N, 18 + m * 38, 34 - hop, '#e8dcc4', '#ffffff'); put(Pn, 6, 36, '#e8dcc4', '#ffffff'); if (q > 1.6 && q < 2.2) for (let i = 0; i < 8; i++) p('#FFD700', 61 + Math.cos(i) * (q - 1.6) * 26, 44 + Math.sin(i * 2.4) * (q - 1.6) * 20, 2, 2);
    },
  },
  bricktumble: {
    back({ p, bands, stars }, t) { bands(['#0b1026', '#101a3c', '#16265a', '#1d3a78']); stars(34, 60, t); for (let i = 0; i < 12; i++) p('#1a2f66', i * 8, 59, 4, 1); },
    play({ p }, t) {
      const tri = (/** @type {number} */ v, /** @type {number} */ n) => { const m = step(v, n * 2); return m < n ? m : n * 2 - m; }, bx = 4 + tri(t * 31, 86), by = 24 + tri(t * 26, 28), cs = ['#D4552F', '#FFD700', '#98D8AA', '#5B7FD6'];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) { if (hash(r * 9 + c + Math.floor(t / 7) * 31) < step(t, 7) / 9) continue; const x = 3 + c * 10, y = 4 + r * 5; p(cs[r], x, y, 9, 4); p('rgba(255,255,255,.45)', x, y, 9, 1); p('rgba(0,0,0,.3)', x, y + 3, 9, 1); }
      for (let i = 4; i > 0; i--) p(`rgba(255,255,255,${0.32 - i * 0.07})`, 4 + tri(t * 31 - i, 86), 24 + tri(t * 26 - i * 0.84, 28), 2, 2);
      p('#ffffff', bx, by, 2, 2); p('#ff6b4a', Math.max(2, Math.min(78, bx - 7)), 54, 16, 3); p('#ffb3a1', Math.max(2, Math.min(78, bx - 7)), 54, 16, 1);
    },
  },
  motorush: {
    back({ p, disc, bands, hills }, t) { bands(['#4aa5e8', '#7cc4f2', '#b8e2f5'], 0, 24); disc('#fff3b0', 20, 9, 4); hills('#7ea6c9', 25, 7, 0.12, 1); for (let y = 24; y < H; y++) { const z = 60 / (y - 21); p(Math.floor(z * 1.6 + t * 6) % 2 ? '#5fae5a' : '#74c46a', 0, y, W, 1); } },
    play({ p }, t) {
      for (let y = 24; y < H; y++) { const k = (y - 24) / 36, w = 2 + k * 38, z = 60 / (y - 21), on = Math.floor(z * 1.6 + t * 6) % 2; p(on ? '#ffffff' : '#ff6b4a', 48 - w - 1 - k * 3, y, w * 2 + 2 + k * 6, 1); p('#4d4f5c', 48 - w, y, w * 2, 1); if (on) p('#ffffff', 47.5 - k, y, 1 + k * 2, 1); }
      const c = step(t * 0.5, 1) ** 3, cx = 48 + (Math.floor(t * 0.5) % 2 ? -1 : 1) * (2 + c * 26), cy = 25 + c * 38, s = 1 + c * 9; p('#C8473A', cx - s, cy - s, s * 2, s); p('#2a2a33', cx - s * 0.7, cy - s * 1.5, s * 1.4, s * 0.6); p('#111111', cx - s, cy, s * 0.6, s * 0.4); p('#111111', cx + s * 0.5, cy, s * 0.6, s * 0.4);
      const x = 48 - (Math.floor(t * 0.5) % 2 ? -1 : 1) * Math.min(1, step(t, 2)) * 13 + wave(t, 9) * 0.5; p('#111111', x - 2, 50, 4, 8); p('#3945C6', x - 4, 44, 8, 8); p('#7a85ff', x - 4, 44, 8, 1); p('#ffffff', x - 3, 38, 6, 6); p('#3945C6', x - 2, 40, 4, 2); p('#ff4a4a', x - 1, 53, 2, 1);
    },
  },
  blockdrop: {
    back({ p, bands }, t) { bands(['#120f26', '#1a1638', '#241e4d']); for (let i = 0; i < 9; i++) { const x = hash(i) * 90, y = step(hash(i + 7) * 80 + t * (2 + hash(i) * 3), 76) - 10; p('rgba(125,120,220,.16)', x, y, 5, 5); p('rgba(125,120,220,.16)', x + 5, y, 5, 5); p('rgba(125,120,220,.16)', x + (i % 2) * 5, y + 5, 5, 5); } },
    play({ p }, t) {
      const b = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ c) => { p(c, x, y, 5, 5); p('rgba(255,255,255,.5)', x, y, 5, 1); p('rgba(255,255,255,.3)', x, y, 1, 5); p('rgba(0,0,0,.35)', x, y + 4, 5, 1); };
      p('#07060f', 27, 2, 42, 56); p('#4A90D9', 26, 1, 1, 58); p('#4A90D9', 69, 1, 1, 58); p('#4A90D9', 26, 58, 44, 1); const q = step(t, 4), land = Math.min(8, Math.floor(q * 5)), clear = q > 1.8 && q < 2.5, gone = q >= 2.5;
      const C = ['#4FB6C9', '#E8913A', '#5DB36B', '#9B6BD1', '#D9534F']; for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) { if (r < 2 && c === 5) continue; if (r === 2 && c > 3) continue; if (gone && r < 2) continue; b(28 + c * 5, 53 - (gone ? r - 2 : r) * 5, C[(c >> 1) + r & 3]); }
      if (!gone) for (let i = 0; i < 4; i++) { const y = 18 + (Math.min(7, land) - i) * 5; b(28 + 25, y, '#E8C547'); } if (clear && Math.floor(q * 12) % 2) p('#ffffff', 28, 48, 40, 10);
    },
  },
  jigsaw: {
    back({ p, bands }, t) { bands(['#27506b', '#2f6483', '#38789b']); for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) if ((x + y) % 16) p('rgba(255,255,255,.05)', x, y, 8, 8); void t; },
    play({ p, disc }, t) {
      const q = step(t, 7), n = 12; p('#17323f', 21, 7, 54, 46);
      for (let i = 0; i < n; i++) { const c = i % 4, r = Math.floor(i / 4), at = i * 0.4, f = Math.min(1, Math.max(0, (q - at) * 2.2)), e = 1 - (1 - f) ** 3, x = 22 + c * 13, y = 8 + r * 15, sx = hash(i) > 0.5 ? 100 : -18, sy = hash(i + 5) * 50; if (!f) continue; const X = sx + (x - sx) * e, Y = sy + (y - sy) * e; p(['#ff9a76', '#ffbf69', '#2ec4b6'][r], X, Y, 13, 15); if (r === 0 && c === 2) disc('#fff3b0', X + 6, Y + 8, 3); if (r === 1) for (let k = 0; k < 13; k++) p('#4a6fa5', X + k, Y + 8 - Math.abs(((c * 13 + k) % 18) - 9) * 0.7, 1, 12); if (r === 2) p('#9be8df', X + 2 + c * 2, Y + 4 + c * 2, 5, 1); p('rgba(255,255,255,.35)', X, Y, 13, 1); p('rgba(0,0,0,.28)', X + 12, Y, 1, 15); p('rgba(0,0,0,.28)', X, Y + 14, 13, 1); if (c < 3) p(['#ff9a76', '#ffbf69', '#2ec4b6'][r], X + 12, Y + 5, 4, 4); }
      if (q > 5.4 && q < 6.4) for (let i = 0; i < 14; i++) p(i % 2 ? '#FFD700' : '#ffffff', hash(i) * W, hash(i + 20) * H, 2, 2);
    },
  },
  piano: {
    back({ p, bands, stars }, t) { bands(['#2a0f24', '#431537', '#5e1c48']); stars(14, 26, t, '#ffb3d1'); void p; },
    play({ p }, t) {
      const tune = [0, 2, 4, 5, 7, 4, 2, 5, 9, 7, 4, 0], k = Math.floor(t * 3), now = tune[k % 12];
      for (let i = 0; i < 12; i++) { const w = 96 / 12; p(i === now ? '#98D8AA' : '#ffffff', i * w, 36 + (i === now ? 1 : 0), w - 1, 24); p('#c9c9c9', i * w + w - 2, 36, 1, 24); }
      for (let i = 0; i < 12; i++) if (![2, 6, 9].includes(i)) { p('#1a1a1a', i * 8 + 5, 36, 5, 14); p('#4a4a4a', i * 8 + 5, 36, 1, 13); } p('#8c1c43', 0, 33, W, 3);
      for (let i = 0; i < 5; i++) { const n = tune[step(k - i, 12)], a = i + (t * 3 % 1), y = 31 - a * 6, x = n * 8 + 3 + wave(t, 3, i); const c = ['#FFD700', '#4fe0ff', '#ff6b4a', '#98D8AA'][step(k - i, 4)]; p(c, x, y, 3, 2); p(c, x + 2, y - 6, 1, 7); p(c, x + 3, y - 6, 2, 1); }
    },
  },
};

/** @param {CanvasRenderingContext2D} g @param {string} key @param {number} t seconds @param {boolean} actors */
export function drawScene(g, key, t, actors = true) {
  const s = scenes[key] || scenes.bricktumble, d = pen(g, actors ? 1 : 0.25);
  g.clearRect(0, 0, W, H); s.back(d, t); if (actors) s.play(d, t);
}
