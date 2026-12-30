// Small arcade sounds made on the spot: no files. Each entry is a list of notes:
// [wave, from Hz, to Hz, starts at (s), lasts (s), loudness]. Wave 'n' is noise, and its Hz are the filter's.
const S = {
  tap: [['square', 520, 420, 0, .04, .05]], tick: [['square', 760, 700, 0, .025, .03]], soft: [['triangle', 330, 260, 0, .07, .12]],
  select: [['square', 440, 660, 0, .06, .05]], place: [['triangle', 300, 140, 0, .1, .25], ['n', 1800, 600, 0, .04, .08]],
  good: [['square', 523, 523, 0, .08, .06], ['square', 659, 659, .08, .08, .06], ['square', 784, 784, .16, .16, .06]],
  bad: [['sawtooth', 220, 150, 0, .16, .06], ['sawtooth', 165, 110, .1, .18, .05]],
  roll: [['n', 180, 320, 0, 1.3, .3]], pin: [['triangle', 1500, 700, 0, .07, .16], ['n', 3200, 1800, 0, .06, .16]],
  thud: [['sine', 150, 50, 0, .22, .4], ['n', 500, 120, 0, .16, .2]], boom: [['sine', 120, 30, 0, .55, .5], ['n', 1200, 80, 0, .6, .4]],
  whoosh: [['n', 500, 2600, 0, .22, .16], ['square', 180, 620, 0, .16, .03]], hit: [['triangle', 900, 420, 0, .05, .22]],
  pop: [['sine', 300, 900, 0, .09, .22], ['triangle', 700, 200, .07, .1, .14]], shoot: [['triangle', 240, 520, 0, .07, .22], ['n', 2400, 800, 0, .05, .1]],
  pick: [['square', 880, 880, 0, .05, .05], ['square', 1175, 1175, .05, .1, .05]], nitro: [['sawtooth', 160, 900, 0, .5, .05], ['n', 600, 3200, 0, .5, .12]],
  brick: [['square', 620, 980, 0, .06, .05], ['n', 2600, 900, 0, .07, .1]],
  chain: [['square', 660, 660, 0, .07, .05], ['square', 880, 880, .09, .12, .05]],
  win: [523, 659, 784, 1047, 784, 1047].map((f, i) => ['square', f, f, i * .11, i === 5 ? .4 : .11, .06]),
  lose: [392, 349, 311, 262].map((f, i) => ['triangle', f, f * .97, i * .16, .2, .16]),
};
S.error = S.bad;

export function sound(global) {
  let ctx = null, out = null, noise = null, on = true, pedal = false; const held = new Set();
  function wake() {
    if (!ctx) {
      const A = global.AudioContext || global.webkitAudioContext; if (!A) return null;
      ctx = new A({ latencyHint: 'interactive' }); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }
  // Phones only let sound start from a touch: open it on the first one, so the first real sound is not late.
  ['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach((e) => global.addEventListener(e, () => { try { wake(); } catch { /* no sound here */ } }, { capture: true, passive: true }));
  function play(name) {
    if (!on) return; const notes = S[name] || S.tap;
    try {
      const c = wake(); if (!c) return; const t0 = c.currentTime;
      for (const [w, a, b, at, len, loud] of notes) {
        const g = c.createGain(), t = t0 + at; let s;
        if (w === 'n') { s = c.createBufferSource(); s.buffer = noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + len); s.connect(f); f.connect(g); }
        else { s = c.createOscillator(); s.type = w; s.frequency.setValueAtTime(a, t); s.frequency.exponentialRampToValueAtTime(b, t + len); s.connect(g); }
        g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(loud, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
        g.connect(out); s.start(t); s.stop(t + len + .02);
      }
    } catch { /* no sound here */ }
  }
  // Piano: overtones that die away at their own speed, as a string does; other voices keep sounding while held.
  const VOICES = { organ: [['sine', 1, .1], ['sine', 2, .06], ['sine', 3, .04], ['sine', 4, .03]], synth: [['sawtooth', 1, .04], ['sawtooth', 1.006, .04]], bright: [['triangle', 1, .16], ['square', 2, .02], ['sine', 4, .03]] };
  function piano(freq, voice) {
    if (!on) return null;
    try {
      const c = wake(); if (!c) return null; const t = c.currentTime, g = c.createGain(), keep = voice === 'organ' || voice === 'synth';
      const parts = VOICES[voice] || [['triangle', 1, .2], ['sine', 2.001, .07], ['sine', 3.003, .035], ['sine', 4.01, .016]], long = Math.max(.7, 3.6 - freq / 500);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(1, t + .005); g.connect(out);
      const os = parts.map(([w, m, l], i) => { const o = c.createOscillator(), a = c.createGain(); o.type = w; o.frequency.value = freq * m; a.gain.setValueAtTime(l, t); if (!keep) a.gain.exponentialRampToValueAtTime(.0001, t + long / (1 + i * .7)); o.connect(a); a.connect(g); o.start(t); if (!keep) o.stop(t + long + .05); return o; });
      const end = (s) => { try { const n = c.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(.0001, n, s / 4); os.forEach((o) => o.stop(n + s)); } catch { /* already over */ } };
      return { stop() { if (pedal && !keep) held.add(end); else end(.12); if (held.size > 24) { const f = held.values().next().value; held.delete(f); f(.2); } } };
    } catch { return null; }
  }
  return { play, piano, pedal(v) { pedal = !!v; if (!v) { held.forEach((f) => f(.25)); held.clear(); } }, set(v) { on = !!v; if (!on) { held.forEach((f) => f(.05)); held.clear(); } }, isOn: () => on };
}
