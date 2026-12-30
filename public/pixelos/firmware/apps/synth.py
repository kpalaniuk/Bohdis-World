# synth.py - SYNTH: play music together. Every note fits, so nothing sounds wrong.
#   Y B A X   four notes, low to high     hold L = 4 lower   hold R = 4 higher
#   LEFT/RIGHT = COLOUR (thin/fat, dull/bright)    UP/DOWN = LENGTH of the notes
#   tilt the clock = WOBBLE
#   big button 1: next sound     double tap: CLIMB on/off (hold a note, it climbs the scale)
#   big button 2: record / stop recording (8 steps, keeps looping)   double tap: wipe the loop
#   The loop has two lines. Alone? Record DRUMS, pick another sound, record on top of them.
#   START = pause, SELECT = leave (Y is a note in here!)
#   No controller plugged in? Big button 1 = a note going up, 2 = a note going down,
#   hold 1 = next sound, hold 2 = menu.
import array
import math

N, K = 256, 8                    # samples in a wave, waves in an FM table
SCALE = (0, 2, 4, 7, 9)          # major pentatonic (semitones)
FACES = ("Y", "B", "A", "X")
FACE_COLORS = (0x00D040, 0xFFD000, 0xFF2020, 0x2080FF)
BASE = (261.63, 130.81)          # player 1 starts at C4, player 2 (the bass) at C3
STEPS, SUB = 8, 8                # loop: 8 steps, each cut in 8 slots
BPM = 110
# name, kind, FM turns of the note, turns of the modulator, attack s, decay s, sustain, colour
SOUNDS = (("PULSE", "pwm", 1, 1, 0.005, 0.25, 0.7, 0x29ADFF),
          ("BELL", "fm", 2, 7, 0.0, 1.6, 0.0, 0xFFEC27),
          ("E-PIANO", "fm", 1, 1, 0.0, 1.2, 0.1, 0xFF77A8),
          ("ACID", "acid", 1, 1, 0.0, 0.3, 0.4, 0x00E436),
          ("ROBOT", "ring", 1, 1, 0.005, 0.4, 0.5, 0xFF8000),
          ("DRUMS", "drum", 1, 1, 0.0, 0.3, 0.0, 0xFFFFFF))
# the drums on Y B A X: hiss (or a tone)?, Hz, how fast it falls, how long (s)
DRUMS = ((False, 170, 0.6, 0.28), (True, 12, 0.0, 0.16), (True, 20, 0.0, 0.05), (False, 330, 0.35, 0.3))
DRUM_HZ, HISS, LOUD = 100, 2048, 1.6      # drums in a loop bend from this pitch; hiss samples; a bit louder


def semis(i):
    return 12 * (i // 5) + SCALE[i % 5]


class Player:
    """4 live notes + 1 loop note. Every synthio object is made once, then re-used."""

    def __init__(self, app, who):
        self.app, self.who = app, who
        self.sound, self.colour, self.length = (0, 5)[who], 4, 3
        self.took = (self.sound, self.colour, BASE[who])    # the loop keeps the sound it was recorded with
        s = app.s
        self.curves = [array.array("h", [0] * K) for _ in (0, 1)]    # how the colour fades: live, loop
        self.pwm = [s.LFO(rate=0.6 + 0.3 * who, scale=12) for _ in (0, 1)]
        self.arp = array.array("h", [0] * 4)
        self.bend, self.amp, self.hiss = [array.array("h", [0] * (STEPS * SUB)) for _ in (0, 1, 2)]
        loop = BPM / 60 / 4                             # turns of the loop per second
        self.lb = s.LFO(self.bend, rate=loop, scale=4, interpolate=False)
        self.la = s.LFO(self.amp, rate=loop, scale=app.level, interpolate=False)
        # drums in the loop: 0 = the sine at the start of the drum table, 16384 = the hiss after it
        self.l0 = s.LFO(self.hiss, rate=loop, scale=2 * N, interpolate=False)
        self.l1 = s.LFO(self.hiss, rate=loop, scale=2 * HISS, offset=N, interpolate=False)
        self.voices = []
        for j in range(5):
            tone = s.LFO(self.curves[j // 4], rate=1, once=True, interpolate=False, phase_offset=0.06)
            arp = s.LFO(self.arp, rate=0, scale=4, interpolate=False)
            note = s.Note(frequency=BASE[who], amplitude=app.level)
            note.bend = s.Math(s.MathOperation.SUM, app.wob, self.lb if j == 4 else arp, 0)
            self.voices.append((note, tone, arp))
        self.voices[4][0].amplitude = self.la
        self.held = [None] * 4                          # which note each button is playing
        self.setup()
        self.setup_loop()

    def setup(self):
        """Put the chosen sound and the knobs into the 4 live voices."""
        for j in range(4):
            self.dress(j, self.sound, self.colour)

    def setup_loop(self):
        self.dress(4, self.took[0], self.took[1])
        self.pitch(self.voices[4][0], 0, *self.took)

    def dress(self, j, sound, colour):
        app, s = self.app, self.app.s
        note, tone, _ = self.voices[j]
        _, kind, turns, mod, a, d, sus, _ = SOUNDS[sound]
        d = (DRUMS[j % 4][3] if kind == "drum" else d) * (0.25, 0.5, 0.75, 1, 1.5, 2.2, 3)[self.length]
        curve, pwm = self.curves[j // 4], self.pwm[j // 4]
        for i in range(K):
            left = 1 - i / (K - 1)
            curve[i] = int(colour * left + 0.5) * 1024 if kind == "fm" else int(32767 * left * left)
        if j == 4:                                      # the loop: start the colour again on every step
            note.envelope = s.Envelope(attack_time=0, decay_time=0, sustain_level=1, release_time=0.02)
            tone.once, tone.rate = False, BPM / 60 * 2
        else:
            note.envelope = s.Envelope(attack_time=a, decay_time=d, sustain_level=sus, release_time=min(d, 0.5) * 0.6)
            tone.rate = 1 / max(0.05, d)
            note.amplitude = app.level * (LOUD if kind == "drum" else 1)
        note.filter = None
        note.ring_frequency = 0
        tone.offset = 0
        note.waveform_loop_start = 0
        note.waveform_loop_end = N
        if kind == "fm":
            note.waveform = app.fm(turns, mod)
            tone.scale = 32 * N                         # lands exactly on wave 0..7
            note.waveform_loop_start = tone
            note.waveform_loop_end = s.Math(s.MathOperation.SUM, tone, N, 0)
        elif kind == "pwm":
            note.waveform = app.pulse                   # start 0 = 50% wide ... 110 = 12% thin
            pwm.offset = 14 * colour
            note.waveform_loop_start = pwm
        elif kind == "drum":
            note.waveform = app.kit
            if j == 4:
                note.waveform_loop_start, note.waveform_loop_end = self.l0, self.l1
            elif DRUMS[j][0]:
                note.waveform_loop_start, note.waveform_loop_end = N, N + HISS
        else:
            note.waveform = app.saw if kind == "acid" else app.sine
            if kind == "acid":
                tone.scale, tone.offset = 500 * colour, 250 + 60 * colour
                note.filter = s.BlockBiquad(s.FilterMode.LOW_PASS, tone, 3)
            else:
                note.ring_waveform = app.sine

    def pitch(self, note, i, sound, colour, base):
        _, kind, turns = SOUNDS[sound][:3]
        if kind == "drum":                              # colour = tighter or deeper drums
            f = DRUMS[i % 4][1] if note is not self.voices[4][0] else DRUM_HZ
            note.frequency = f * 2 ** ((colour - 4) / 6 + i // 4 / 3)
            return
        f = base * 2 ** (semis(i) / 12)
        note.frequency = f / turns
        if kind == "ring":
            note.ring_frequency = f * (0.5, 1.0, 1.5, 2.0, 2.76, 3.0, 4.2, 5.4)[colour]

    def press(self, j, i):
        app = self.app
        note, tone, arp = self.voices[j]
        self.pitch(note, i, self.sound, self.colour, BASE[self.who])
        if SOUNDS[self.sound][1] == "drum":
            for k in range(4):                          # a kick is a sine that falls
                self.arp[k] = int(-k * DRUMS[j][2] * 8192)
            arp.rate = 3
        else:
            for k, up in enumerate((0, 2, 4, 2)):
                self.arp[k] = int((semis(i + up) - semis(i)) * 8192 / 12) if app.arp_on else 0
            arp.rate = BPM / 60 if app.arp_on else 0    # 4 climbing notes per beat
        app.syn.change(release=(note,), press=(note,), retrigger=(tone, arp))
        self.held[j] = i
        app.flash(self.who, i, FACE_COLORS[j])
        if app.rec:
            app.track(self).record(i, (self.sound, self.colour, BASE[self.who]))

    def release(self, j):
        if self.held[j] is not None and self.app.syn is not None:
            self.app.syn.release(self.voices[j][0])
            self.held[j] = None

    def record(self, i, took):
        if took != self.took:                           # another sound: the whole loop gets it
            self.took = took
            for st, old in enumerate(self.app.steps[self.who]):
                if old:
                    self.write(st, old - 5)
            self.setup_loop()
        # you hear the loop about 0.1 s late, so your press belongs a bit earlier
        st = int(self.la.phase * STEPS - 0.1 * BPM / 30 + 0.5) % STEPS
        self.write(st, i)
        self.app.steps[self.who][st] = i + 5            # (0 = nothing here; the lowest note is -4)

    def write(self, st, i):
        """Put note i in one step of the loop: its pitch, how it fades, and hiss or not."""
        drum = SOUNDS[self.took[0]][1] == "drum"
        hiss, hz, fall, last = DRUMS[i % 4]
        self.la.scale = self.app.level * (LOUD if drum else 1)
        for k in range(SUB):
            at = st * SUB + k
            if drum:
                left = max(0, 1 - k * 60 / BPM / 2 / SUB / last)
                self.bend[at] = max(-32768, int((math.log(hz / DRUM_HZ) / math.log(2) + i // 4 / 3 - fall * k * 0.4) * 8192))
                self.amp[at] = int(32767 * left)
            else:
                self.bend[at] = int(semis(i) * 8192 / 12)
                self.amp[at] = int(32767 * (1 - k / SUB)) if k < SUB - 1 else 0
            self.hiss[at] = 16384 if drum and hiss else 0

    def wipe(self):
        for k in range(STEPS * SUB):
            self.amp[k] = 0
        self.app.steps[self.who] = [0] * STEPS


class App:
    TILT = True
    NAME = "SYNTH"
    COLOR = 0xFF77A8
    HELP = (("Y B A X", "NOTES"), ("HOLD L", "LOWER"), ("HOLD R", "HIGHER"), ("LEFT RIGHT", "COLOR"),
            ("UP DOWN", "LENGTH"), ("TILT", "WOBBLE"), ("TOP 1", "SOUND"), ("TOP 1 X2", "CLIMB"),
            ("TOP 2", "RECORD"), ("TOP 2 X2", "WIPE"), ("NO CONTROLLER", ""),
            ("TOP 1", "NOTE UP"), ("TOP 2", "NOTE DOWN"), ("HOLD TOP 1", "SOUND"))
    ICON = [
        "................",
        ".......aa.......",
        "..e....aa....d..",
        "..e.8..aa..b.d..",
        "..e.8.9aa9.b.d..",
        "..e.8.9aa9.b.d..",
        "....8..aa..b....",
        "................",
        "6666666666666666",
        "6770770777077076",
        "6770770777077076",
        "6770770777077076",
        "6777677767776776",
        "6777677767776776",
        "6666666666666666",
        "................",
    ]

    def start(self, ctx):
        self.syn = None
        self.rec = self.arp_on = False
        self.steps = [[0] * STEPS, [0] * STEPS]
        self.glow = [[0, 0] for _ in range(12)]          # one light bar per note
        self.last = 0                                    # who played last: button 1 changes THEIR sound
        self.walk = -1                                   # big buttons only: where the tune is
        self.changed = False
        self.fresh = True                                # nobody has played a note yet: show how
        self.msg, self.msg_until = "", 0
        self.pads = (ctx.connected(1), ctx.connected(2))
        self.players = ()
        self.level = 0.12 * ctx.sound.volume             # 10 notes share the speaker
        try:
            import synthio
        except ImportError:                              # this board has no synth inside
            return
        self.s = synthio
        self.tables = {}
        self.sine = array.array("h", [int(30000 * math.sin(6.28319 * i / N)) for i in range(N)])
        self.saw = array.array("h", [int(10000 - 20000 * i / N) for i in range(N)])
        self.pulse = array.array("h", [31000] * (N // 2) + [-16000] * (N // 2))
        x, self.kit = 1, array.array("h", self.sine)       # the drum table: one sine, then hiss
        for _ in range(HISS):
            x = x * 75 % 65537
            self.kit.append(x - 32768 if x < 65536 else 0)
        for _, kind, turns, mod, *_ in SOUNDS:           # the slow sums, before any sound plays
            if kind == "fm":
                self.fm(turns, mod)
        self.wob = synthio.LFO(rate=5.5, scale=0)
        self.players = (Player(self, 0), Player(self, 1))
        # tick, tick, tick, tick while you record (the chip keeps time, so it's exact)
        ticks = array.array("h", [32767 if k == 0 else 16000 if k % (2 * SUB) == 0 else 0 for k in range(STEPS * SUB)])
        self.tick = synthio.LFO(ticks, rate=BPM / 60 / 4, scale=0, interpolate=False)
        self.click = synthio.Note(frequency=1568, waveform=self.sine, amplitude=self.tick,
                                  envelope=self.players[0].voices[4][0].envelope)
        self.resumed(ctx)

    # ---- the speaker: we borrow it while we play, and always give it back ----
    def resumed(self, ctx):
        self.syn = ctx.sound.borrow() if self.players else None
        if self.syn is not None:
            # the loops and the tick always run, even empty: together, so they stay together
            self.syn.press([p.voices[4][0] for p in self.players] + [self.click])

    def paused(self, ctx):
        self.syn = None
        ctx.sound.give_back()
        for p in self.players:
            p.held = [None] * 4

    def stop(self, ctx):
        self.paused(ctx)
        self.players = ()

    def fm(self, turns, mod):
        """8 waves from pure to bright, one after another. Sliding through them = real FM sweeps."""
        t = self.tables.get((turns, mod))
        if t is None:
            a, b = 6.28319 * turns / N, 6.28319 * mod / N
            t = array.array("h", [int(30000 * math.sin(a * i + 0.45 * k * math.sin(b * i)))
                                  for k in range(K) for i in range(N)])
            self.tables[(turns, mod)] = t
        return t

    def flash(self, who, i, color):
        self.glow[(i + 4) % 12] = [30, color]
        self.last = who
        self.fresh = False

    def say(self, ctx, text):
        self.msg, self.msg_until = text, ctx.now + 1500

    def track(self, p):
        """Which line of the loop does p record on? Alone you get both: one for each sound."""
        other = self.players[1 - p.who]
        if self.pads[0] and self.pads[1]:
            return p
        for t in (p, other):
            if any(self.steps[t.who]) and t.took[0] == p.sound:
                return t
        return other if any(self.steps[p.who]) and not any(self.steps[other.who]) else p

    def next_sound(self):
        p = self.players[self.last]
        p.sound = (p.sound + 1) % len(SOUNDS)
        p.setup()

    def update(self, ctx, inp, dt):
        if self.syn is None:
            return "menu" if inp.any_hit() else None
        self.pads = (ctx.connected(1), ctx.connected(2))
        self.wob.scale = 0.05 * min(1, max(0, abs(inp.accel[0]) - 0.12))
        for who, pad in enumerate(inp.players):
            p = self.players[who]
            shift = (4 if pad.down("R") else 0) - (4 if pad.down("L") else 0)
            for j, b in enumerate(FACES):
                if pad.hit(b):
                    p.press(j, j + shift)
                elif pad.up(b):
                    p.release(j)
            dc = (1 if pad.rep("RIGHT") else 0) - (1 if pad.rep("LEFT") else 0)
            dl = (1 if pad.rep("UP") else 0) - (1 if pad.rep("DOWN") else 0)
            if dc or dl:
                p.colour = max(0, min(7, p.colour + dc))
                p.length = max(0, min(6, p.length + dl))
                p.setup()
                self.say(ctx, "COLOR {}".format(p.colour + 1) if dc else "LENGTH {}".format(p.length + 1))
        arc = inp.arcade
        if any(self.pads):
            if arc.double("B1"):
                self.arp_on = not self.arp_on
                self.say(ctx, "CLIMB ON" if self.arp_on else "CLIMB OFF")
            elif arc.tap("B1"):
                self.next_sound()
            if arc.double("B2"):
                self.rec = False
                for p in self.players:
                    p.wipe()
                self.say(ctx, "LOOP WIPED")
            elif arc.tap("B2"):
                self.rec = not self.rec
        else:
            self.big_buttons(arc)
        self.tick.scale = 0.6 * self.level if self.rec else 0
        ctx.led(0, 1.0 if self.arp_on or arc.down("B1") else 0.2)
        ctx.led(1, 1.0 if self.rec or arc.down("B2") else 0.2)

    def big_buttons(self, arc):
        """No controllers: 1 walks up the scale, 2 walks down."""
        p = self.players[0]
        for j, (b, d) in enumerate((("B1", 1), ("B2", -1))):
            if arc.hit(b):
                self.walk += d
                if not -4 <= self.walk <= 7:
                    self.walk -= 5 * d                   # off the end: jump back an octave
                p.press(j, self.walk)
            elif arc.up(b):
                p.release(j)
        if arc.hold_ms("B1") < 900:
            self.changed = False
        elif not self.changed:
            self.changed = True
            self.next_sound()

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.syn is None:
            g.text("NO SOUND", 32, 28, 0xFF4040, align="center")
            return
        both = self.pads[0] and self.pads[1]
        for who, p in enumerate(self.players):           # sound name + colour and length meters
            if self.pads[who] or (who == 0 and not self.pads[1]):
                name, col = SOUNDS[p.sound][0], SOUNDS[p.sound][7]
                y = 7 * who if both else 0
                g.text(name, 1, y, col)
                g.rect(33, y + 1, 2 * p.colour + 1, 3, col)
                g.rect(51, y + 1, 2 * p.length, 3, 0x808080)
        if not any(self.pads):
            g.text("1=UP", 1, 7, 0x909090)
            g.text("2=DOWN", 63, 7, 0x909090, align="right")
            g.text("HOLD 2=MENU" if (ctx.now // 2500) % 2 else "HOLD 1=SOUND", 32, 14, 0x909090, align="center")
        else:
            if ctx.sound.volume == 0:
                g.text("VOLUME IS 0", 1, 14, 0xFF4040)
            elif ctx.now < self.msg_until:
                g.text(self.msg, 1, 14, 0xFFEC27)
            elif self.rec:
                g.text("REC" if any(self.steps[0] + self.steps[1]) else "REC: PLAY!", 1, 14, 0xFF2020)
            else:
                g.text(("START=MENU", "1=SOUND", "2=RECORD")[ctx.now // 2500 % 3], 1, 14, 0x909090)
            if self.arp_on:
                for k in range(5):                       # little stairs = CLIMB is on
                    g.rect(49 + 3 * k, 18 - k, 3, 1 + k, 0xFFFFFF)
        if self.fresh and any(self.pads):                # the first screen: these four play
            g.text("PLAY A NOTE!", 32, 21, 0xFFFFFF, align="center")
            for b, c in zip(FACES, FACE_COLORS):
                x, y = {"X": (32, 28), "Y": (20, 35), "A": (44, 35), "B": (32, 42)}[b]
                g.rect(x - 4, y, 9, 9, c)
                g.text(b, x - 1, y + 2, 0)
        for n, gl in enumerate(self.glow):               # note bars that sink back
            if gl[0] > 0:
                g.rect(2 + 5 * n, 52 - gl[0], 4, gl[0], gl[1])
                gl[0] -= 2
            elif not self.fresh or not any(self.pads):
                g.rect(2 + 5 * n, 51, 4, 1, 0x303030)
        if any(self.pads):
            head = int(self.players[0].la.phase * STEPS) % STEPS
            for st in range(STEPS):
                for who in (0, 1):
                    on = self.steps[who][st]
                    c = (0x0060FF, 0xFFC000)[who] if on else (0x501010 if self.rec else 0x202020)
                    g.rect(1 + 8 * st, 54 + 3 * who, 6, 2, 0xFFFFFF if on and st == head else c)
            g.rect(1 + 8 * head, 61, 6, 2, 0xFF2020 if self.rec else 0x909090)
