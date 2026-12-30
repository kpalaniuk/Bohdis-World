# BOUNCING BALL
# The ball flies, and turns around when it hits a wall.
# TRY THIS: change GRAVITY to 0. Then to 200. What happens?
import random

GRAVITY = 60        # how hard the ball is pulled down
BOUNCE = 0.95       # 1 = bounces forever. 0.5 = gets tired fast
SIZE = 6            # how big the ball is
COLORS = [0xFF004D, 0xFFA300, 0xFFEC27, 0x00E436, 0x29ADFF, 0xFF77A8]


class App:
    NAME = "BALL"
    COLOR = 0xFF004D
    HELP = (            # the HOW TO PLAY card
        ("A", "NEW COLOR"),
        ("B", "KICK IT"),
    )
    ICON = [            # 16 x 16 lights. 0-F = a color, "." = off
        "................",
        "................",
        "......8888......",
        "....88888888....",
        "...8888777888...",
        "...8887788888...",
        "..888778888888..",
        "..888788888888..",
        "..888888888888..",
        "..888888888888..",
        "...8888888888...",
        "...8888888888...",
        "....88888888....",
        "......8888......",
        "................",
        "................",
    ]

    def start(self, ctx):
        self.x = 28          # where the ball is
        self.y = 5
        self.vx = 25         # how fast it goes: sideways...
        self.vy = 0          # ...and down
        self.color = COLORS[0]

    def update(self, ctx, inp, dt):
        if inp.hit("A"):
            self.color = random.choice(COLORS)
            ctx.sound.ui("change")
        if inp.hit("B"):
            self.vy = -80                        # minus = up!
            self.vx = random.randint(-40, 40)
            ctx.sound.ui("move")

        self.vy += GRAVITY * dt                  # falling makes it faster
        self.x += self.vx * dt
        self.y += self.vy * dt

        floor = 63 - SIZE
        if self.y > floor:                       # hit the floor: turn around
            self.y = floor
            self.vy = -self.vy * BOUNCE
        if self.x < 0:                           # left wall
            self.x = 0
            self.vx = -self.vx
        if self.x > 64 - SIZE:                   # right wall
            self.x = 64 - SIZE
            self.vx = -self.vx

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        g.rect(0, 63, 64, 1, 0x5F574F)           # the floor
        x, y = int(self.x), int(self.y)          # lights need whole numbers
        g.rect(x + 1, y, SIZE - 2, SIZE, self.color)
        g.rect(x, y + 1, SIZE, SIZE - 2, self.color)
        g.px(x + 1, y + 1, 0xFFFFFF)             # a shiny spot
