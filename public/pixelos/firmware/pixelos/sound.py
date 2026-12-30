# sound.py - real synth sounds that DON'T stop the game while they play.
#
#   ctx.sound.beep(880, 80)                    one note: frequency in Hz, length in ms
#   ctx.sound.tune([(523, 90), (659, 90), (784, 200)])   notes play one after another
#   (0, 100) in a tune is a rest (silence).
#   ctx.sound.ui("select")                     a ready-made sound (names: see UI below)
#   ctx.sound.ui("change", 5)                  the same sound, 5 semitones higher
# Notes: C5=523 D5=587 E5=659 F5=698 G5=784 A5=880 B5=988 C6=1047
#
# How it works: a whole tune becomes ONE synthio note. Little lists (LFOs) tell the chip the
# pitch, loudness and brightness every 8 ms, so the timing stays perfect when a frame is slow.
# If synthio is missing or breaks, we go back to the old square-wave beeps.
import array
import math

RATE = 32000                     # 256 samples (one synthio step) = exactly 8 ms
SLOT = 8
OLD_RATE = 16000
ALARM_BEEPS = ((988, 150), (0, 100)) * 3 + ((0, 600),)
VOLUMES = (0, 700, 1500, 3000, 5500, 9000)            # old square wave, volume 0..5
LEVELS = (0, 0.14, 0.28, 0.5, 0.75, 1.0)              # synth, volume 0..5
ALARM_VOLUME = 5                 # the alarm is always this loud, whatever the volume
TAIL_MS = 130                    # the speaker runs up to 96 ms behind us

# name: (voice, [(Hz, ms)...], fade 0..1 = how much each note dies away, loudness)
UI = {
    "move":   ("soft", ((880, 32),), 1.0, 0.55),
    "select": ("bell", ((784, 48), (1175, 120)), 0.95, 0.8),
    "back":   ("soft", ((784, 48), (523, 88)), 0.9, 0.8),
    "change": ("pulse", ((988, 40),), 0.9, 0.7),
    "error":  ("buzz", ((330, 80), (0, 32), (311, 144)), 0.5, 1.0),
    "start":  ("pulse", ((523, 64), (659, 64), (784, 64), (1047, 200)), 0.7, 0.9),
    "score":  ("bell", ((1047, 56), (1568, 176)), 0.95, 0.9),
    "crash":  ("noise", ((16, 64), (9, 120), (5, 240)), 0.7, 1.0),
    "win":    ("bell", ((523, 96), (659, 96), (784, 96), (1047, 160), (784, 80), (1047, 480)), 0.85, 1.0),
    "lose":   ("buzz", ((392, 160), (370, 160), (349, 160), (330, 400)), 0.5, 1.0),
    "save":   ("bell", ((659, 64), (988, 64), (1319, 200)), 0.95, 0.8),
    "tick":   ("soft", ((1568, 16),), 1.0, 0.45),
    "pause":  ("soft", ((659, 48), (494, 80)), 0.9, 0.8),
    "on":     ("pulse", ((784, 40), (1047, 72)), 0.8, 0.7),
    "off":    ("pulse", ((1047, 40), (523, 88)), 0.8, 0.7),
}
CHIME = ("alarm", ((1047, 120), (1319, 120), (1568, 120), (2093, 240), (0, 120),
                   (1568, 120), (2093, 240), (0, 480)), 0.5, 1.0)


class Synth:
    """The synthio half. Anything that goes wrong in here makes Sound use the old beeps."""
    N = 256          # samples in one wave
    K = 8            # FM: 8 waves, from pure to bright, one after another in memory

    def __init__(self, audio):
        import synthio
        self.s = synthio
        self.audio = audio
        self.syn = synthio.Synthesizer(sample_rate=RATE)
        self.env = synthio.Envelope(attack_time=0, decay_time=0, release_time=0.01, sustain_level=1.0)
        n = self.N
        self.wave = {
            "soft": array.array("h", [int(26000 * (math.sin(6.28319 * i / n) + 0.2 * math.sin(12.56637 * i / n)
                                                  + 0.06 * math.sin(18.84956 * i / n))) for i in range(n)]),
            # high half then low half: sliding the loop start makes the pulse thinner = PWM
            "pulse": array.array("h", [31000] * (n // 2) + [-16000] * (n // 2)),
            "saw": array.array("h", [int(20000 - 40000 * i / n) for i in range(n)]),   # not full: the filter needs room
        }
        # 2 turns of the note + 7 turns of the modulator = FM ratio 3.5 (a bell)
        self.wave["bell"] = array.array("h", [
            int(31000 * math.sin(12.56637 * i / n + 0.32 * k * math.sin(43.9823 * i / n)))
            for k in range(self.K) for i in range(n)])
        x, noise = 1, array.array("h", [0] * 2048)
        for i in range(2048):
            x = (x * 75 + 74) % 65537
            noise[i] = (x & 0xFFFF) - 32768
        self.wave["noise"] = noise
        self.cache = {}

    def _lfo(self, data, scale, loop, step):
        n = len(data)
        turns = n if loop else n - 1
        return self.s.LFO(data, rate=1000 / (SLOT * step * turns), scale=scale, once=not loop,
                          interpolate=False, phase_offset=0.5 / turns)

    def make(self, voice, notes, fade, loop=False):
        """Turn a list of notes into one synthio Note + the LFOs that play it."""
        s, n = self.s, self.N
        total = sum([ms for _, ms in notes])
        step = 1 + total // (SLOT * 500)             # very long tune: coarser steps, not more memory
        base = 0
        for f, _ in notes:
            if f:
                base = f
                break
        if not base:
            return None
        bend, amp, bright = array.array("h", [0]), array.array("h", [0]), array.array("h", [0])
        t = 0
        for f, ms in notes:
            a = int(t / (SLOT * step) + 0.5)
            t += ms
            m = max(1, int(t / (SLOT * step) + 0.5) - a)
            b = int(math.log(f / base) / math.log(2) * 8192) if f else bend[-1]
            for j in range(m):
                left = 1 - j / m
                bend.append(b)
                amp.append(int(32767 * (1 - fade + fade * left * left)) if f else 0)
                bright.append(int(self.K * 0.99 * left * left) * 1024 if voice == "bell" else int(32767 * left))
        if loop:                                       # a loop has no "slot 0" to skip
            bend, amp, bright = bend[1:], amp[1:], bright[1:]
        else:
            for _ in (0, 1):                           # a "once" LFO stops one short of the last value
                bend.append(bend[-1])
                amp.append(0)
                bright.append(0)
        bend[0], amp[0] = (bend[0], amp[0]) if loop else (bend[1], 0)
        lb, la = self._lfo(bend, 4, loop, step), self._lfo(amp, 1, loop, step)
        lfos = [lb, la]
        note = s.Note(frequency=base, envelope=self.env, bend=lb, amplitude=la)
        if voice == "bell":
            lf = self._lfo(bright, 32 * n, loop, step)             # which of the 8 waves: 0, 256, 512...
            note.waveform = self.wave["bell"]
            note.waveform_loop_start = lf
            note.waveform_loop_end = s.Math(s.MathOperation.SUM, lf, n, 0)
            note.frequency = base / 2
            base = base / 2
            lfos.append(lf)
        elif voice in ("pulse", "alarm"):
            note.waveform = self.wave["pulse"]
            lf = s.LFO(rate=2.5, scale=n * 0.18, offset=n * 0.2)   # duty swings between 48% and 19%
            note.waveform_loop_start = lf
            lfos.append(lf)
        elif voice == "buzz":
            note.waveform = self.wave["saw"]
            lf = self._lfo(bright, 2200, loop, step)
            lf.offset = 900
            note.filter = s.BlockBiquad(s.FilterMode.LOW_PASS, lf, 1.6)   # Q over 4 can overflow: loud cracks
            lfos.append(lf)
        else:
            note.waveform = self.wave.get(voice, self.wave["soft"])
        return note, lfos, la, base, total

    def play(self, key, voice, notes, fade, level, shift=0, loop=False):
        """Start now. Returns how long it lasts in ms."""
        made = self.cache.get(key)
        if made is None:
            if len(self.cache) > 20:
                self.cache = {}
            made = self.make(voice, notes, fade, loop)
            if made is None:
                return 0
            self.cache[key] = made
        note, lfos, la, base, total = made
        self.syn.release_all()
        la.scale = level
        note.frequency = base * 2 ** (shift / 12) if shift else base
        self.syn.change(press=(note,), retrigger=[x for x in lfos])
        self.audio.play(self.syn, loop=True)          # (re)start: the first note is heard at once
        return total


class Sound:
    def __init__(self, audio=None, volume=3):
        self.audio = audio
        self.volume = volume
        self.queue = []
        self.until = 0
        self.playing = False
        self.song = None          # the alarm song file, while it plays
        self.file = None
        self.cache = {}
        self.now = 0
        self.log = None           # tests set a list here
        self.song_beeps = False   # alarm with no MP3: chime on repeat
        self.borrowed = None      # a synth app is using the speaker
        self.syn = None
        if audio is not None:
            try:
                self.syn = Synth(audio)
            except Exception as e:                    # no synthio here: old beeps
                print("synth off:", e)

    # ---- the synth, with a safety net ----
    def _synth(self, *args, **kw):
        if self.syn is None:
            return False
        try:
            self.syn.play(*args, **kw)
            self.playing = True
            return True
        except Exception as e:
            print("synth broke:", e)
            self.syn = None
            return False

    def _sample(self, freq, volume):
        key = (freq, volume)
        s = self.cache.get(key)
        if s is None:
            import audiocore
            n = max(4, int(OLD_RATE / freq + 0.5))
            amp = VOLUMES[volume]
            half = n // 2
            wave = array.array("h", [amp if i < half else -amp for i in range(n)])
            s = (wave, audiocore.RawSample(wave, sample_rate=OLD_RATE))
            if len(self.cache) > 30:
                self.cache = {}
            self.cache[key] = s
        return s[1]

    # ---- what apps use ----
    def beep(self, freq=880, ms=80):
        self.tune([(freq, ms)])

    def tune(self, notes, voice="pulse"):
        notes = tuple([tuple(x) for x in notes])
        self._start((voice, notes), voice, notes, 0.6, 0.9, 0)

    def ui(self, name, shift=0):
        voice, notes, fade, loud = UI.get(name) or UI["move"]
        self._start(name, voice, notes, fade, loud, shift)

    def _start(self, key, voice, notes, fade, loud, shift):
        if self.song is not None or self.song_beeps or self.borrowed is not None:
            return                # never talk over the alarm (or over your own synth playing)
        self.queue = list(notes)
        self.until = 0
        self.by_synth = False
        if self.audio is not None and self.volume:
            self.by_synth = self._synth(key, voice, notes, fade, loud * LEVELS[self.volume], shift)
        self.update(self.now)

    by_synth = False

    def update(self, now):
        self.now = now
        if self.song_beeps and self.by_synth and not self.audio.playing:
            print("chime stopped: beeps")         # the alarm is NEVER silent
            self.by_synth, self.queue, self.until = False, [], 0
        if self.song is not None:
            # watchdog: a song that stopped by itself (bad file) becomes the chime
            if self.song != "none" and self.audio is not None and not self.audio.playing:
                print("song stopped: chime")
                self._chime()
            return
        if now < self.until:
            return
        if not self.queue and self.song_beeps:
            self.queue = list(ALARM_BEEPS)
        if self.queue:
            freq, ms = self.queue.pop(0)
            self.until = now + ms
            if self.by_synth and not self.queue:
                self.until += TAIL_MS             # let the last note reach the speaker
            if self.log is not None:
                self.log.append(("note", freq, ms, now))
            if self.audio is None or self.by_synth:
                return                            # the synth already has the whole tune
            vol = ALARM_VOLUME if self.song_beeps else self.volume
            try:
                if freq and vol:
                    if freq < 60:                 # a "noise" note: the old way can't
                        freq = freq * 12
                    self.audio.play(self._sample(freq, vol), loop=True)
                    self.playing = True
                elif self.playing:
                    self.audio.stop()
                    self.playing = False
            except Exception as e:                # a beep must never stop the clock
                print("beep:", e)
        elif self.playing:
            if self.audio is not None:
                self.audio.stop()                 # quiet = no work for the chip
            self.playing = False

    # ---- the alarm ----
    def play_song(self, path):
        """Loop an MP3 (the alarm). No file, or a bad one: a loud chime instead."""
        self.stop()
        if self.log is not None:
            self.log.append(("song", path, self.now))
        if self.audio is None:
            self.song = "none"
            return
        try:
            import audiomp3
            self.file = open(path, "rb")
            self.song = audiomp3.MP3Decoder(self.file)
            self.audio.play(self.song, loop=True)
        except Exception as e:
            print("song:", e)
            self._chime()

    def _chime(self):
        self._close_song()
        self.song_beeps = True
        self.queue = []
        self.until = 0
        # loop=True: the chip repeats it by itself, even if the program is stuck
        self.by_synth = self._synth("chime", *CHIME[:3], level=1.0, loop=True)

    def _close_song(self):
        for x in (self.song, self.file):
            try:
                if x is not None and x != "none":
                    (x.close if x is self.file else x.deinit)()
            except Exception:
                pass
        self.song = self.file = None

    # ---- a synth app takes the speaker: syn = ctx.sound.borrow(); ctx.sound.give_back() ----
    def borrow(self, rate=44100):
        """A synthio.Synthesizer of your own, already playing. None = no synth / alarm on."""
        if self.audio is None or self.syn is None or self.song is not None or self.song_beeps:
            return None
        try:
            import synthio
            self.stop()
            self.borrowed = synthio.Synthesizer(sample_rate=rate)
            self.audio.play(self.borrowed, loop=True)
        except Exception as e:
            print("borrow:", e)
            self.borrowed = None
        return self.borrowed

    def give_back(self):
        if self.borrowed is not None:
            self.stop()

    def stop(self):
        self.queue = []
        self.until = 0
        self.by_synth = False
        self.song_beeps = False
        if self.audio is not None:
            self.audio.stop()                     # first silence, then tidy up
        self.playing = False
        self._close_song()
        if self.borrowed is not None:
            self.borrowed.deinit()
            self.borrowed = None
        if self.log is not None:
            self.log.append(("stop", self.now))
