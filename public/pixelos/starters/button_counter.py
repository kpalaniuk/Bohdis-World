# BUTTON COUNTER
# How many times can you press A in 10 seconds?
# TRY THIS: change SECONDS. Or count another button.
from pixelos.font import BIG

SECONDS = 10


class App:
    NAME = "COUNT"
    COLOR = 0x0060FF
    HELP = (            # the HOW TO PLAY card
        ("A", "PRESS FAST"),
        ("B", "AGAIN"),
    )
    ICON = [            # 16 x 16 lights. 0-F = a color, "." = off
        "................",
        "................",
        "..cccccccccccc..",
        ".cccccccccccccc.",
        ".cccc7cccc777cc.",
        ".ccc77ccccccc7c.",
        ".cccc7ccccc77cc.",
        ".cccc7cccccc7c..",
        ".ccc777ccc777cc.",
        ".cccccccccccccc.",
        "..cccccccccccc..",
        "................",
        ".......aa.......",
        "......aaaa......",
        ".......aa.......",
        "................",
    ]

    def start(self, ctx):
        self.best = ctx.high("my_app")
        self.count = 0
        self.left = SECONDS          # seconds left
        self.going = False           # the time starts at the first press

    def update(self, ctx, inp, dt):
        if inp.hit("A") and self.left > 0:
            self.count += 1          # count = count + 1
            self.going = True
            ctx.sound.ui("tick")
        if inp.hit("B") and self.left == 0:
            self.start(ctx)
        if self.going:
            self.left -= dt
            if self.left <= 0:       # time is up!
                self.left = 0
                self.going = False
                if ctx.set_high("my_app", self.count):
                    ctx.sound.ui("win")
                else:
                    ctx.sound.ui("lose")

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        g.text(str(self.count), 33, 18, 0xFFEC27, font=BIG, scale=3, align="center")
        g.bar(2, 48, 60, 3, self.left / SECONDS, 0x00E436)
        if self.left == 0:
            g.text("BEST {}".format(ctx.high("my_app")), 32, 4, 0xFFFFFF, align="center")
            g.text("B = AGAIN", 32, 56, 0x00E436, align="center")
        else:
            g.text("PRESS A!", 32, 56, 0xFF2020, align="center")
