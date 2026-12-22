# math_climb.py - MATH CLIMB: how high can you climb?
#
# Every right answer = one level up. The questions climb through adding, taking away,
# big numbers, times tables, dividing, missing numbers, squares and powers of 2,
# order of operations, number patterns, hex and binary... then everything mixed.
# Answer with the button in the same spot as the answer:  X top, Y left, A right, B bottom.
# 3 lives. 2 misses in a row drops you back a level. 10 right in a row = extra life.
import random
from pixelos import mathq, ui
from pixelos.font import BIG
from pixelos.gfx import WHITE, GREY

UP_TUNE = [(523, 60), (659, 60), (784, 60), (1047, 120)]
NEW_STAGE_TUNE = [(523, 80), (659, 80), (784, 80), (1047, 80), (784, 80), (1047, 240)]
WRONG_TUNE = [(220, 120), (165, 220)]


class App:
    NAME = "MATH CLIMB"
    COLOR = 0x00E436
    ICON = [
        "................",
        "............aa..",
        "...........aaaa.",
        "............aa..",
        ".........bbbbb..",
        ".........b......",
        "......bbbb......",
        "......b.........",
        "...bbbb.........",
        "...b............",
        "bbbb.......7.7..",
        "...........777..",
        "...7.......7.7..",
        "..777...........",
        "...7.....777....",
        "................",
    ]

    def start(self, ctx):
        self.state = "title"
        self.t = 0
        self.best = ctx.high("math_climb")
        self.best_level = ctx.high("math_climb", "level")

    # ---------------------------------------------------------------- logic
    def new_game(self, ctx):
        self.game = mathq.Climb(random)
        self.record = False
        self.next_question(ctx)

    def next_question(self, ctx):
        g = self.game
        g.question()
        self.left = g.limit
        self.state = "ask"
        self.t = 0
        self.chosen = None

    def update(self, ctx, inp, dt):
        self.t += dt
        if self.state == "title":
            if inp.hit("A") or inp.hit("START") or inp.arcade.hit("B1"):
                self.new_game(ctx)
            elif inp.hit("B"):
                return "menu"
        elif self.state == "ask":
            self.left -= dt
            pick = ui.button_for(inp.p1)
            if pick is None:
                pick = ui.button_for(inp.p2)
            if pick is not None or self.left <= 0:
                self.answer(ctx, pick)
        elif self.state in ("right", "wrong"):
            if self.t > (1.6 if self.new_stage else 1.0) or (self.t > 0.4 and inp.hit("A") and self.state == "right"):
                if self.game.over:
                    self.game_over(ctx)
                else:
                    self.next_question(ctx)
        elif self.state == "over":
            if self.t > 1 and (inp.hit("A") or inp.hit("START")):
                self.new_game(ctx)
            elif self.t > 1 and inp.hit("B"):
                return "menu"
        return None

    def answer(self, ctx, pick):
        g = self.game
        old_kind = mathq.stage(g.level)[0]
        self.chosen = pick
        self.result = g.answer(pick)
        self.t = 0
        self.new_stage = False
        if self.result == "right":
            self.state = "right"
            new_kind = mathq.stage(g.level)[0]
            self.new_stage = new_kind != old_kind
            ctx.sound.tune(NEW_STAGE_TUNE if self.new_stage else UP_TUNE)
        else:
            self.state = "wrong"
            ctx.sound.tune(WRONG_TUNE)

    def game_over(self, ctx):
        g = self.game
        self.state = "over"
        self.t = 0
        self.record = ctx.set_high("math_climb", g.score)
        ctx.set_high("math_climb", g.best_level, "level")
        self.best = ctx.high("math_climb")
        self.best_level = ctx.high("math_climb", "level")
        ctx.sound.tune([(392, 150), (330, 150), (262, 300)] if not self.record else
                       [(523, 100), (659, 100), (784, 100), (1047, 100), (1319, 300)])

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        gx = ctx.gfx
        gx.clear()
        if self.state == "title":
            return self.draw_title(ctx, gx)
        if self.state == "over":
            return self.draw_over(ctx, gx)
        g = self.game
        q = g.q
        # top row: lives + level
        ui.hearts(gx, g.lives)
        gx.text("L{}".format(g.level if self.state == "ask" else self.shown_level()), 63, 0, WHITE, align="right")
        ui.question(gx, q, 7)
        frac = self.left / g.limit if self.state == "ask" else 0
        gx.bar(2, 20, 60, 2, frac, ui.timer_color(frac))
        reveal = self.state != "ask"
        ui.options(gx, q, 25, reveal=reveal, chosen=self.chosen)
        # streak flames + what kind of question this is
        n = g.streak // 2
        if n > 8:
            n = 8
        ui.flames(gx, n, 32 - 3 * n, 49)
        title = mathq.TITLES[mathq.stage(g.level)[0] if self.state == "ask" else mathq.stage(self.shown_level())[0]]
        gx.text(title, 32, 58, 0x606060, align="center")
        if self.state == "right":
            self.draw_level_up(ctx, gx)
        elif self.state == "wrong":
            msg = "TOO SLOW!" if self.chosen is None else "OOPS!"
            gx.rect(0, 48, 64, 16, 0x200000)
            gx.text(msg, 32, 50, 0xFF4040, align="center")
            gx.text("DROP TO L{}".format(g.level) if self.result == "drop" else "ANSWER " + q.answer,
                    32, 57, 0xFFA0A0, align="center")

    def shown_level(self):
        return self.game.level

    def draw_level_up(self, ctx, gx):
        g = self.game
        t = self.t
        # the banner rises up from the bottom, with sparkles
        y = 64 - int(min(1, t / 0.25) * 15)
        gx.rect(0, y - 2, 64, 17, 0x002050)
        if self.new_stage:
            gx.text("NEW!", 32, y, 0xFFEC27, align="center")
            gx.text(mathq.TITLES[mathq.stage(g.level)[0]], 32, y + 7, WHITE, align="center")
        else:
            gx.text("LEVEL {}".format(g.level), 32, y, 0x00FF60, font=BIG, align="center")
            gx.text("+{}".format(10 * (g.level - 1) + 2 * min(g.streak, 10)), 32, y + 9, 0xFFEC27, align="center")
        for k in range(6):          # sparkles fly up the sides of the banner
            sx = (k * 5 + 1) if k < 3 else (63 - (k - 3) * 5)
            sy = 63 - (k * 7 + int(t * 30)) % 16
            gx.px(sx, sy, 0xFFEC27 if k % 2 else WHITE)

    def draw_title(self, ctx, gx):
        gx.icon(self.ICON, 16, 2, 2)
        gx.text("MATH CLIMB", 32, 36, 0x00E436, font=BIG, align="center")
        gx.text("BEST {} L{}".format(self.best, self.best_level or 1), 32, 46, 0x909090, align="center")
        if int(self.t * 2) % 2 == 0:
            gx.text("A = START", 32, 56, WHITE, align="center")

    def draw_over(self, ctx, gx):
        g = self.game
        gx.text("GAME", 32, 2, 0xFF4040, font=BIG, align="center")
        gx.text("OVER", 32, 11, 0xFF4040, font=BIG, align="center")
        gx.text("LEVEL {}".format(g.best_level), 32, 23, WHITE, align="center")
        gx.text("SCORE {}".format(g.score), 32, 30, 0xFFEC27, align="center")
        gx.text("BEST {}".format(self.best), 32, 37, GREY, align="center")
        if self.record and int(self.t * 3) % 2 == 0:
            gx.text("NEW RECORD!", 32, 44, 0x00FF60, align="center")
        gx.text("A=AGAIN", 32, 52, 0x808080, align="center")
        gx.text("B=MENU", 32, 58, 0x808080, align="center")
