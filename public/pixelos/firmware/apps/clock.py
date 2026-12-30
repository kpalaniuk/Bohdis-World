# clock.py - the CLOCK app: big time, your name, night dimming, alarm + snooze.
#
#   Big button 1: tap = alarm on / off,  tap twice = SET ALARM
#   Big button 2: tap = MENU,            tap twice = brighter
#   Hold BOTH for 1 second = SET ALARM, like an old alarm clock:
#       1 = hour, 2 = minute (hold to go faster and faster), both together = done
#       controller: UP/DOWN hour, LEFT/RIGHT minute (hold = 5 at a time), L/R 10 minutes,
#       A = on/off, B = save, Y = cancel
#   Ringing:  1 (or most controller buttons) = SNOOZE 9 min,  2 (or START) = off for today
#   Snoozing: 2 = off for today
#   Controller: B / START / SELECT = menu, A = set alarm, L/R = volume, UP/DOWN = brightness,
#       LEFT/RIGHT = colour, X = help
from pixelos.font import BIG
from pixelos.gfx import scale


COLORS = (0x0060FF, 0x00E436, 0xFF2020, 0xFFA300, 0xFF77A8, 0xFFFFFF, 0x29ADFF, 0xFFEC27)


class App:
    HELP = (("TOP 1", "ALARM ON"), ("", "OR OFF"), ("TOP 1 X2", "SET IT"), ("HOLD 1+2", "SET IT"),
            ("TOP 2", "MENU"), ("TOP 2 X2", "BRIGHT"), ("WHEN IT RINGS", ""),
            ("TOP 1", "SNOOZE"), ("TOP 2", "OFF"), ("B START", "MENU"), ("A", "SET ALARM"),
            ("L R", "VOLUME"), ("UP DOWN", "BRIGHT"), ("LEFT RIGHT", "COLOR"))
    NAME = "CLOCK"
    COLOR = 0x29ADFF
    ICON = [
        "................",
        ".....777777.....",
        "...77CCCCCC77...",
        "..7CCCCCCCCCC7..",
        "..7CCCCC7CCCC7..",
        ".7CCCCCC7CCCCC7.",
        ".7CCCCCC7CCCCC7.",
        ".7CCCCCC7CCCCC7.",
        ".7CCCCCC7777CC7.",
        ".7CCCCCCCCCCCC7.",
        ".7CCCCCCCCCCCC7.",
        "..7CCCCCCCCCC7..",
        "..7CCCCCCCCCC7..",
        "...77CCCCCC77...",
        ".....777777.....",
        "................",
    ]

    def start(self, ctx):
        self.text = "--:--"
        self.rang_at = 0
        self.save_at = 0
        self.next_step = {}       # hold a button: when it steps again
        self.quiet_until = 0      # just after SNOOZE / OFF: ignore sleepy extra presses
        self.will_ring = True
        self.setting = False      # True = the SET ALARM screen (the OS leaves button 2 alone)
        self.note, self.note_until = "", 0
        self.seen = None          # what the picture on the screen shows
        self.bg = None            # a Pixel Paint picture behind the time (off unless you pick one)
        if ctx.settings.get("clock_bg"):
            from pixelos.paintbg import Background
            self.bg = Background(ctx, ctx.settings["clock_bg"])
        if ctx.os.set_alarm:
            ctx.os.set_alarm = False
            self.begin_set(ctx)

    def resumed(self, ctx):
        self.seen = None          # the pause panel was on top: draw again

    def update(self, ctx, inp, dt):
        s, alarm, arc = ctx.settings, ctx.alarm, inp.arcade
        t = ctx.t
        hour = t.tm_hour
        if s.get("hour12", True):
            hour = hour % 12 or 12
        colon = ":" if (not s.get("colon_blink", True) or t.tm_sec % 2 == 0) else " "
        self.text = "{}{}{:02d}".format(hour, colon, t.tm_min)

        if alarm.ringing:
            if self.setting:
                self.finish(ctx, self.changed(s))
            ctx.led(0, 1.0 if t.tm_sec % 2 == 0 else 0.12)
            ctx.led(1, 0)
            # only NEW presses count. A wrong guess on the controller snoozes: that's the safe one.
            # it may start in the middle of a game: 2 seconds of game buttons don't count
            self.rang_at = self.rang_at or ctx.now
            mashing = ctx.now - self.rang_at < 2000
            if ctx.now - self.rang_at < 400:
                pass                       # pressed just as it began: let it ring
            elif arc.hit("B2") or ((inp.hit("START") or inp.hit("SELECT")) and not mashing):
                alarm.off()
                self.say(ctx, "GOOD MORNING!")
            elif arc.hit("B1") or (inp.any_pad_hit() and not mashing):
                alarm.snooze(ctx.now)
            if not alarm.ringing:
                self.rang_at = 0
                self.quiet_until = ctx.now + 1500
                ctx.sound.stop()
                ctx.led(0, 0)
                arc.forget()
            return None

        # buttons light up while you hold them
        ctx.led(0, 1.0 if arc.down("B1") else 0)
        ctx.led(1, 1.0 if arc.down("B2") else 0)
        if self.setting:
            return self.set_alarm(ctx, inp)
        if ctx.now < self.quiet_until:
            return None
        if alarm.snooze_until is not None:      # snoozing: button 1 can't switch the alarm off
            if arc.hit("B2"):
                alarm.off()                     # up already: no more ringing today
                self.quiet_until = ctx.now + 1500
                self.say(ctx, "GOOD MORNING!")
                ctx.sound.tune([(523, 60), (784, 120)], "bell")
            elif inp.any_pad_hit():
                return "menu"
            return None
        if arc.down("B1") and arc.down("B2"):
            arc.forget()
            if min(arc.hold_ms("B1"), arc.hold_ms("B2")) >= 1000:
                self.begin_set(ctx)
            return None
        # one tap waits a moment, to see if a second one is coming
        if arc.double("B1") or inp.hit("A"):
            self.begin_set(ctx)
        elif arc.tap("B1"):
            s["alarm_on"] = not s.get("alarm_on")
            if not s["alarm_on"]:
                alarm.off()
            ctx.save_settings()
            self.say(ctx, "ALARM ON" if s["alarm_on"] else "ALARM OFF")
            ctx.sound.ui("on" if s["alarm_on"] else "off")
        elif arc.double("B2"):
            self.knob(ctx, "brightness", "BRIGHT", 1, 1, True)
        elif arc.tap("B2") or inp.hit("B") or inp.hit("START") or inp.hit("SELECT"):
            return "menu"
        elif inp.hit("X"):
            return "help"
        elif inp.hit("L") or inp.hit("R"):
            self.knob(ctx, "volume", "VOLUME", 1 if inp.hit("R") else -1, 0)
            ctx.sound.volume = s["volume"]
            ctx.sound.ui("select")
        elif inp.hit("UP") or inp.hit("DOWN"):
            self.knob(ctx, "brightness", "BRIGHT", 1 if inp.hit("UP") else -1, 1)
        elif inp.hit("LEFT") or inp.hit("RIGHT"):
            c = s.get("digit_color", COLORS[0])
            i = COLORS.index(c) if c in COLORS else 0
            s["digit_color"] = COLORS[(i + (1 if inp.hit("RIGHT") else -1)) % len(COLORS)]
            self.save_at = ctx.now + 2000
            ctx.sound.ui("change")
        if self.save_at and ctx.now >= self.save_at:
            self.save_at = 0
            ctx.save_settings()
        return None

    def stop(self, ctx):
        if self.setting:
            self.finish(ctx, self.changed(ctx.settings))
        elif self.save_at:
            ctx.save_settings()

    def knob(self, ctx, key, name, d, low, wrap=False):
        """Volume and brightness, right from the clock."""
        v = ctx.settings.get(key, 3) + d
        if wrap and v > 5:
            v = low
        v = ctx.settings[key] = max(low, min(5, v))
        self.say(ctx, "{} {}".format(name, v))
        self.save_at = ctx.now + 2000

    def begin_set(self, ctx):
        s = ctx.settings
        self.setting = True
        self.wait_up = True       # let go first
        self.old = self.before = (s.get("alarm_hour", 7), s.get("alarm_min", 0))
        self.will_ring = True
        self.touched, self.next_step = ctx.now, {}
        ctx.sound.ui("select")

    def say(self, ctx, text):
        self.note, self.note_until = text, ctx.now + 2000

    def changed(self, s):
        return (s.get("alarm_hour", 7), s.get("alarm_min", 0)) != self.old

    def finish(self, ctx, keep):
        s = ctx.settings
        if keep:
            s["alarm_on"] = self.will_ring
            if not self.will_ring:
                ctx.alarm.off()
        else:
            s["alarm_hour"], s["alarm_min"] = self.old
        ctx.save_settings()
        self.setting = False
        ctx.inputs.arcade.consume()     # still holding them? that doesn't count again
        self.say(ctx, ("ALARM SET" if self.will_ring else "ALARM OFF") if keep else "NO CHANGE")

    def set_alarm(self, ctx, inp):
        s, arc = ctx.settings, inp.arcade
        b1, b2 = arc.down("B1"), arc.down("B2")
        if self.wait_up:
            self.wait_up = b1 or b2
            self.touched = ctx.now
            return
        dh = dm = 0
        first = "B1" if arc.hit("B2") else "B2"
        if b1 and b2 and not arc.hit(first) and arc.hold_ms(first) < 500:
            s["alarm_hour"], s["alarm_min"] = self.before   # the first of the two moved the time a step: undo that
        if (b1 and b2) or inp.hit("B") or inp.hit("START"):
            self.finish(ctx, True)
            ctx.sound.tune([(1047, 60), (1319, 60), (1568, 140)], "bell")
            return
        if inp.hit("Y") or inp.hit("SELECT"):
            self.finish(ctx, False)
            ctx.sound.ui("back")
            return
        if inp.hit("X"):
            return "help"
        if inp.hit("A"):
            self.will_ring = not self.will_ring
            self.touched = ctx.now
            ctx.sound.ui("on" if self.will_ring else "off")
        # every press counts at once. Hold = faster and faster: minutes go one by one,
        # then after a second they jump 5 at a time (all 60 in under 3 seconds)
        for b in ("B1", "B2"):
            step = 0
            if arc.hit(b):
                step = 1
                self.next_step[b] = ctx.now + 400
                self.before = (s.get("alarm_hour", 7), s.get("alarm_min", 0))
            elif arc.down(b) and b in self.next_step:
                jump = b == "B2" and arc.hold_ms(b) >= 1000
                gap = 130 if b == "B1" else (150 if jump else 90)
                while ctx.now >= self.next_step[b] and step < 2:
                    step += 1
                    self.next_step[b] += gap
                if self.next_step[b] < ctx.now:
                    self.next_step[b] = ctx.now
                if jump and step:
                    step = 5 * step - s.get("alarm_min", 0) % 5
            if b == "B1":
                dh += step
            else:
                dm += step
        dh += int(inp.rep("UP")) - int(inp.rep("DOWN"))
        for pad in inp.players:             # the controller: also 5 at a time after a second
            for b, d in (("RIGHT", 1), ("LEFT", -1)):
                if pad.rep(b):
                    m = s.get("alarm_min", 0) * d % 5
                    dm += d * (5 - m if pad.hold_ms(b) >= 1000 else 1)
        dm += 10 * (int(inp.rep("R")) - int(inp.rep("L")))
        if dh or dm:
            s["alarm_hour"] = (s.get("alarm_hour", 7) + dh) % 24
            s["alarm_min"] = (s.get("alarm_min", 0) + dm) % 60
            ctx.sound.ui("tick")
        if dh or dm or b1 or b2:
            self.touched = ctx.now
        elif ctx.now - self.touched > 20000:
            self.finish(ctx, self.changed(s))   # walked away: a new time counts, a peek doesn't

    def draw_set(self, ctx):
        g, s = ctx.gfx, ctx.settings
        h = s.get("alarm_hour", 7)
        g.text("SET ALARM", 32, 3, 0xFFEC27, align="center")
        text = "{}:{:02d}".format(h % 12 or 12, s.get("alarm_min", 0))
        g.text(text, 32 - g.text_width(text, BIG, 2) // 2, 15, 0xFF8000, font=BIG, scale=2)
        g.text("AM" if h < 12 else "PM", 20, 34, 0xFFFFFF, align="center")
        g.text("ON" if self.will_ring else "OFF", 44, 34, 0x00E436 if self.will_ring else 0xFF3030, align="center")
        g.text("1=HOUR", 1, 46, 0x909090)
        g.text("2=MIN", 63, 46, 0x909090, align="right")
        if (ctx.connected(1) or ctx.connected(2)) and (ctx.now // 3000) % 2:
            g.text("B=SAVE", 1, 56, 0x909090)
            g.text("Y=CANCEL", 63, 56, 0x909090, align="right")
        else:
            g.text("BOTH=DONE", 32, 56, 0x909090, align="center")

    @staticmethod
    def steady(g):
        """A quiet grey without the panel's shortest light pulse (1, 3 and 5 steps have it, and it
        shakes): 4 steps by day, 2 when it is dim."""
        return 0xC0C0C0 if g.level > 0.27 else 0x707070

    def draw(self, ctx):
        g, s = ctx.gfx, ctx.settings
        if self.setting:
            self.seen = None
            g.clear()
            self.draw_set(ctx)
            return
        # Draw only when something changed: a quiet board keeps the picture steady.
        a, now = ctx.alarm, ctx.now
        see = (self.text, ctx.t and ctx.t.tm_hour, a.ringing and now // 250 % 2, a.ringing,
               a.snooze_until and (a.snooze_until - now) // 60000,
               now < self.note_until and self.note, g.n, g.level,
               [s.get(k) for k in ("digit_color", "name_color", "name", "hour12", "alarm_on", "alarm_hour", "alarm_min")])
        if see == self.seen:
            return
        self.seen = see
        g.clear()
        grey = self.steady(g)
        if self.bg and self.bg.px and not ctx.alarm.ringing:
            g = self.bg.under(g)
        digit = s.get("digit_color", 0x0060FF)
        text = self.text.replace(" ", ":")
        sc = 3 if g.text_width(text, BIG, 3) <= 62 else 2
        y = 9 if sc == 3 else 12
        if ctx.alarm.ringing and (ctx.now // 250) % 2:
            digit = 0xFF3000
        x = 32 - g.text_width(text, BIG, sc) // 2
        if s.get("hour12", True) and ctx.t is not None:
            g.text("AM" if ctx.t.tm_hour < 12 else "PM", 63, 1, grey, align="right")
        g.text(text, x, y, digit, font=BIG, scale=sc)
        if " " in self.text:           # blink: dim the colon (the digits don't move)
            cx = x + g.text_width(text.split(":")[0], BIG, sc) + sc
            g.rect(cx, y, sc, 7 * sc, 0)
            g.rect(cx, y + 2 * sc, sc, sc, scale(digit, 0.3))
            g.rect(cx, y + 4 * sc, sc, sc, scale(digit, 0.3))
        if ctx.alarm.ringing:
            g.text("WAKE UP!", 32, 37, 0xFF8000, align="center")
            g.text("1=SNOOZE", 1, 58, grey)
            g.text("2=OFF", 63, 58, grey, align="right")
        else:
            g.rect(14, 36, 36, 1, grey & 0x0000FF)
            g.text(s.get("name", "")[:10], 32, 44, s.get("name_color", 0xFF8000), font=BIG, align="center")
            if ctx.now < self.note_until:
                g.text(self.note, 32, 58, 0xFFEC27, align="center")
            elif ctx.alarm.snooze_until is not None:
                m = (max(0, ctx.alarm.snooze_until - ctx.now) + 59999) // 60000
                g.text("SNOOZE {}M".format(m), 1, 58, grey)
                g.text("2=OFF", 63, 58, grey, align="right")
            elif s.get("alarm_on"):
                h, m = s.get("alarm_hour", 7), s.get("alarm_min", 0)
                if s.get("hour12", True):
                    when = "{}:{:02d} {}".format(h % 12 or 12, m, "AM" if h < 12 else "PM")
                else:
                    when = "{}:{:02d}".format(h, m)
                g.text("ALARM " + when, 32, 58, grey, align="center")
