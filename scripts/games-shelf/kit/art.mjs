// Richer drawing for the boards. Each function is called from one line in a game's own drawing code (see hooks.mjs)
// and only paints: it returns true when it has drawn the part the game would have drawn itself.
// Whatever stands still is painted once and kept, so a frame costs one copy, not hundreds of strokes.
const TAU = Math.PI * 2, kept = new Map();
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

function once(g, slot, id, x, y, w, h, paint) {
  const m = g.getTransform(), s = Math.hypot(m.a, m.b) || 1, cw = Math.max(1, Math.ceil(w * s)), ch = Math.max(1, Math.ceil(h * s));
  let e = kept.get(slot);
  if (!e || e.id !== id || e.cw !== cw || e.ch !== ch) {
    const c = e ? e.c : document.createElement('canvas'); c.width = cw; c.height = ch;
    const q = c.getContext('2d'); q.scale(s, s); q.translate(-x, -y); paint(q); kept.set(slot, e = { id, cw, ch, c });
  }
  g.drawImage(e.c, x, y, cw / s, ch / s);
}
const box = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); else g.rect(x, y, w, h); };
const ramp = (g, x0, y0, x1, y1, ...cs) => { const l = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => l.addColorStop(i / (cs.length - 1), c)); return l; };
const glow = (g, x, y, r0, r1, ...cs) => { const l = g.createRadialGradient(x, y, r0, x, y, r1); cs.forEach((c, i) => l.addColorStop(i / (cs.length - 1), c)); return l; };
/* A shiny round thing: light from the top left, dark at the lower rim. */
function sheen(g, x, y, r) {
  g.fillStyle = glow(g, x - r * .3, y - r * .38, r * .05, r * 1.28, 'rgba(255,255,255,.55)', 'rgba(255,255,255,.1)', 'rgba(0,0,0,.05)', 'rgba(0,0,0,.42)');
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

/* ---- Mini-Golf ---- */
function golf(g, h, E) {
  once(g, 'golf', h, -4, -4, 408, 608, (q) => {
    q.fillStyle = '#5fb257'; q.fillRect(-4, -4, 408, 608);
    for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) if ((x + y) % 2) { q.fillStyle = '#6cc062'; q.fillRect(x * 48 - 4, y * 48 - 4, 48, 48); }
    for (let i = 0; i < 620; i++) { const x = hash(i) * 400, y = hash(i + 700) * 600; q.fillStyle = i % 3 ? 'rgba(30,90,35,.28)' : 'rgba(210,255,170,.35)'; q.fillRect(x | 0, y | 0, 2, i % 4 ? 4 : 2); }
    for (let i = 0; i < 26; i++) { const x = hash(i + 40) > .5 ? 8 + hash(i) * 34 : 358 + hash(i) * 34, y = 12 + hash(i + 90) * 576, c = ['#ffffff', '#FFD700', '#ff8fab'][i % 3]; q.fillStyle = c; q.fillRect(x, y - 3, 3, 9); q.fillRect(x - 3, y, 9, 3); q.fillStyle = '#ff9d2e'; q.fillRect(x, y, 3, 3); }
    q.fillStyle = glow(q, 200, 270, 120, 420, 'rgba(255,255,220,.14)', 'rgba(0,0,0,0)', 'rgba(0,40,10,.34)'); q.fillRect(-4, -4, 408, 608);
    q.fillStyle = 'rgba(0,45,15,.34)'; E.wallsOf(h).forEach((w) => { q.save(); q.strokeStyle = 'rgba(0,45,15,.34)'; q.lineWidth = E.WALL_R * 2 + 2; q.lineCap = 'round'; q.beginPath(); q.moveTo(w[0] + 5, w[1] + 8); q.lineTo(w[2] + 5, w[3] + 8); q.stroke(); q.restore(); });
    h.sand.forEach(([x, y, w, k]) => {
      box(q, x - 3, y - 3, w + 6, k + 6, 13); q.fillStyle = '#3f8f3d'; q.fill(); q.save(); box(q, x, y, w, k, 10); q.clip();
      q.fillStyle = ramp(q, 0, y, 0, y + k, '#d8bf7a', '#f3e2ab', '#f7ebc0'); q.fillRect(x, y, w, k);
      q.strokeStyle = 'rgba(165,130,60,.35)'; q.lineWidth = 2; for (let i = 0; i < k; i += 9) { q.beginPath(); for (let j = 0; j <= w; j += 6) q.lineTo(x + j, y + i + Math.sin((j + i * 2) / 16) * 3); q.stroke(); }
      for (let i = 0; i < w * k / 90; i++) { q.fillStyle = i % 2 ? '#c9ab62' : '#fffbe6'; q.fillRect(x + hash(i + x) * w, y + hash(i + y + 60) * k, 2, 2); }
      q.fillStyle = 'rgba(110,80,20,.35)'; q.fillRect(x, y, w, 5); q.restore();
    });
    h.water.forEach(([x, y, w, k]) => {
      box(q, x - 4, y - 4, w + 8, k + 8, 14); q.fillStyle = '#d9c58b'; q.fill(); q.save(); box(q, x, y, w, k, 10); q.clip();
      q.fillStyle = ramp(q, 0, y, 0, y + k, '#1f6fc4', '#3f9be6', '#6cc3f5'); q.fillRect(x, y, w, k);
      for (let r = 0, i = 0; r < k; r += 13, i++) for (let c = (i % 2) * 17 - 6; c < w; c += 34) { q.fillStyle = 'rgba(255,255,255,.55)'; q.fillRect(x + c, y + r + 8, 12, 2); q.fillRect(x + c + 3, y + r + 6, 6, 2); q.fillStyle = 'rgba(10,50,120,.25)'; q.fillRect(x + c + 2, y + r + 11, 12, 2); }
      q.fillStyle = 'rgba(5,35,90,.45)'; q.fillRect(x, y, w, 5); q.strokeStyle = 'rgba(255,255,255,.55)'; q.lineWidth = 3; box(q, x + 1, y + 1, w - 2, k - 2, 9); q.stroke(); q.restore();
    });
    const [tx, ty] = h.tee; q.fillStyle = '#2f7a35'; box(q, tx - 18, ty - 13, 36, 26, 4); q.fill(); q.fillStyle = '#3f9446'; box(q, tx - 15, ty - 10, 30, 20, 3); q.fill(); q.fillStyle = '#ffffff'; [-13, 11].forEach((d) => q.fillRect(tx + d, ty - 2, 3, 4));
    const [cx, cy] = h.cup; q.fillStyle = glow(q, cx, cy, 4, 34, 'rgba(255,255,200,.55)', 'rgba(255,255,200,0)'); q.beginPath(); q.arc(cx, cy, 34, 0, TAU); q.fill();
  });
  return true;
}

/* ---- Four in a Row ---- */
function drop(g, x, y, R, seat, col, alpha) {
  g.globalAlpha = alpha == null ? 1 : alpha;
  g.fillStyle = seat ? col.b : col.a; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
  g.strokeStyle = seat ? '#b98f00' : '#b23a1e'; g.lineWidth = R * .1; g.beginPath(); g.arc(x, y, R * .95, 0, TAU); g.stroke();
  g.strokeStyle = seat ? 'rgba(120,90,0,.55)' : 'rgba(120,30,10,.5)'; g.lineWidth = R * .07; g.beginPath(); g.arc(x, y, R * .7, 0, TAU); g.stroke();
  g.fillStyle = seat ? col.bLt : col.aLt; g.beginPath();
  if (seat) for (let i = 0; i < 10; i++) { const a = i * TAU / 10 - Math.PI / 2, r = R * (i % 2 ? .19 : .44); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  else { g.arc(x, y, R * .42, 0, TAU); g.moveTo(x + R * .2, y); g.arc(x, y, R * .2, 0, TAU, true); }
  g.fill(); sheen(g, x, y, R); g.globalAlpha = 1; return true;
}
/* The frame's outline is still the pen's path here: light it from above, then shade each hole. */
function rack(g, Q, E, u, x0, y0, fw, fh) {
  g.fillStyle = ramp(g, 0, y0, 0, y0 + fh, 'rgba(255,255,255,.3)', 'rgba(255,255,255,0)', 'rgba(0,20,70,.38)'); g.fill('evenodd');
  g.lineWidth = u * .07;
  for (let r = 0; r < E.H; r++) for (let c = 0; c < E.W; c++) { const x = Q.x(c), y = Q.y(r); g.strokeStyle = 'rgba(0,15,50,.5)'; g.beginPath(); g.arc(x, y, u * .435, Math.PI * .95, Math.PI * 1.85); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x, y, u * .435, -.05 * Math.PI, Math.PI * .75); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.55)'; box(g, x0 + u * .3, y0 + u * .07, fw - u * .6, u * .06, u * .03); g.fill();
}

/* ---- Bowling ---- */
function lane(g, V, E, quad, pin) {
  once(g, 'lane', V.w + 'x' + V.h, 0, 0, V.w, V.h, (q) => {
    const back = E.PIT + .3, far = E.HEAD + .95, top = V.sy(back), n0 = Math.ceil(V.w / 2 / (V.near * V.sc(back)) / 1.62) + 1;
    q.fillStyle = ramp(q, 0, 0, 0, V.h, '#1b1038', '#120b26', '#0b0718'); q.fillRect(0, 0, V.w, V.h);
    const one = (o, main) => {
      quad(q, V, o - .74, o + .74, 0, back, '#241a3d'); quad(q, V, o - .7, o - .5, 0, back, '#0c0818'); quad(q, V, o + .5, o + .7, 0, back, '#0c0818');
      for (let b = 0; b < 13; b++) quad(q, V, o - .5 + b / 13, o - .5 + (b + 1) / 13, 0, far, ['#e2b273', '#d6a15f', '#e9bd82', '#cf9956'][(b * 7 + (main ? 0 : 2)) % 4]);
      if (main) { for (let b = 0; b < 13; b++) for (let i = 0; i < 6; i++) { const y = .4 + hash(b * 9 + i) * far; quad(q, V, o - .5 + b / 13 + .008, o - .5 + (b + 1) / 13 - .008, y, y + .05, 'rgba(110,65,25,.35)'); } }
      quad(q, V, o - .5, o + .5, E.HEAD - .5, far, 'rgba(255,248,225,.45)'); quad(q, V, o - .74, o + .74, far, back, '#07040f'); quad(q, V, o - .5, o + .5, 0, .07, '#ff6b4a');
    };
    for (let n = -n0; n <= n0; n++) if (n) one(n * 1.62, false);
    for (let n = -n0; n < n0; n++) quad(q, V, n * 1.62 + .74, (n + 1) * 1.62 - .74, 0, back, '#33245a');
    if (V.w > V.lw) { const ps = E.PINS.slice().sort((a, b) => b[1] - a[1]); for (let n = -n0; n <= n0; n++) if (n) ps.forEach((p) => pin(q, V, p[0] + n * 1.62, p[1], 0)); }
    q.fillStyle = 'rgba(14,8,32,.5)'; q.fillRect(0, 0, V.w, V.h);
    one(0, true);
    // polished wood: the light over the pins runs down the boards
    const cx = V.w / 2; q.save(); q.beginPath(); q.moveTo(V.sx(-.5, 0), V.sy(0)); q.lineTo(V.sx(.5, 0), V.sy(0)); q.lineTo(V.sx(.5, far), V.sy(far)); q.lineTo(V.sx(-.5, far), V.sy(far)); q.clip();
    q.fillStyle = ramp(q, 0, V.sy(far), 0, V.sy(0), 'rgba(255,255,255,.4)', 'rgba(255,255,255,.04)', 'rgba(255,255,255,.12)', 'rgba(60,20,0,.18)'); q.fillRect(0, 0, V.w, V.h);
    q.fillStyle = ramp(q, cx - V.near * .5, 0, cx + V.near * .5, 0, 'rgba(255,79,160,.28)', 'rgba(255,255,255,0)', 'rgba(255,255,255,.16)', 'rgba(255,255,255,0)', 'rgba(79,224,255,.28)'); q.fillRect(0, 0, V.w, V.h); q.restore();
    // light tubes along both gutters
    [[-.76, '#ff4fa0', 'rgba(255,79,160,.25)'], [.76, '#4fe0ff', 'rgba(79,224,255,.25)']].forEach(([x, c, soft]) => { quad(q, V, x - .06, x + .06, 0, back, soft); quad(q, V, x - .014, x + .014, 0, back, c); });
    for (let a = 0; a < 7; a++) { const ax = -.5 + (a + 3) / 13, ay = 4.3 + Math.abs(a - 3) * .35; q.fillStyle = a % 2 ? '#4A90D9' : '#c23a3a'; q.beginPath(); q.moveTo(V.sx(ax, ay + .6), V.sy(ay + .6)); q.lineTo(V.sx(ax - .028, ay), V.sy(ay)); q.lineTo(V.sx(ax, ay + .14), V.sy(ay + .14)); q.lineTo(V.sx(ax + .028, ay), V.sy(ay)); q.fill(); }
    // the wall over the pins
    q.fillStyle = ramp(q, 0, 0, 0, top, '#2a1658', '#5a2a86'); q.fillRect(0, 0, V.w, top); const s = Math.max(2, Math.round(top / 11));
    for (let x = 0, i = 0; x < V.w; x += s * 5, i++) { q.fillStyle = ['#ff4fa0', '#FFD700', '#4fe0ff'][i % 3]; q.fillRect(x + s, top - s * 2, s * 2, s); q.fillStyle = 'rgba(255,255,255,.7)'; q.fillRect(hash(i) * V.w, hash(i + 30) * top * .6, s / 2, s / 2); }
    q.fillStyle = '#ff4fa0'; q.fillRect(0, top - Math.max(1, s / 2), V.w, Math.max(1, s / 2));
  });
  return true;
}
const pinBody = (g, w) => ramp(g, -w * .6, 0, w * .6, 0, '#b9b4c9', '#ffffff', '#ffffff', '#c3bccd');

/* ---- Carrom ---- */
function carrom(g, S, FR, E, lines) {
  once(g, 'carrom', S, -FR, -FR, S + 2 * FR, S + 2 * FR, (q) => {
    const A = -FR, L = S + 2 * FR; box(q, A, A, L, L, 3); q.fillStyle = '#2c180c'; q.fill();
    box(q, A + .7, A + .7, L - 1.4, L - 1.4, 2.4); q.fillStyle = ramp(q, A, A, A + L, A + L, '#a86a3a', '#7c4524', '#5b3018'); q.fill(); q.save(); q.clip();
    for (let i = 0; i < 90; i++) { q.fillStyle = i % 2 ? 'rgba(40,16,4,.16)' : 'rgba(255,205,150,.12)'; const v = hash(i) * L + A, w = 6 + hash(i + 5) * 26, o = hash(i + 9) * L + A, d = hash(i + 3) * FR; if (i % 4 < 2) q.fillRect(o, i % 4 ? A + d : S + d, w, .35); else q.fillRect(i % 4 === 2 ? A + d : S + d, v, .35, w); } q.restore();
    q.strokeStyle = '#FFD98a'; q.lineWidth = .35; q.strokeRect(-FR * .5, -FR * .5, S + FR, S + FR); q.fillStyle = '#1d0f06'; q.fillRect(-1, -1, S + 2, S + 2);
    q.fillStyle = glow(q, S / 2, S / 2, S * .1, S * .78, '#fbebc6', '#f0d9a6', '#d9b577'); q.fillRect(0, 0, S, S);
    q.lineWidth = .3; for (let y = 1.4, i = 0; y < S; y += 1.9, i++) { q.strokeStyle = `rgba(150,96,40,${.07 + hash(i) * .13})`; q.beginPath(); q.moveTo(0, y); q.bezierCurveTo(S * .3, y + (hash(i) - .5) * 4, S * .7, y - (hash(i + 4) - .5) * 4, S, y + hash(i + 8) - .5); q.stroke(); }
    q.fillStyle = ramp(q, 0, 0, 0, 2.6, 'rgba(50,20,0,.42)', 'rgba(50,20,0,0)'); q.fillRect(0, 0, S, 2.6); q.fillStyle = ramp(q, 0, 0, 2.2, 0, 'rgba(50,20,0,.36)', 'rgba(50,20,0,0)'); q.fillRect(0, 0, 2.2, S);
    lines(q, '#4a2a12', '#d23a35', 'rgba(210,58,53,.72)', .35);
    q.fillStyle = 'rgba(74,144,217,.75)'; for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; q.beginPath(); q.arc(S / 2 + Math.cos(a) * 10.6, S / 2 + Math.sin(a) * 10.6, .75, 0, TAU); q.fill(); }
    E.POCKETS.forEach((P) => { q.fillStyle = glow(q, P.x, P.y, E.PR * .2, E.PR + .4, '#000000', '#140b05', '#3a2212'); q.beginPath(); q.arc(P.x, P.y, E.PR + .3, 0, TAU); q.fill(); q.strokeStyle = '#d9a75a'; q.lineWidth = .6; q.beginPath(); q.arc(P.x, P.y, E.PR + .55, 0, TAU); q.stroke(); q.strokeStyle = 'rgba(255,240,200,.75)'; q.lineWidth = .22; q.beginPath(); q.arc(P.x, P.y, E.PR + .7, Math.PI, Math.PI * 1.6); q.stroke(); });
  });
  return true;
}

/* ---- Tanks ---- */
const dusk = { sky0: '#2b2d6b', sky1: '#ffb870', earth0: '#5c8f4a', earth1: '#4a2f22', grass: '#8fdc6a', t: ['#3f86f0', '#e8513f'], text: '#ffffff', halo: 'rgba(20,10,40,.85)', star: null };
function sky(g, w, h, k, up, E) {
  once(g, 'sky', w + 'x' + h, 0, 0, w, h, (q) => {
    q.fillStyle = ramp(q, 0, 0, 0, h, '#1f2259', '#54398c', '#b2538f', '#f37e70', '#ffc27a'); q.fillRect(0, 0, w, h); q.scale(k, k); q.translate(0, up); const u = 4, top = -up;
    for (let i = 0; i < 46; i++) { q.fillStyle = `rgba(255,255,255,${.35 + hash(i) * .6})`; q.fillRect(((hash(i) * E.W) / u | 0) * u, ((hash(i + 60) * (up + E.H * .32)) / u | 0) * u + top, i % 6 ? 2 : 4, i % 6 ? 2 : 4); }
    const sx = E.W * .5, sy = E.H * .52; q.fillStyle = glow(q, sx, sy, 20, 190, 'rgba(255,236,160,.75)', 'rgba(255,190,110,.25)', 'rgba(255,190,110,0)'); q.fillRect(sx - 200, sy - 200, 400, 400);
    for (let y = -44; y <= 44; y += u) { const r = Math.floor(Math.sqrt(46 * 46 - y * y) / u) * u; if (y > 8 && (y / u) % 3 === 0) continue; q.fillStyle = y < -8 ? '#fff3b8' : y < 20 ? '#ffdf8a' : '#ffbf70'; q.fillRect(sx - r, sy + y, r * 2, u); }
    const puff = (x, y, n, c) => { for (let i = 0; i < n; i++) { q.fillStyle = c; const r = (6 + hash(i + x) * 5 | 0) * u * .55; q.fillRect(((x + i * 13) / u | 0) * u, ((y - r * .6) / u | 0) * u, 24, r); } q.fillStyle = 'rgba(255,255,255,.28)'; q.fillRect(x + 6, y - 12, n * 11, u); };
    puff(E.W * .08, E.H * .16, 7, '#c86f9f'); puff(E.W * .66, E.H * .09, 8, '#a95d9c'); puff(E.W * .34, E.H * .28, 5, '#e58a94'); if (up > 60) { puff(E.W * .15, -up * .45, 6, '#7d4f9c'); puff(E.W * .6, -up * .7, 5, '#6a468f'); }
    [['#6b4489', E.H * .66, 60, .017, 1], ['#4d3a78', E.H * .76, 46, .026, 3.1], ['#37406a', E.H * .86, 34, .041, .6]].forEach(([c, b, a, f, s]) => { q.fillStyle = c; for (let x = 0; x < E.W; x += u) { const y = b - a * (.5 + .5 * Math.sin(x * f + s)) - a * .5 * Math.abs(Math.sin(x * f * 2.7 + s)); q.fillRect(x, (y / u | 0) * u, u, E.H - y + 8); } });
  });
}
const ground = (q, hh, E) => { q.beginPath(); q.moveTo(0, E.H); for (let x = 0; x <= E.W; x += 2) q.lineTo(x, E.H - hh[x]); q.lineTo(E.W, E.H); q.closePath(); };
const sum = (hh) => { let s = 0; for (let x = 0; x < hh.length; x += 2) s = (s * 31 + hh[x] * 64) | 0; return s; };
function soil(g, hh, E) {
  once(g, 'soil', sum(hh), 0, 0, E.W, E.H, (q) => {
    ground(q, hh, E); q.save(); q.clip(); q.fillStyle = '#6b4530'; q.fillRect(0, 0, E.W, E.H); const u = 4;
    for (let x = 0; x < E.W; x += u) { const y = E.H - (hh[x] || 0); [[0, 16, '#5fae4a'], [16, 12, '#4a8f3c'], [28, 26, '#7a5236'], [54, 40, '#6b4530'], [94, 60, '#5a3828'], [154, 900, '#472b20']].forEach(([d, t, c], i) => { const j = ((hash((x / u) * 7 + i) * 3) | 0) * u; q.fillStyle = c; q.fillRect(x, y + d + (i ? j : 0), u, t + 14); }); }
    for (let i = 0; i < 90; i++) { const x = (hash(i) * E.W / u | 0) * u, y = E.H - (hash(i + 33) * E.H * .7 / u | 0) * u; if (y < E.H - (hh[x] || 0) + 40) continue; q.fillStyle = i % 3 ? 'rgba(255,205,150,.2)' : 'rgba(20,8,4,.3)'; q.fillRect(x, y, u * (1 + i % 3), u); }
    q.restore();
  });
}
function turf(g, hh, E) {
  once(g, 'turf', sum(hh), 0, 0, E.W, E.H, (q) => { for (let x = 0; x < E.W; x += 4) { const y = E.H - (hh[x] || 0); q.fillStyle = '#a4ec78'; q.fillRect(x, y - 2, 4, 4); if (hash(x) > .62) { q.fillStyle = hash(x + 1) > .5 ? '#8fdc6a' : '#6fc052'; q.fillRect(x, y - 5 - hash(x + 2) * 4, 2, 7); } if (hash(x + 5) > .965) { q.fillStyle = '#ffffff'; q.fillRect(x - 2, y - 9, 6, 2); q.fillRect(x, y - 11, 2, 6); } } });
}
function tank(g, t, y, dir, a, c, E) {
  const w = E.TW, h = E.TH, x = t.x; g.save(); g.translate(x, y); g.scale(dir, 1);
  g.save(); g.translate(2, -h + 1); g.rotate(-a); g.fillStyle = '#16131f'; g.fillRect(0, -3.4, 20, 6.8); g.fillStyle = c; g.fillRect(0, -2.2, 17, 4.4); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, -2.2, 17, 1.3); g.fillStyle = '#16131f'; g.fillRect(16, -3.6, 4, 7.2); g.restore();
  g.fillStyle = '#16131f'; box(g, -w / 2 - 2, -7, w + 4, 9, 4.5); g.fill(); g.fillStyle = '#6d6a7c'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-w / 2 + 3 + i * (w - 6) / 3, -2.6, 2.3, 0, TAU); g.fill(); }
  g.fillStyle = c; g.beginPath(); g.moveTo(-w / 2, -6); g.lineTo(-w / 2 + 2, -h + 1); g.lineTo(w / 2 - 3, -h + 1); g.lineTo(w / 2 + 2, -6); g.closePath(); g.fill(); g.strokeStyle = '#16131f'; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(-w / 2 + 3, -h + 2, w - 7, 1.8); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-w / 2 + 1, -8.4, w - 1, 2);
  g.fillStyle = c; g.beginPath(); g.arc(0, -h + 1, 7, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-4, -h - 4, 4, 1.8); g.fillStyle = '#FFD700'; g.fillRect(-w / 2 + 3, -h + 4.6, 3, 3); g.restore(); return true;
}
function blast(g, b, t) {
  if (b.petal) return false; const r = Math.max(10, b.r), cs = b.dirt ? ['#8b6a44', '#6b4a2c', '#b98f60'] : ['#ffffff', '#FFD700', '#ff8a3c', '#e8513f', '#4a3140'];
  g.save(); if (!b.dirt && t < .16) { g.fillStyle = `rgba(255,255,230,${.8 - t * 5})`; g.beginPath(); g.arc(b.x, b.y, r * (1 + t * 4), 0, TAU); g.fill(); }
  for (let i = 0; i < 30; i++) { const a = hash(i + b.x) * TAU, v = .3 + hash(i + 9) * 1.1, d = r * v * (1 - (1 - t) ** 3) * 1.25, s = Math.max(1, (1 - t) * r * (.22 + hash(i + 4) * .3)); g.globalAlpha = Math.min(1, 1.7 - t * 1.7); g.fillStyle = cs[Math.min(cs.length - 1, (t * cs.length + hash(i) * 1.6) | 0)]; g.fillRect(b.x + Math.cos(a) * d - s / 2, b.y + Math.sin(a) * d - s / 2 - (b.dirt ? 0 : t * 12) + t * t * 16 * v, s, s); }
  if (!b.dirt) { g.globalAlpha = 1 - t; g.strokeStyle = '#fff3b8'; g.lineWidth = 3 * (1 - t); g.beginPath(); g.arc(b.x, b.y, r * (.5 + 1.2 * t), 0, TAU); g.stroke(); }
  g.restore(); return true;
}

/* ---- Block Drop ---- */
const tiles = new Map();
function block(g, x, y, s, col, alpha) {
  const m = g.getTransform(), k = m.a || 1, px = Math.max(2, Math.round(s * k)), id = col + px; let c = tiles.get(id);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = px; const q = c.getContext('2d'), e = Math.max(1, Math.round(px * .13)), o = Math.max(1, Math.round(px * .04)), w = px - o * 2;
    q.fillStyle = '#0b0918'; q.fillRect(0, 0, px, px); q.fillStyle = col; q.fillRect(o, o, w, w);
    q.fillStyle = 'rgba(255,255,255,.58)'; q.beginPath(); q.moveTo(o, o); q.lineTo(px - o, o); q.lineTo(px - o - e, o + e); q.lineTo(o + e, o + e); q.lineTo(o + e, px - o - e); q.lineTo(o, px - o); q.fill();
    q.fillStyle = 'rgba(0,0,0,.42)'; q.beginPath(); q.moveTo(px - o, px - o); q.lineTo(o, px - o); q.lineTo(o + e, px - o - e); q.lineTo(px - o - e, px - o - e); q.lineTo(px - o - e, o + e); q.lineTo(px - o, o); q.fill();
    q.fillStyle = ramp(q, 0, o, 0, px, 'rgba(255,255,255,.22)', 'rgba(255,255,255,0)', 'rgba(0,0,0,.14)'); q.fillRect(o + e, o + e, w - e * 2, w - e * 2); q.fillStyle = 'rgba(255,255,255,.8)'; q.fillRect(o + e + e / 2, o + e + e / 2, e, e); tiles.set(id, c);
  }
  g.globalAlpha = alpha == null ? 1 : alpha; g.drawImage(c, x, y, s, s); g.globalAlpha = 1; return true;
}
function well(g, w, h) { g.fillStyle = ramp(g, 0, 0, 0, h, '#15112c', '#0e0b1f', '#1f1a48'); g.fillRect(0, 0, w, h); g.strokeStyle = '#4A90D9'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); }

export const art = { golf, drop, rack, lane, pinBody, carrom, sheen, dusk, sky, soil, turf, tank, blast, block, well };
