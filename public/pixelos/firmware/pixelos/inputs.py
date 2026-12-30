# inputs.py - one place to ask "what buttons are pressed?"
#
#   inp.p1, inp.p2   controllers: UP DOWN LEFT RIGHT A B X Y L R START SELECT
#   inp.arcade       the two big green buttons: B1 (snooze) and B2 (off / mode)
#   inp.tilt         tilt the clock like a button: LEFT RIGHT UP DOWN
#   inp.accel        raw tilt (x, y, z) in g
#
# Every pad has:
#   pad.down("A")     held right now
#   pad.hit("A")      pressed THIS frame (an "edge")
#   pad.up("A")       let go this frame
#   pad.rep("LEFT")   pressed this frame, then again every 0.11 s while held (key repeat)
#   pad.hold_ms("B2") how long it has been held
#   pad.double("B1")  tapped twice quickly (true on the second press)
#   pad.tap("B1")     tapped ONCE: true a moment later, when no second tap came
# inp.hit("A") / inp.rep("LEFT") / inp.down("A") check BOTH controllers (good for menus).

REPEAT_DELAY = 350
REPEAT_RATE = 110
DOUBLE_MS = 380    # the second tap must come this fast
TAP_MAX = 600      # held longer than this = not a tap
TILT_ON = 0.45     # g needed to count as a tilt "press"
TILT_OFF = 0.30


class Pad:
    def __init__(self, name):
        self.name = name
        self.held = set()
        self.hits = set()
        self.ups = set()
        self.reps = set()
        self.eaten = set()
        self.down_at = {}
        self.next_rep = {}
        self.now = 0
        self.connected = False
        self.let_go = {}      # tapped once, waiting for a second tap
        self.taps = set()
        self.doubles = set()
        self.second = set()
        self.chord_at = None  # START and SELECT both down since...

    def feed(self, now, raw):
        # buttons swallowed by consume() stay invisible until they are let go
        if "START" in raw and "SELECT" in raw:
            if self.chord_at is None:
                self.chord_at = now
        else:
            self.chord_at = None
        self.eaten = self.eaten & raw
        held = raw - self.eaten
        self.now = now
        self.hits = held - self.held
        self.ups = self.held - held
        self.reps = set(self.hits)
        self.taps = set()
        self.doubles = set()
        for b in self.hits:
            if b in self.let_go:
                del self.let_go[b]
                self.doubles.add(b)
                self.second.add(b)
        for b in self.ups:
            if b in self.second:
                self.second.discard(b)
            elif now - self.down_at.get(b, 0) < TAP_MAX:
                self.let_go[b] = now
        for b in list(self.let_go):
            if now - self.let_go[b] > DOUBLE_MS:
                del self.let_go[b]
                self.taps.add(b)
        for b in self.hits:
            self.down_at[b] = now
            self.next_rep[b] = now + REPEAT_DELAY
        for b in held:
            if b not in self.hits and now >= self.next_rep.get(b, now + 1):
                self.reps.add(b)
                self.next_rep[b] = now + REPEAT_RATE
        self.held = held

    def consume(self):
        self.eaten = self.eaten | self.held
        self.held = set()
        self.hits = set()
        self.reps = set()
        self.forget()

    def forget(self):
        """Not a tap after all (both buttons were held, say)."""
        self.let_go = {}
        self.taps = set()
        self.doubles = set()
        self.second = set(self.held)

    def tap(self, b):
        return b in self.taps

    def double(self, b):
        return b in self.doubles

    def down(self, b):
        return b in self.held

    def hit(self, b):
        return b in self.hits

    def up(self, b):
        return b in self.ups

    def rep(self, b):
        return b in self.reps

    def hold_ms(self, b):
        return self.now - self.down_at[b] if b in self.held else 0

    def any_hit(self):
        return len(self.hits) > 0


class Inputs:
    def __init__(self):
        self.p1 = Pad("P1")
        self.p2 = Pad("P2")
        self.arcade = Pad("ARCADE")
        self.tilt = Pad("TILT")
        self.players = (self.p1, self.p2)
        self.accel = (0.0, 0.0, 1.0)
        self.now = 0

    def feed(self, now, p1=None, p2=None, arcade=None, accel=None):
        self.now = now
        self.p1.feed(now, p1 or set())
        self.p2.feed(now, p2 or set())
        self.arcade.feed(now, arcade or set())
        if accel is not None:
            self.accel = accel
        x, y = self.accel[0], self.accel[1]
        t = set()
        for name, v, sign in (("RIGHT", x, 1), ("LEFT", x, -1), ("DOWN", y, 1), ("UP", y, -1)):
            limit = TILT_OFF if name in self.tilt.held else TILT_ON
            if v * sign > limit:
                t.add(name)
        self.tilt.feed(now, t)

    def hit(self, b):
        return self.p1.hit(b) or self.p2.hit(b)

    def rep(self, b):
        return self.p1.rep(b) or self.p2.rep(b)

    def down(self, b):
        return self.p1.down(b) or self.p2.down(b)

    def any_hit(self):
        """Any controller or arcade button pressed this frame."""
        return self.p1.any_hit() or self.p2.any_hit() or self.arcade.any_hit()

    def any_pad_hit(self):
        return self.p1.any_hit() or self.p2.any_hit()

    def consume_all(self):
        for p in (self.p1, self.p2, self.arcade, self.tilt):
            p.consume()

    def exit_chord(self):
        """The universal 'go back to the menu': hold START+SELECT 1 s on a
        controller, or hold arcade button 2 for 2 s."""
        for p in self.players:
            if p.chord_at is not None and self.now - p.chord_at >= 1000:
                return True
        return self.arcade.hold_ms("B2") >= 2000
