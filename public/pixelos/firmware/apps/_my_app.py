# _my_app.py - YOUR OWN APP! A small game to copy and change.   (PIXEL LAB: Mission 11 + 12)
#
# THE GAME: sparkles fall from the sky. Catch them with your star! Miss three = game over.
#
# HOW TO MAKE IT SHOW UP IN THE MENU
#   1. Copy this file and give it a new name WITHOUT the "_" at the front,
#      e.g.  apps/star_catcher.py      (files starting with "_" are hidden)
#   2. Change NAME and draw your own ICON below.
#   3. Save. The clock restarts by itself and your app is in the menu!
#   If something is wrong, the screen shows "APP CRASHED" and the error. Read it,
#   fix the line, save again. That's what real programmers do all day.
#
# TRY THIS (one change at a time, then run it)
#   easy     change SPEED, LIVES or the colours in COLOURS
#   easy     draw another STAR: a ball, a rocket, your own face
#   medium   every 10th sparkle is worth 5 points and has another colour
#   hard     add a red rock you must NOT catch
#
# YOU GET FOR FREE:  START = pause, SELECT = quit, HOW TO PLAY = the lines you write in HELP.
# All the commands you can use are in THE TOOLBOX, at the bottom of this file.
import random
from pixelos.gfx import PAL16     # the 16 hex-digit colours

SAVE_AS = "my_app"  # your best score is saved under this name: change it for every new game
SPEED = 40          # how many pixels the star moves in one second. Try 80!
LIVES = 3
COLOURS = [0xFFEC27, 0x29ADFF, 0xFF77A8, 0x00E436]
STAR = [            # a sprite! each letter is a colour from the 16-colour list (0-F)
    "..a..",        # a = yellow, 7 = white, . = see-through
    ".aaa.",        # (Mission 7: Draw a Sprite)
    "aa7aa",
    ".aaa.",
    "a...a",
]


class App:
    NAME = "MY APP"          # <- change me! (short names fit best)
    COLOR = 0xFFEC27         # colour of the name in the menu
    HELP = (                 # the HOW TO PLAY card: ("BUTTON", "WHAT IT DOES")
        ("D-PAD", "MOVE"),   # both words together: 14 letters or less, so they fit
        ("A", "COLOR"),
        ("B", "PLAY AGAIN"),
    )
    TILT = False             # True = play by tilting the clock (the buttons get a bit slower)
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

    # start() runs once, when the app opens
    def start(self, ctx):
        self.c = 0                       # which colour (0 = the first one in COLOURS)
        self.best = ctx.high(SAVE_AS)
        self.new_game()

    def new_game(self):
        self.state = "play"              # "play" or "over"
        self.x, self.y = 30, 50          # where the star is
        self.score = 0
        self.lives = LIVES
        self.new_sparkle()

    def new_sparkle(self):
        self.sx = random.randint(2, 60)
        self.sy = 8.0

    # update() runs many times a second: read the buttons, move things, keep score.
    # dt = seconds since last time, so "20 * dt" means 20 pixels every second.
    def update(self, ctx, inp, dt):
        if inp.hit("A"):                                         # hit = pressed just now
            self.c = (self.c + 1) % len(COLOURS)
            ctx.sound.ui("change")
        if self.state == "over":
            if inp.hit("B") or inp.hit("START") or inp.arcade.hit("B1"):
                self.new_game()
                ctx.sound.ui("start")
            return
        if inp.down("LEFT") or inp.tilt.down("LEFT"):            # down = as long as you hold it
            self.x = max(0, self.x - SPEED * dt)
        if inp.down("RIGHT") or inp.tilt.down("RIGHT"):
            self.x = min(59, self.x + SPEED * dt)
        self.sy += (20 + self.score) * dt                        # every catch makes it faster
        if self.x - 2 < self.sx < self.x + 5 and self.y - 2 < self.sy < self.y + 5:
            self.score += 1                                      # caught it!
            ctx.sound.ui("score")
            self.new_sparkle()
        elif self.sy > 63:                                       # missed it
            self.lives -= 1
            ctx.sound.ui("error")
            self.new_sparkle()
            if self.lives == 0:
                self.state = "over"
                self.best = max(self.best, self.score)
                ctx.set_high(SAVE_AS, self.score)                # only kept if it is the best
                ctx.sound.ui("lose")

    # stop() runs once, when somebody leaves in the middle of a game
    def stop(self, ctx):
        ctx.set_high(SAVE_AS, self.score)

    # draw() runs right after update(): paint the whole screen again
    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        g.text(self.score, 1, 0, 0xFFFFFF)
        g.text("BEST {}".format(max(self.best, self.score)), 63, 0, 0x909090, align="right")
        for n in range(self.lives):
            g.rect(24 + 4 * n, 1, 3, 3, 0xFF2020)                # one red square for each life
        if self.state == "over":
            g.text("GAME OVER", 32, 20, 0xFF2020, align="center")
            g.text("SCORE {}".format(self.score), 32, 30, 0xFFFFFF, align="center")
            g.text("B=PLAY AGAIN", 32, 58, 0x909090, align="center")
            return
        g.rect(self.sx, int(self.sy), 2, 2, 0xFFFFFF)            # int = whole pixels only
        pal = list(PAL16)            # the 16 colours, but swap "a" (number 10) for our colour
        pal[10] = COLOURS[self.c]
        g.icon(STAR, int(self.x), self.y, 1, pal)


# THE TOOLBOX
#
# DRAW (g = ctx.gfx).  x = 0..63 left->right, y = 0..63 top->bottom
#   g.clear()                          wipe the screen black
#   g.px(x, y, 0xFF0000)               one LED
#   g.rect(x, y, w, h, colour)         a filled box          g.box(...)  only the edge
#   g.line(x0, y0, x1, y1, colour)
#   g.text("HI", x, y, colour)         small letters (4 pixels per letter)
#   g.text("HI", 32, 0, colour, align="center")
#   g.icon(PICTURE, x, y, scale)       draw a hex-digit picture (like ICON)
#   Colours are hex: 0xRRGGBB  (Mission 1).  0xFF0000 red   0x00FF00 green   0x0060FF blue
#
# BUTTONS (inp, Mission 9).  Names: UP DOWN LEFT RIGHT A B X Y L R
#   inp.hit("A")        pressed just now (true for ONE frame)
#   inp.down("A")       held right now
#   inp.rep("LEFT")     like hit, but repeats while you hold it
#   inp.p1.hit("A")     only controller 1.  inp.p2 = controller 2
#   inp.arcade.hit("B1")   big green button 1 (or "B2")
#   inp.tilt.down("LEFT")  is the clock tilted left?  (only if TILT = True)
#   All our games agree:  B = yes / OK    Y = back    A = do it    L and R = extras
#   START and SELECT belong to the clock while you play.
#
# SOUND
#   ctx.sound.ui("score")   ready-made: move select back change error start score crash win lose save tick
#   ctx.sound.beep(880, 100)                     a note: frequency (Hz), length (ms)
#   ctx.sound.tune([(523, 100), (784, 200)])     several notes
#
# MORE
#   ctx.high(SAVE_AS), ctx.set_high(SAVE_AS, score)    best score, kept after power-off
#   ctx.t.tm_hour, ctx.t.tm_min                        the time
#   ctx.led(0, 1.0)                                    light big button 1 (0 = off, 1 = full)
#   self.state = "title"   a title screen: START and X (= help) work there until you say "play"
