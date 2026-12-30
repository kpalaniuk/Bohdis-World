// The lines where a game's own drawing calls the site's art (kit/art.mjs). Each is [find, put in its place], and
// the find text must occur exactly once. They sit in drawing code only: the build refuses one inside a game's rules.
// If a game changes and a line is no longer there, that game keeps its own plain drawing and a test names the line.
const after = (find, add) => [find, find + add];
const before = (find, add) => [find, add + find];

export const hooks = {
  minigolf: [
    before("g.fillStyle = P.grass; g.fillRect(-4, -4, 408, 608);", 'if (!Kit.golf(g, h, E)) {\n    '),
    before('// the cup\n', '}\n    '),
    after("C.feedback(r.splash ? 'bad' : r.sunk ? 'good' : 'tap');", " if (r.sunk) Kit.banner(Cs.cur.strokes === 1 ? 'HOLE IN ONE!' : 'IN THE CUP!'); if (r.splash) Kit.banner('SPLASH!', '#4A90D9');"),
  ],
  fourrow: [
    after('function disc(g, x, y, R, seat, col, alpha) {', ' if (Kit.drop(g, x, y, R, seat, col, alpha)) return;'),
    after("g.fill('evenodd');", ' Kit.rack(g, Q, E, u, x0, y0, fw, fh);'),
  ],
  bowling: [
    after('function paintLane(g, V, col) {', ' if (Kit.lane(g, V, E, quad, paintPin)) return;'),
    ["g.fillStyle = '#FAF8F4';", 'g.fillStyle = Kit.pinBody(g, wid);'],
    after("G.msg = C.t('strike'); C.feedback('good');", " Kit.banner('STRIKE!'); Kit.shake(null, 7, 320);"),
    after("G.msg = C.t('spare'); C.feedback('good');", " Kit.banner('SPARE!', '#98D8AA');"),
  ],
  carrom: [
    // while a player thinks only a ring round the striker breathes: 15 pictures a second are plenty for that
    after('if (!G) return;\n    now = now || performance.now();', " if (Kit.lull('cm', !shot && !botAim && !sinks.length && !drag && !kbOn && humanTurn())) return;"),
    after('function paintBoard(g) {', ' if (Kit.carrom(g, S, FR, E, paintLines)) return;'),
    after('g.strokeStyle = look.line; g.lineWidth = r * 0.12; g.beginPath(); g.arc(x, y, r * 0.52, 0, Math.PI * 2); g.stroke();', ' Kit.sheen(g, x, y, r);'),
    after('g.strokeStyle = ok ? ACCENT : \'#D23B3B\'; g.lineWidth = 0.3; g.beginPath(); g.arc(b.x, b.y, E.RS * 0.45, 0, Math.PI * 2); g.stroke();', ' Kit.sheen(g, b.x, b.y, E.RS);'),
  ],
  tanks: [
    before("return dark()\n", 'if (Kit.dusk) return Kit.dusk;\n    '),
    after('g.fillStyle = sky; g.fillRect(0, 0, w, h);', ' Kit.sky(g, w, h, k, up, E);'),
    before('// Paint only the part below the current surface.', 'Kit.soil(g, hh, E);\n    '),
    before('// the tanks, each turret at its last aim', 'Kit.turf(g, hh, E);\n    '),
    after('a = (angleDeg == null ? 45 : angleDeg) * Math.PI / 180;', ' if (Kit.tank(g, t, y, dir, a, P.t[i], E)) return;'),
    after('var t = (now - b.t0) / (b.petal ? 1200 : 600); if (t < 0 || t > 1) return;', ' if (Kit.blast(g, b, t)) return;'),
  ],
  blockdrop: [
    before('g.globalAlpha = alpha == null ? 1 : alpha;', 'if (Kit.block(g, x, y, s, col, alpha)) return;\n    '),
    after('C.rrect(g, 0, 0, BW, BH, 10);\n    g.fill();', ' Kit.well(g, BW, BH);'),
    // it repaints 60 times a second even when nothing on the board has changed: skip those
    after('if (!S || !canvas.width) return;', " if (Kit.same('bd', flashes.length ? 0 : [canvas.width, canvas.height, S.grid.join(''), S.cur && [S.cur.t, S.cur.r, S.cur.x, S.cur.y], S.hold, S.holdUsed, S.queue.slice(0, 3), S.over, S.won, S.started, paused, over].join('|'))) return;"),
  ],
  bricktumble: [after('function react(e) {', ' Kit.tumble(e);')],
};
