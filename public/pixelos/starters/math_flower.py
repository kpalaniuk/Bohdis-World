# MATH FLOWER
# One line of math draws the whole flower: size = cos(petals x angle)
# TRY THIS: change 24 to 12. Or make the flower turn faster.
import math

COLORS = [0xFF77A8, 0xFFEC27, 0x29ADFF, 0x00E436]
DOTS = 150          # more dots = a smoother flower, but slower


class App:
    NAME = "FLOWER"
    COLOR = 0xFF77A8
    HELP = (            # the HOW TO PLAY card
        ("UP DOWN", "PETALS"),
        ("A", "COLOR"),
    )
    ICON = [            # 16 x 16 lights. 0-F = a color, "." = off
        "................",
        ".......ee.......",
        "......eeee......",
        "..ee..eeee..ee..",
        ".eeee.eeee.eeee.",
        ".eeeee.ee.eeeee.",
        "..eeeeeaaeeeee..",
        "....eeaaaaee....",
        "....eeaaaaee....",
        "..eeeeeaaeeeee..",
        ".eeeee.ee.eeeee.",
        ".eeee.eeee.eeee.",
        "..ee..eeee..ee..",
        "......eeee......",
        ".......ee.......",
        "................",
    ]

    def start(self, ctx):
        self.petals = 5
        self.color = 0
        self.turn = 0.0

    def update(self, ctx, inp, dt):
        if inp.hit("UP"):
            self.petals = min(9, self.petals + 1)
            ctx.sound.ui("move")
        if inp.hit("DOWN"):
            self.petals = max(1, self.petals - 1)
            ctx.sound.ui("move")
        if inp.hit("A"):
            self.color = (self.color + 1) % len(COLORS)
            ctx.sound.ui("change")
        self.turn += 0.5 * dt                    # the flower slowly turns

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        for n in range(DOTS):
            angle = 2 * math.pi * n / DOTS       # all the way around the circle
            size = 24 * abs(math.cos(self.petals * angle / 2))
            x = 32 + size * math.cos(angle + self.turn)
            y = 30 + size * math.sin(angle + self.turn)
            g.px(int(x), int(y), COLORS[self.color])
        g.rect(31, 29, 3, 3, 0xFFFFFF)
        g.text("{} PETALS".format(self.petals), 32, 58, 0x909090, align="center")
