# CATCH THE APPLE
# Move the basket. Catch the apples. Miss 3 and the game is over!
# TRY THIS: make the basket wider, or start with 10 lives.
import random

BASKET = 12         # how wide the basket is
SPEED = 60          # how fast the basket moves
LIVES = 3


class App:
    NAME = "APPLE"
    COLOR = 0xFF004D
    HELP = (            # the HOW TO PLAY card
        ("LEFT RIGHT", "MOVE"),
        ("B", "PLAY AGAIN"),
    )
    ICON = [            # 16 x 16 lights. 0-F = a color, "." = off
        "................",
        ".........b......",
        "........bb......",
        ".......4b.......",
        "....888488888...",
        "...88888888888..",
        "..8878888888888.",
        "..8788888888888.",
        "..8788888888888.",
        "..8888888888888.",
        "..8888888888888.",
        "...88888888888..",
        "...88888888888..",
        "....888888888...",
        ".....888.888....",
        "................",
    ]

    def start(self, ctx):
        self.best = ctx.high("my_app")
        self.new_game()

    def new_game(self):
        self.state = "play"
        self.x = 26                  # where the basket is
        self.score = 0
        self.lives = LIVES
        self.new_apple()

    def new_apple(self):
        self.ax = random.randint(2, 59)
        self.ay = 8
        self.fall = 20 + self.score * 2          # every apple is a bit faster

    def update(self, ctx, inp, dt):
        if self.state == "over":
            if inp.hit("B") or inp.hit("START"):
                self.new_game()
            return
        if inp.down("LEFT"):
            self.x = max(0, self.x - SPEED * dt)
        if inp.down("RIGHT"):
            self.x = min(64 - BASKET, self.x + SPEED * dt)

        self.ay += self.fall * dt
        if self.ay >= 54:                        # the apple is as low as the basket
            if self.x - 2 <= self.ax <= self.x + BASKET - 1:
                self.score += 1
                ctx.sound.ui("score")
                self.new_apple()
            elif self.ay > 61:
                self.lives -= 1
                ctx.sound.ui("crash")
                self.new_apple()
        if self.lives == 0:
            self.state = "over"                  # now B and START are ours
            self.stop(ctx)
            self.best = ctx.high("my_app")

    def stop(self, ctx):
        ctx.set_high("my_app", self.score)       # only saved if it is the best one

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.state == "over":
            g.text("GAME OVER", 32, 14, 0xFF004D, align="center")
            g.text("APPLES {}".format(self.score), 32, 26, 0xFFFFFF, align="center")
            g.text("BEST {}".format(self.best), 32, 34, 0xFFEC27, align="center")
            g.text("B = AGAIN", 32, 50, 0x00E436, align="center")
            return
        g.text(str(self.score), 1, 0, 0xFFFFFF)
        for n in range(self.lives):
            g.rect(60 - n * 5, 1, 3, 3, 0xFF004D)
        ax, ay = int(self.ax), int(self.ay)
        g.rect(ax, ay, 3, 3, 0xFF004D)           # the apple
        g.px(ax + 1, ay - 1, 0x00E436)           # its leaf
        g.rect(int(self.x), 57, BASKET, 4, 0xAB5236)
        g.rect(int(self.x), 56, BASKET, 1, 0xFFA300)
