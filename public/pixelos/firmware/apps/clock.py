# clock.py - the CLOCK app: big time, your name, night dimming, alarm + snooze.
#
#   Alarm ringing:  arcade button 1 (or A) = SNOOZE 9 min,  arcade button 2 (or B / START) = OFF
#   Not ringing:    any controller button = MENU,  tap arcade button 2 = MENU
#   The arcade buttons light up while you hold them.
from pixelos.font import BIG
from pixelos.gfx import scale


class App:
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
        self.b2_fresh = False     # arcade button 2 went down while the alarm was quiet

    def update(self, ctx, inp, dt):
        s, alarm, arc = ctx.settings, ctx.alarm, inp.arcade
        t = ctx.t
        hour = t.tm_hour
        if s.get("hour12", True):
            hour = hour % 12 or 12
        colon = ":" if (not s.get("colon_blink", True) or t.tm_sec % 2 == 0) else " "
        self.text = "{}{}{:02d}".format(hour, colon, t.tm_min)

        if alarm.ringing:
            ctx.led(0, 1.0 if t.tm_sec % 2 == 0 else 0.12)
            ctx.led(1, 0)
            if arc.down("B1") or inp.hit("A"):
                alarm.snooze(ctx.now)
            elif arc.down("B2") or inp.hit("B") or inp.hit("START"):
                alarm.off()
            if not alarm.ringing:
                ctx.sound.stop()
                ctx.led(0, 0)
                self.b2_fresh = False
            return None

        # buttons light up while you hold them
        ctx.led(0, 1.0 if arc.down("B1") else 0)
        ctx.led(1, 1.0 if arc.down("B2") else 0)
        if arc.hit("B2"):
            self.b2_fresh = True
        if arc.up("B2") and self.b2_fresh:
            return "menu"           # a tap on button 2 = MODE
        if inp.any_pad_hit():
            return "menu"
        return None

    def draw(self, ctx):
        g, s = ctx.gfx, ctx.settings
        g.clear()
        digit = s.get("digit_color", 0x0060FF)
        text = self.text.replace(" ", ":")
        sc = 3 if g.text_width(text, BIG, 3) <= 62 else 2
        y = 9 if sc == 3 else 12
        if ctx.alarm.ringing and (ctx.now // 250) % 2:
            digit = 0xFF3000
        x = 32 - g.text_width(text, BIG, sc) // 2
        g.text(text, x, y, digit, font=BIG, scale=sc)
        if " " in self.text:           # blink: dim the colon (the digits don't move)
            cx = x + g.text_width(text.split(":")[0], BIG, sc) + sc
            g.rect(cx, y, sc, 7 * sc, 0)
            g.rect(cx, y + 2 * sc, sc, sc, scale(digit, 0.3))
            g.rect(cx, y + 4 * sc, sc, sc, scale(digit, 0.3))
        if ctx.alarm.ringing:
            g.text("WAKE UP!", 32, 37, 0xFF8000, align="center")
            g.text("1=SNOOZE", 1, 58, 0x909090)
            g.text("2=OFF", 63, 58, 0x909090, align="right")
        else:
            g.rect(14, 36, 36, 1, 0x0040B0)
            g.text(s.get("name", "")[:10], 32, 44, s.get("name_color", 0xFF8000), font=BIG, align="center")
            if ctx.alarm.snooze_until is not None:
                g.text("ZZ", 1, 58, 0x808080)
            elif s.get("alarm_on"):
                g.text("{}:{:02d}".format(s.get("alarm_hour", 7), s.get("alarm_min", 0)), 1, 58, 0x404040)
