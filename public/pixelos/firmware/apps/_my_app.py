# _my_app.py - YOUR OWN APP! A template to copy.            (PIXEL LAB: Mission 11 + 12)
#
# HOW TO MAKE IT SHOW UP IN THE MENU
#   1. Copy this file and give it a new name WITHOUT the "_" at the front,
#      e.g.  apps/star_catcher.py      (files starting with "_" are hidden)
#   2. Change NAME and draw your own ICON below.
#   3. Save. The clock restarts by itself and your app is in the menu!
#   If something is wrong, the screen shows "APP CRASHED" and the error. Read it,
#   fix the line, save again. That's what real programmers do all day.
#
# WHAT THIS EXAMPLE DOES
#   A star you move with the d-pad. A sparkle falls from the sky: catch it!
#   A = change the star's colour (with a beep). B = back to the menu. Best score is saved.
#
# THE 4 PARTS EVERY APP HAS
#   NAME / ICON   what the menu shows
#   start(ctx)    runs once when the app opens: set up your variables
#   update(...)   runs 30 times a second: read buttons, move things, keep score.
#                 return "menu" to go back to the menu (or return None to keep going)
#   draw(ctx)     runs right after update: draw the screen
#
# THE TOOLBOX (ctx)
#   ctx.gfx.clear()                          wipe the screen black
#   ctx.gfx.px(x, y, 0xFF0000)               one LED. x = 0..63 left->right, y = 0..63 top->bottom
#   ctx.gfx.rect(x, y, w, h, colour)         a filled box
#   ctx.gfx.text("HI", x, y, colour)         small letters (4 pixels per letter)
#   ctx.gfx.text("HI", 32, 0, colour, align="center")
#   ctx.gfx.icon(PICTURE, x, y, scale)       draw a hex-digit picture (like ICON)
#   ctx.sound.beep(880, 100)                 a note: frequency (Hz), length (ms)
#   ctx.sound.tune([(523, 100), (784, 200)]) several notes
#   ctx.t.tm_hour, ctx.t.tm_min              the time
#   ctx.high("my_app") / ctx.set_high("my_app", score)   best score, kept after power-off
#   ctx.led(0, 1.0)                          light arcade button 1 (0 = off, 1 = full)
#
# THE BUTTONS (inp)  - Mission 9: Game Controllers
#   inp.p1.down("A")    is A held on controller 1 right now?
#   inp.p1.hit("A")     was A pressed just now? (only true for ONE frame per press)
#   inp.p1.rep("LEFT")  like hit, but repeats while you hold it
#   inp.p2...           controller 2       inp.arcade.hit("B1")  big green button 1
#   inp.tilt.down("LEFT")  is the clock tilted left?
#   Names: UP DOWN LEFT RIGHT A B X Y L R START SELECT
#
# COLOURS are hex: 0xRRGGBB  (Mission 1: Pixels & Color)
#   0xFF0000 red   0x00FF00 green   0x0060FF FC Balboa blue   0xFFFFFF white
import random
from pixelos.gfx import PAL16     # the 16 hex-digit colours

STAR = [            # a sprite! each letter is a colour from the 16-colour list (0-F)
    "..a..",        # a = yellow, 7 = white, . = see-through
    ".aaa.",        # (Mission 7: Draw a Sprite)
    "aa7aa",
    ".aaa.",
    "a...a",
]
COLOURS = [0xFFEC27, 0x29ADFF, 0xFF77A8, 0x00E436]


class App:
    NAME = "MY APP"          # <- change me! (short names fit best)
    COLOR = 0xFFEC27         # colour of the name in the menu
    ICON = [                 # 16 x 16. Each character is one LED: 0-F colour, "." = off
        "................",
        ".......aa.......",
        "......aaaa......",
        "......aaaa......",
        "aaaaaaaaaaaaaaaa",
        ".aaaaaaaaaaaaaa.",
        "...aaaaaaaaaa...",
        "....aaaaaaaa....",
        "....aaaaaaaa....",
        "...aaaaaaaaaa...",
        "...aaaa..aaaa...",
        "..aaa......aaa..",
        "..aa........aa..",
        ".aa..........aa.",
        "................",
        "................",
    ]

    def start(self, ctx):
        self.x = 30          # where the star is
        self.y = 50
        self.c = 0           # which colour (0 = first one in COLOURS)
        self.score = 0
        self.best = ctx.high("my_app")
        self.new_sparkle()

    def new_sparkle(self):
        self.sx = random.randint(2, 61)
        self.sy = 8.0

    def update(self, ctx, inp, dt):
        p = inp.p1
        # move with the d-pad (rep = keeps moving while you hold it)
        if p.rep("LEFT") or inp.tilt.down("LEFT"):
            self.x = max(0, self.x - 2)
        if p.rep("RIGHT") or inp.tilt.down("RIGHT"):
            self.x = min(59, self.x + 2)
        if p.hit("A"):
            self.c = (self.c + 1) % len(COLOURS)
            ctx.sound.beep(660, 60)
        # the sparkle falls 20 pixels per second. dt = seconds since last frame
        self.sy += 20 * dt
        if self.x - 1 <= self.sx <= self.x + 5 and self.y <= self.sy <= self.y + 4:
            self.score += 1          # caught it!
            ctx.sound.tune([(784, 50), (1047, 80)])
            self.new_sparkle()
        elif self.sy > 63:
            self.new_sparkle()       # missed
        if p.hit("B"):
            ctx.set_high("my_app", self.score)
            return "menu"            # back to the menu
        return None

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        g.text("SCORE {}".format(self.score), 1, 0, 0xFFFFFF)
        g.text("BEST {}".format(self.best), 63, 0, 0x808080, align="right")
        g.px(self.sx, int(self.sy), 0xFFFFFF)
        pal = list(PAL16)            # the 16 colours, but swap "a" (number 10) for our colour
        pal[10] = COLOURS[self.c]
        g.icon(STAR, self.x, self.y, 1, pal)
        g.text("A=COLOUR B=EXIT", 32, 58, 0x606060, align="center")
