// Turns PixelOS's synthio into sound, off the main thread.
// webfakes.py sends, for every 256-sample step of the clock's synth, a list of voices (see
// synth_step there): this file plays them, one after another, at the browser's own sample rate.
const FIELDS = 11;
const STEP = 256;

class PixelSynth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.waves = new Map();
    this.reset();
    this.port.onmessage = ({ data }) => {
      if (data.wave) this.waves.set(data.id, data.wave);
      else if (data.stop) this.reset(true);
      else if (data.nums) this.add(data.rate, data.nums);
    };
  }

  reset(keepVoices = false) {
    this.queue = [];
    this.left = 0;             // samples left in the step that plays now
    this.waiting = true;
    this.target = null;
    if (!keepVoices) this.voices = new Map();
    else for (const v of this.voices.values()) v.goal = 0;     // fade out in a blink: no click
  }

  add(rate, nums) {
    let i = 0;
    while (i < nums.length) {
      const count = nums[i++];
      const voices = [];
      for (let n = 0; n < count; n++, i += FIELDS) voices.push(nums.subarray(i, i + FIELDS));
      this.queue.push({ rate, voices });
    }
    const most = Math.ceil((0.25 * rate) / STEP);        // never more than 1/4 second behind
    if (this.queue.length > most) this.queue.splice(0, this.queue.length - most);
  }

  next() {
    const step = this.queue.shift();
    if (!step) {                                         // ran dry: silence until there's a bit again
      this.waiting = true;
      for (const v of this.voices.values()) v.goal = 0;
      return;
    }
    this.left += (STEP / step.rate) * sampleRate;
    for (const v of this.voices.values()) v.seen = false;
    for (const f of step.voices) {
      const [k, press, wave, start, end, hz, gain, ring, ringHz, cut, q] = f;
      let v = this.voices.get(k);
      if (!v) { v = { gain: 0, pos: 0, ringPos: 0, x1: 0, x2: 0, y1: 0, y2: 0 }; this.voices.set(k, v); }
      if (v.press !== press) { v.press = press; v.pos = 0; v.ringPos = 0; v.x1 = v.x2 = v.y1 = v.y2 = 0; }
      v.seen = true;
      v.goal = gain;
      v.wave = this.waves.get(wave);
      v.start = start;
      v.end = end;
      v.inc = (hz * (end - start)) / sampleRate;
      v.ring = ring >= 0 ? this.waves.get(ring) : null;
      v.ringInc = v.ring ? (ringHz * v.ring.length) / sampleRate : 0;
      v.filter = cut > 0;
      if (v.filter) {
        const w = (2 * Math.PI * Math.min(cut, sampleRate * 0.45)) / sampleRate;
        const alpha = Math.sin(w) / (2 * q);
        const c = Math.cos(w);
        const a0 = 1 + alpha;
        v.b0 = (1 - c) / 2 / a0;
        v.b1 = (1 - c) / a0;
        v.a1 = (-2 * c) / a0;
        v.a2 = (1 - alpha) / a0;
      }
    }
    for (const [k, v] of this.voices) if (!v.seen) { v.goal = 0; if (v.gain < 0.0005) this.voices.delete(k); }
  }

  process(_, outputs) {
    const out = outputs[0][0];
    if (this.waiting && this.queue.length >= 3) { this.waiting = false; this.left = 0; }
    const glide = 1 - Math.exp(-1 / (0.0015 * sampleRate));
    for (let i = 0; i < out.length; i++) {
      if (!this.waiting && this.left <= 0) this.next();
      this.left -= 1;
      let sum = 0;
      for (const v of this.voices.values()) {
        v.gain += (v.goal - v.gain) * glide;
        if (!v.wave || v.gain < 0.0001) continue;
        const size = v.end - v.start;
        v.pos += v.inc;
        if (v.pos >= v.end) v.pos = v.start + ((v.pos - v.start) % size);
        else if (v.pos < v.start) v.pos = v.start;
        let x = (v.wave[Math.floor(v.pos)] || 0) / 32768;
        if (v.ring) {
          v.ringPos = (v.ringPos + v.ringInc) % v.ring.length;
          x *= v.ring[Math.floor(v.ringPos)] / 32768;
        }
        if (v.filter) {
          const y = v.b0 * (x + v.x2) + v.b1 * v.x1 - v.a1 * v.y1 - v.a2 * v.y2;
          v.x2 = v.x1; v.x1 = x; v.y2 = v.y1; v.y1 = y;
          x = y;
        }
        sum += x * v.gain;
      }
      out[i] = Math.tanh(sum * 0.35);
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}

registerProcessor('pixel-synth', PixelSynth);
