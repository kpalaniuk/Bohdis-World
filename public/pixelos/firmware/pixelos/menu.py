# menu.py - the launcher: a big icon carousel.
#   LEFT/RIGHT or L/R (or arcade button 2) = next app     B / A / START (or arcade button 1) = open
#   Y / SELECT (or arcade button 1 twice) = back to the clock     X = help
from pixelos.gfx import WHITE, GREY

UNKNOWN_ICON = ["................"] * 4 + [
    ".....777777.....", "....77....77....", "..........77....", ".........77.....",
    "........77......", "........77......", "................", "........77......"] + ["................"] * 4


class Menu:
    NAME = "MENU"
    HELP = (("LEFT RIGHT", "NEXT"), ("L R", "NEXT"), ("B", "OPEN"), ("Y", "CLOCK"),
            ("TOP 1", "OPEN"), ("TOP 2", "NEXT"), ("TOP 1 X2", "CLOCK"))

    def __init__(self):
        self.i = 0
        self.slide = 0
        self.scroll = 0
        self.t = 0
        self.dirty, self.seen = True, None

    def start(self, ctx):
        apps = ctx.os.apps
        hist = ctx.os.switches
        self.dirty, self.seen = True, None
        last = hist[-2] if len(hist) >= 2 else None
        for n, a in enumerate(apps):
            if a[0] == last:
                self.i = n
        self.slide = 0
        self.scroll = 0
        self.t = 0

    def resumed(self, ctx):
        self.seen = None          # the help card was on top: draw again

    def current(self, ctx):
        return ctx.os.apps[self.i][0] if ctx.os.apps else None

    def move(self, ctx, d):
        n = len(ctx.os.apps)
        if n == 0:
            return
        self.i = (self.i + d) % n
        self.slide = 34 * d
        self.scroll = 0
        self.t = 0
        ctx.sound.ui("move", 2 * d)

    def update(self, ctx, inp, dt):
        self.t += dt
        if self.slide:
            self.slide = int(self.slide * 0.55)
        if inp.rep("RIGHT") or inp.rep("R") or inp.arcade.hit("B2"):
            self.move(ctx, 1)
        elif inp.rep("LEFT") or inp.rep("L"):
            self.move(ctx, -1)
        if inp.hit("B") or inp.hit("A") or inp.hit("START") or inp.arcade.tap("B1"):
            name = self.current(ctx)
            if name:
                return name                # the kernel plays the start sound
        if inp.hit("Y") or inp.hit("SELECT") or inp.arcade.double("B1"):
            return "clock"
        if inp.hit("X"):
            return "help"
        # nothing moved? Then don't draw: a quiet board keeps the picture steady
        see = (self.i, self.slide, ctx.t and (ctx.t.tm_hour, ctx.t.tm_min), ctx.connected(1) or ctx.connected(2),
               int(self.t * 20) if self.i < len(ctx.os.apps) and
               ctx.gfx.text_width(ctx.os.apps[self.i][1]) > 62 else 0)
        self.dirty, self.seen = see != self.seen, see

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        apps = ctx.os.apps
        if not apps:
            g.text("NO APPS!", 32, 28, WHITE, align="center")
            return
        n = len(apps)
        name, title, icon, color = apps[self.i]
        # clock in the top-right corner
        t = ctx.t
        if t is not None:
            h = t.tm_hour
            if ctx.settings.get("hour12", True):
                h = h % 12 or 12
            g.text("{}:{:02d}".format(h, t.tm_min), 63, 1, 0x707070, align="right")
        g.text("{}/{}".format(self.i + 1, n), 1, 1, 0x404040)
        # neighbours, small, at the sides
        for d, x in ((-1, -2), (1, 50)):
            other = apps[(self.i + d) % n]
            if n > 1:
                g.icon(other[2] or UNKNOWN_ICON, x, 18)
        # the chosen app, big (slides in when you move)
        g.icon(icon or UNKNOWN_ICON, 16 + self.slide, 10, scale=2)
        # name: scrolls if it is too long to fit
        w = g.text_width(title)
        if w <= 62:
            g.text(title, 32, 46, color, align="center")
        else:
            span = w + 16
            off = int(self.t * 20) % span
            g.text(title, 64 - off if self.t > 0.6 else 2, 46, color)
            g.text(title, 64 - off + span, 46, color)
        # one dot per app
        dw = 4 * n - 2
        x0 = 32 - dw // 2
        for k in range(n):
            g.rect(x0 + 4 * k, 55, 2, 2, color if k == self.i else 0x303030)
        pad = ctx.connected(1) or ctx.connected(2)      # none? then the big buttons do it
        g.text("B=OPEN" if pad else "1=OPEN", 1, 59, 0x909090)
        g.text("Y=CLOCK" if pad else "2=NEXT", 63, 59, 0x909090, align="right")
