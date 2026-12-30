"""A copy in plain Python of CircuitPython 9.2.9's synthio (the parts we use), so the
simulator and the tests can really LISTEN: Synthesizer.get_buffer() gives the next 256
samples. Checked sample by sample against the real C code. Too slow for live sound."""
import array
import math

DUR = 256
CHANNELS = 12
waveform_max_length = 16384
_G = {"tick": 0, "rate": 0.0, "w": 0.0}
_BEND = (0, 1948, 4013, 6200, 8517, 10972, 13573, 16329, 19248, 22341, 25618, 29090, 32768)
_TRI = (0, 32767, 0, -32767)


def _val(x):
    return x._get() if isinstance(x, _Block) else float(x or 0)


def _clip(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def _scaled(x, lim):
    v = _clip(_val(x), -lim, lim) * 32768
    return int(math.floor(abs(v) + 0.5)) * (1 if v >= 0 else -1)


class _Block:
    _seen = None
    value = 0.0

    def _get(self):
        if self._seen != _G["tick"]:
            self._seen = _G["tick"]
            self.value = self._tick()
        return self.value


class LFO(_Block):
    def __init__(self, waveform=None, *, rate=1.0, scale=1.0, offset=0.0, phase_offset=0.0, once=False,
                 interpolate=True):
        self.waveform = _TRI if waveform is None else waveform
        self.rate, self.scale, self.offset, self.phase_offset = rate, scale, offset, phase_offset
        self.once, self.interpolate = once, interpolate
        self.phase = 0.0

    def retrigger(self):
        self.phase = 0.0

    def _tick(self):
        rate, off = _val(self.rate) * _G["rate"], _val(self.phase_offset)
        a = self.phase + rate + off
        if self.once:
            a = min(a, 32767 / 32768) if rate > 0 else max(a, 0.0) if rate < 0 else a
        else:
            a -= math.floor(a)
        self.phase = a - off
        w = self.waveform
        s = a * (len(w) - self.once)
        i = int(s)
        v = w[i]
        if self.interpolate:
            j = i + 1
            if j == len(w):
                j = i if self.once else 0
            v = v * (1 - (s - i)) + w[j] * (s - i)
        return v / 32768 * _val(self.scale) + _val(self.offset)


class MathOperation:
    SUM = "sum"
    PRODUCT = "product"


class Math(_Block):
    def __init__(self, operation, a, b=0.0, c=1.0):
        self.operation, self.a, self.b, self.c = operation, a, b, c

    def _tick(self):
        a, b, c = _val(self.a), _val(self.b), _val(self.c)
        return a + b + c if self.operation == "sum" else a * b * c


class Envelope:
    def __init__(self, *, attack_time=0.1, decay_time=0.05, release_time=0.2, attack_level=1.0, sustain_level=0.8):
        self.a = (attack_time, decay_time, release_time, attack_level, sustain_level)

    def steps(self, sr):
        at, dt, rt, al, sl = self.a
        top, sus = int(32767 * al), int(32767 * sl * al)

        def rate(t, d):
            n = int(t * sr + 0.5)
            return 32767 if n == 0 else min(32767, max(1, abs(d * DUR) // n))
        return top, sus, rate(at, top), rate(dt, top - sus), rate(rt, sus or top)


class FilterMode:
    LOW_PASS = "low"


class BlockBiquad:
    def __init__(self, mode, frequency, Q=0.7071067811865475, A=None):
        self.mode, self.frequency, self.Q = mode, frequency, Q

    def coefs(self):
        x = _val(self.frequency) * _G["w"] * 4 / math.pi - 1
        ev = 0.0109 * x ** 4 - 0.21798592 * x * x + 0.70708592
        od = -0.00171961 * x ** 5 + 0.05707685 * x ** 3 - 0.55535724 * x
        c, s = ev + od, ev - od
        al = s / (2 * _val(self.Q))
        k = 1 / (1 + al)
        b = (1 - c) * 0.5
        return [int(math.copysign(math.floor(abs(v * k * 32768) + 0.5), v)) for v in (-2 * c, 1 - al, b, 1 - c, b)]


class Note:
    def __init__(self, *, frequency, panning=0.0, waveform=None, waveform_loop_start=0,
                 waveform_loop_end=waveform_max_length, envelope=None, amplitude=1.0, bend=0.0, filter=None,
                 ring_frequency=0.0, ring_bend=0.0, ring_waveform=None):
        self.frequency, self.panning, self.waveform = frequency, panning, waveform
        self.waveform_loop_start, self.waveform_loop_end = waveform_loop_start, waveform_loop_end
        self.envelope, self.amplitude, self.bend, self.filter = envelope, amplitude, bend, filter
        self.ring_frequency, self.ring_bend, self.ring_waveform = ring_frequency, ring_bend, ring_waveform
        self._f = [0, 0, 0, 0]


def _bent(freq, bend):
    f = int(freq * 65536 + 0.5)
    b = _scaled(bend, 12)
    octave, b = b >> 15, (b & 0x7FFF) * 24
    semi, frac = b >> 16, b & 0xFFFF
    m = ((_BEND[semi] * (65535 - frac) + _BEND[semi + 1] * frac) >> 16) + 32768
    return (f * m) >> (15 - octave)


class Synthesizer:
    max_polyphony = CHANNELS

    def __init__(self, *, sample_rate=11025, channel_count=1, waveform=None, envelope=None):
        self.sample_rate, self.envelope = sample_rate, envelope
        self.waveform = waveform or (-32768, 32767)
        self.blocks = []
        self.ch = [None] * CHANNELS           # each: [note, level, state, accum, ring accum]
        self.dead = False

    def deinit(self):
        self.dead = True

    def _env(self, note):
        e = note.envelope or self.envelope
        return e.steps(self.sample_rate) if e else (32767, 32767, 32767, 32767, 32767)

    @staticmethod
    def _many(x):
        return (x,) if isinstance(x, Note) else tuple(x)

    def press(self, press=()):
        if self.dead:
            raise ValueError("Object has been deinitialized and can no longer be used.")
        for n in self._many(press):
            n._f = [0, 0, 0, 0]
            here = [c for c in self.ch if c and c[0] is n]
            if here:
                here[0][2] = "A"
                continue
            free = [i for i, c in enumerate(self.ch) if c is None]
            if not free:
                free = sorted([i for i, c in enumerate(self.ch) if c[2] == "R"], key=lambda i: self.ch[i][1])
            if free:
                self.ch[free[0]] = [n, 0, "A", 0, 0]
                self._step(self.ch[free[0]])

    def release(self, release=()):
        for n in self._many(release):
            for c in self.ch:
                if c and c[0] is n:
                    c[2] = "R"

    def release_all(self):
        for c in self.ch:
            if c:
                c[2] = "R"

    def change(self, release=(), press=(), retrigger=()):
        self.release(release)
        for x in (retrigger,) if isinstance(retrigger, LFO) else retrigger:
            x.retrigger()
        self.press(press)

    @property
    def pressed(self):
        return tuple([c[0] for c in self.ch if c and c[2] != "R"])

    def _step(self, c):
        top, sus, a, d, r = self._env(c[0])
        if c[2] == "A":
            c[1] = min(c[1] + a, top)
            if c[1] == top:
                c[2] = "D"
        elif c[2] == "D":
            c[1] = max(c[1] - d, sus)
            if c[1] == sus:
                c[2] = "S"
        elif c[2] == "R":
            c[1] = max(c[1] - r, 0)

    def _osc(self, wave, start, end, freq, acc):
        off, lim = start << 16, end << 16
        dds = (self.sample_rate // 2 + freq * (end - start)) // self.sample_rate
        if dds > lim // 2:
            return None, acc
        if acc > lim:
            acc = acc % lim + off
        out = []
        for _ in range(DUR):
            acc += dds
            if acc > lim:
                acc += off - lim
            i = acc >> 16
            out.append(wave[i] if i < len(wave) else 0)
        return out, acc

    def get_buffer(self):
        _G["tick"] += 1
        _G["rate"] = DUR / self.sample_rate
        _G["w"] = 2 * math.pi / self.sample_rate
        total = [0] * DUR
        for k, c in enumerate(self.ch):
            if c is None:
                continue
            if c[1] == 0:
                self.ch[k] = None
                continue
            n = c[0]
            _val(n.panning)
            loud = (c[1] * ((32768 * _scaled(n.amplitude, 32767 / 32768)) >> 15)) >> 15
            ring = _bent(n.ring_frequency, n.ring_bend) if n.ring_frequency else 0
            freq = _bent(n.frequency, n.bend)
            wave = n.waveform or self.waveform
            size = len(wave)
            start = int(_clip(_val(n.waveform_loop_start), 0, size - 1)) if n.waveform else 0
            end = int(_clip(_val(n.waveform_loop_end), start + 1, size)) if n.waveform else size
            buf, c[3] = self._osc(wave, start, end, freq, c[3])
            if buf is None:
                continue
            if ring and n.ring_waveform:
                r, c[4] = self._osc(n.ring_waveform, 0, len(n.ring_waveform), ring, c[4])
                if r:
                    buf = [int(x * y / 32768) for x, y in zip(r, buf)]
            if n.filter is not None:
                a1, a2, b0, b1, b2 = n.filter.coefs()
                x0, x1, y0, y1 = n._f
                for i, x in enumerate(buf):
                    y = (b0 * x + b1 * x0 + b2 * x1 - a1 * y0 - a2 * y1 + 16384)
                    y = ((y + 0x80000000) & 0xFFFFFFFF) - 0x80000000 >> 15     # 32 bits, like the chip
                    x1, x0, y1, y0 = x0, x, y0, y
                    buf[i] = y
                n._f = [x0, x1, y0, y1]
            for i, x in enumerate(buf):
                total[i] += (x * loud) >> 16
        for i, x in enumerate(total):                    # the "loud, but never over the top" squeeze
            if x < -28000 or x > 28000:
                m = -28000 if x < 0 else 28000
                total[i] = (((x - m) * (0xFFFFFFF // (32768 * CHANNELS - 28000))) >> 16) + m
        for c in self.ch:
            if c:
                self._step(c)
        for b in self.blocks:
            _val(b)
        return array.array("h", total)
