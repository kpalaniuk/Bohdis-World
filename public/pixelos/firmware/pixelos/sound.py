# sound.py - beeps and little tunes that DON'T stop the game while they play.
#
#   ctx.sound.beep(880, 80)                    one note: frequency in Hz, length in ms
#   ctx.sound.tune([(523, 90), (659, 90), (784, 200)])   notes play one after another
#   (0, 100) in a tune is a rest (silence).
# Notes: C5=523 D5=587 E5=659 F5=698 G5=784 A5=880 B5=988 C6=1047
import array

RATE = 16000
ALARM_BEEPS = ((988, 150), (0, 100)) * 3 + ((0, 600),)
VOLUMES = (0, 700, 1500, 3000, 5500, 9000)   # volume setting 0..5 -> loudness


class Sound:
    def __init__(self, audio=None, volume=3):
        self.audio = audio
        self.volume = volume
        self.queue = []
        self.until = 0
        self.playing = False
        self.song = None          # the alarm song file, while it plays
        self.cache = {}
        self.now = 0
        self.log = None           # tests set a list here
        self.song_beeps = False   # alarm with no MP3: beep pattern on repeat

    def _sample(self, freq):
        key = (freq, self.volume)
        s = self.cache.get(key)
        if s is None:
            import audiocore
            n = max(4, int(RATE / freq + 0.5))
            amp = VOLUMES[self.volume]
            half = n // 2
            wave = array.array("h", [amp if i < half else -amp for i in range(n)])  # square wave = chiptune
            s = (wave, audiocore.RawSample(wave, sample_rate=RATE))
            if len(self.cache) > 30:
                self.cache = {}
            self.cache[key] = s
        return s[1]

    def beep(self, freq=880, ms=80):
        self.tune([(freq, ms)])

    def tune(self, notes):
        if self.song is not None or self.song_beeps:
            return                # never talk over the alarm
        self.queue = list(notes)
        self.until = 0
        self.update(self.now)

    def update(self, now):
        self.now = now
        if self.song is not None or now < self.until:
            return
        if not self.queue and self.song_beeps:
            self.queue = list(ALARM_BEEPS)
        if self.queue:
            freq, ms = self.queue.pop(0)
            self.until = now + ms
            if self.log is not None:
                self.log.append(("note", freq, ms, now))
            if self.audio is None:
                return
            if freq and self.volume:
                self.audio.play(self._sample(freq), loop=True)
                self.playing = True
            elif self.playing:
                self.audio.stop()
                self.playing = False
        elif self.playing:
            if self.audio is not None:
                self.audio.stop()
            self.playing = False

    def play_song(self, path):
        """Loop an MP3 (the alarm). Falls back to a beeping tune if there is no file."""
        self.stop()
        if self.log is not None:
            self.log.append(("song", path, self.now))
        if self.audio is None:
            self.song = "none"
            return
        try:
            import audiomp3
            self.song = audiomp3.MP3Decoder(open(path, "rb"))
            self.audio.play(self.song, loop=True)
        except Exception as e:  # no file / bad file: beep instead
            print("song:", e)
            self.song = None
            self.queue = list(ALARM_BEEPS)
            self.song_beeps = True

    def stop(self):
        self.queue = []
        self.until = 0
        self.song = None
        self.song_beeps = False
        if self.playing or self.audio is not None:
            if self.audio is not None:
                self.audio.stop()
            self.playing = False
        if self.log is not None:
            self.log.append(("stop", self.now))
