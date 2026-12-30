# pause.py - the PAUSE panel and the HOW TO PLAY card. Every app gets them for free:
#
#   START  = pause   (START again = keep playing)
#   SELECT = leave   (opens this panel with QUIT chosen; SELECT again = really go)
#   X on a title screen = HOW TO PLAY
#
# An app can add:
#   HELP = (("D-PAD", "MOVE"), ("A", "JUMP"))    the lines on the HOW TO PLAY card
#   def pause_rows(self, ctx): return [("new", "NEW PAGE")]     extra lines in the panel
#   def pause_pick(self, ctx, what): ...         called when one of them is chosen
#   def paused(self, ctx) / resumed(self, ctx)   called when the panel opens / closes
from pixelos.font import BIG
from pixelos.gfx import WHITE

PER_PAGE = 7
ALWAYS = (("START", "PAUSE"), ("SELECT", "QUIT"))


class Panel:
    def __init__(self, app, own=False, quit=False, help_=False):
        self.app = app
        self.own = own            # the clock and the menu: a help card only, no pausing
        self.rows = [("resume", "RESUME")]
        self.help = tuple(getattr(app, "HELP", ())) + (() if own else ALWAYS)
        self.page = 0
        self.in_help = self.only_help = help_
        self.sel = 0
        self.want_quit = quit

    def open(self, ctx):
        if self.only_help:
            return
        extra = getattr(self.app, "pause_rows", None)
        if extra:
            self.rows += list(extra(ctx))
        self.rows += [("help", "HOW TO PLAY"), ("quit", getattr(self.app, "QUIT", "QUIT"))]
        if self.want_quit:
            self.sel = len(self.rows) - 1

    def pages(self):
        return max(1, (len(self.help) + PER_PAGE - 1) // PER_PAGE)

    def update(self, ctx, inp):
        """-> None, "resume", "quit", or the name of one of the app's own lines."""
        arc = inp.arcade
        if self.in_help:
            d = (1 if inp.hit("R") or inp.rep("RIGHT") or inp.rep("DOWN") else 0) - \
                (1 if inp.hit("L") or inp.rep("LEFT") or inp.rep("UP") else 0)
            if d and self.pages() > 1:
                self.page = (self.page + d) % self.pages()
                ctx.sound.ui("move", 2 * d)
                return None
            if arc.hit("B2") and self.page + 1 < self.pages():
                self.page += 1
                ctx.sound.ui("move", 2)
                return None
            if inp.hit("SELECT") and not self.own:
                return "quit"
            if inp.hit("B") or inp.hit("Y") or inp.hit("X") or inp.hit("A") or inp.hit("START") \
                    or inp.hit("SELECT") or arc.any_hit():
                ctx.sound.ui("back")
                self.in_help = False
                if self.only_help:
                    return "resume"
            return None
        d = (1 if inp.rep("DOWN") or inp.hit("R") or arc.hit("B2") else 0) - \
            (1 if inp.rep("UP") or inp.hit("L") else 0)
        if d:
            self.sel = (self.sel + d) % len(self.rows)
            ctx.sound.ui("move", 2 * d)
        if inp.hit("SELECT"):
            return "quit"
        if inp.hit("START") or inp.hit("Y"):
            ctx.sound.ui("back")
            return "resume"
        if inp.hit("X"):
            ctx.sound.ui("select")
            self.in_help = True
            return None
        if inp.hit("B") or inp.hit("A") or arc.hit("B1"):
            what = self.rows[self.sel][0]
            ctx.sound.ui("select")
            if what == "help":
                self.in_help, self.page = True, 0
                return None
            return what
        return None

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.in_help:
            many = self.pages() > 1
            g.text("HOW TO USE" if self.own else "HOW TO PLAY", 1, 0, 0xFFEC27)
            if many:
                g.text("{}/{}".format(self.page + 1, self.pages()), 63, 0, 0x909090, align="right")
            for n, (b, what) in enumerate(self.help[self.page * PER_PAGE:(self.page + 1) * PER_PAGE]):
                y = 8 + n * 7
                g.text(b, 1, y, 0x29ADFF)
                g.text(what, 63, y, WHITE, align="right")
            g.text("L R=PAGE" if many else "", 1, 58, 0x909090)
            g.text("Y=BACK", 63, 58, 0x909090, align="right")
            return
        g.text("PAUSED", 32, 1, 0xFFEC27, font=BIG, align="center")
        y0, gap = (13, 7) if len(self.rows) > 5 else (16, 8)
        for n, (_, label) in enumerate(self.rows):
            y = y0 + n * gap
            if n == self.sel:
                g.rect(0, y - 1, 64, 7, 0x002050)
            g.text(label, 32, y, 0xFFEC27 if n == self.sel else WHITE, align="center")
        g.text("B=OK", 1, 59, 0x909090)
        g.text("START=PLAY", 63, 59, 0x909090, align="right")
