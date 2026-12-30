# math_climb.py - MATH CLIMB: how high can you climb?
#
# Every right answer = one level up. The questions climb through adding, taking away,
# big numbers, times tables, dividing, missing numbers, squares and powers of 2,
# order of operations, number patterns, hex and binary... then everything mixed.
# Answer with the button in the same spot as the answer:  X top, Y left, A right, B bottom.
# 3 lives. 2 misses in a row drops you back a level. 10 right in a row = extra life.
# Every new stage is a camp on the mountain. Can you get to the top?
# FAST! = answered in the first part of the green bar: half the points extra.
# (A pause gives you a new question, so pausing to think doesn't help.)
# Help, once per game each:  L = take 2 wrong answers away    R = 10 more seconds
# Title: LEFT/RIGHT or L/R = start at any stage you have already reached.
import random
from pixelos import mathq, ui
from pixelos.font import BIG
from pixelos.gfx import WHITE, GREY

TOO_SOON = 0.25       # s: that press was for the last question
MAN = ["aaa", "a7a", ".c.", "ccc", ".c.", "c.c"]
CAMPS = [k for k, _ in mathq.STAGES] + ["mixed"]       # the top of the mountain is MIXED!


def camp(k):
    """Where camp k is, on the left side of the mountain."""
    y = 62 - 3.2 * k
    return 45 - (y - 25) * 1.05, y


class App:
    HELP = (("X Y A B", "ANSWER"), ("L", "TAKE 2 AWAY"), ("R", "+10 SECONDS"),
            ("RIGHT", "UP A LEVEL"), ("10 RIGHT", "+1 LIFE"))
    dirty = True       # False = nothing changed, don't draw again (more time for buttons)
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
        self.game = None
        self.pick_start = 0
        ui.listen_to_all(self)

    def stop(self, ctx):
        if self.state in ("ask", "right", "wrong"):      # quitting keeps your best score
            self.save(ctx)

    def save(self, ctx):
        self.record = ctx.set_high("math_climb", self.game.score)
        ctx.set_high("math_climb", self.game.best_level, "level")
        self.best = ctx.high("math_climb")
        self.best_level = ctx.high("math_climb", "level")

    def resumed(self, ctx):
        self.dirty = True
        if self.state == "ask":                  # no thinking while the clock stands still!
            self.game.question()
            if self.out:
                self.take_two()

    def starts(self):
        return mathq.stage_starts(self.best_level or 1)

    # ---------------------------------------------------------------- logic
    def new_game(self, ctx):
        self.game = mathq.Climb(random, self.starts()[self.pick_start])
        self.record = False
        self.can_cut = self.can_time = True      # the two helps
        self.next_question(ctx)

    def next_question(self, ctx):
        g = self.game
        g.question()
        self.left = self.limit = g.limit
        self.out = ()                            # buttons taken away by L
        self.state = "ask"
        self.t = 0
        self.chosen = None

    def update(self, ctx, inp, dt):
        self.t += dt
        self.dirty = True
        if self.state not in ("title", "over"):
            ui.follow(self, inp)
        if self.state == "title":
            d = (1 if inp.rep("RIGHT") or inp.hit("R") else 0) - (1 if inp.rep("LEFT") or inp.hit("L") else 0)
            if d:
                self.pick_start = (self.pick_start + d) % len(self.starts())
                ctx.sound.ui("move")
            if inp.hit("B") or inp.hit("A") or inp.hit("START") or \
                    (inp.arcade.hit("B1") and (ctx.connected(1) or ctx.connected(2))):   # (no pad = no answers)
                ui.follow(self, inp)
                self.new_game(ctx)
            elif inp.hit("Y"):
                return "menu"
        elif self.state == "ask":
            before = self.left
            self.left -= dt
            self.dirty = int(self.left * 10) != int(before * 10) or inp.any_hit()
            if self.left < 3 and int(self.left) != int(before):
                ctx.sound.ui("tick")             # hurry up!
            pick = ui.button_for(inp.p1)
            if pick is None:
                pick = ui.button_for(inp.p2)
            if pick is not None and (self.t < TOO_SOON or mathq.BUTTONS[pick] in self.out):
                pick = None                      # too soon, or that answer is gone: nothing happens
            if pick is not None or self.left <= 0:
                self.answer(ctx, pick)
            elif inp.hit("L") and self.can_cut:
                self.cut(ctx)
            elif inp.hit("R") and self.can_time:
                self.can_time = False
                self.left += 10
                self.limit = max(self.limit, self.left)
                ctx.sound.tune([(784, 60), (1047, 100)])
        elif self.state in ("right", "wrong"):
            wrong = self.state == "wrong"        # a miss stays longer: time to see why
            wait = 2.5 if wrong else (2.4 if self.new_stage else 1.6 if self.new_life else 1.0)
            if self.t > wait or (self.t > (0.6 if wrong else 0.4) and (inp.hit("B") or inp.hit("A"))):
                if self.game.over:
                    self.game_over(ctx)
                else:
                    self.next_question(ctx)
        elif self.state == "over":
            if self.t > 1 and (inp.hit("B") or inp.hit("A") or inp.hit("START")):
                ui.follow(self, inp)
                self.new_game(ctx)
            elif self.t > 1 and inp.hit("Y"):
                self.state = "title"
        return None

    def cut(self, ctx):
        """L: take two wrong answers away."""
        self.can_cut = False
        self.take_two()
        ctx.sound.tune([(1047, 60), (784, 100)])

    def take_two(self):
        wrong = [i for i in range(4) if i != self.game.q.correct]
        wrong.pop(random.randint(0, 2))
        self.out = tuple(mathq.BUTTONS[i] for i in wrong)

    def answer(self, ctx, pick):
        g = self.game
        lives, level = g.lives, g.level
        old_kind = mathq.stage(g.level)[0]
        self.chosen = pick
        self.fast = self.left > mathq.FAST * g.limit
        self.result = g.answer(pick, self.fast)
        self.dirty = True
        self.t = 0
        self.new_stage = False
        self.new_life = g.lives > lives
        self.dropped = g.level < level
        if self.result == "right":
            self.state = "right"
            new_kind = mathq.stage(g.level)[0]
            self.new_stage = new_kind != old_kind
            if self.new_stage:
                ctx.sound.ui("win")
            else:
                ctx.sound.ui("score", min(g.streak - 1, 12))     # a streak climbs too
        else:
            self.state = "wrong"
            ctx.sound.ui("error")

    def game_over(self, ctx):
        self.state = "over"
        self.t = 0
        self.save(ctx)
        ui.listen_to_all(self)
        ctx.sound.ui("win" if self.record else "lose")

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        gx = ctx.gfx
        gx.clear()
        if self.state == "title":
            return self.draw_title(ctx, gx)
        if self.state == "over":
            return self.draw_over(ctx, gx)
        if self.state == "right" and self.new_stage:
            return self.draw_mountain(gx)
        g = self.game
        q = g.q
        # top row: lives + level
        ui.hearts(gx, g.lives)
        gx.text("L{}".format(g.level if self.state == "ask" else self.shown_level()), 63, 0, WHITE, align="right")
        ui.question(gx, q, 7)
        if self.state == "ask":
            frac = self.left / self.limit
            gx.bar(2, 20, 60, 2, frac, ui.timer_color(frac))
            if self.can_cut:
                gx.text("L-2", 1, 42, 0x29ADFF)
            if self.can_time:
                gx.text("R+10", 63, 42, 0x29ADFF, align="right")
        reveal = self.state != "ask"
        ui.options(gx, q, 25, out=self.out, reveal=reveal, chosen=self.chosen)
        # streak flames + what kind of question this is
        n = g.streak // 2
        if n > 8:
            n = 8
        ui.flames(gx, n, 32 - 3 * n, 49)
        title = mathq.TITLES[mathq.stage(g.level)[0] if self.state == "ask" else mathq.stage(self.shown_level())[0]]
        if self.state == "ask":                  # (the banners go here)
            gx.text(title, 32, 58, 0x606060, align="center")
        if self.state == "right":
            self.draw_level_up(ctx, gx)
        elif self.state == "wrong":
            msg = "TOO SLOW!" if self.chosen is None else "OOPS!"
            if self.dropped:
                msg = "BACK TO L{}".format(g.level)
            gx.rect(0, 48, 64, 16, 0x200000)
            gx.text(msg, 32, 50, 0xFF4040, align="center")
            gx.text(q.full(), 32, 57, WHITE, align="center")
            gx.text("B=NEXT", 38, 0, 0x909090, align="center")

    def shown_level(self):
        return self.game.level

    def draw_level_up(self, ctx, gx):
        g = self.game
        t = self.t
        # the banner rises up from the bottom, with sparkles
        y = 64 - int(min(1, t / 0.25) * 15)
        gx.rect(0, y - 1, 64, 16, 0x002050)
        if y == 49:                 # the words come when it has stopped
            gx.text("LEVEL {}".format(g.level), 32, y, 0x00FF60, font=BIG, align="center")
            gx.text("+1 LIFE!" if self.new_life else self.points(), 32, y + 9, 0xFFEC27, align="center")
        for k in range(6):          # sparkles fly up the sides of the banner
            sx = (k * 5 + 1) if k < 3 else (63 - (k - 3) * 5)
            sy = 63 - (k * 7 + int(t * 30)) % 16
            gx.px(sx, sy, 0xFFEC27 if k % 2 else WHITE)

    def points(self):
        return ("FAST! +{}" if self.fast else "+{}").format(self.game.gain)

    def draw_mountain(self, gx):
        """A new stage: the climber walks up to the next camp."""
        g = self.game
        kind = mathq.stage(g.level)[0]
        now = CAMPS.index(kind)
        for y in range(25, 64, 2):
            w = int((y - 25) * 1.05) + 1
            gx.rect(45 - w, y, 2 * w, 2, 0xB0C0D0 if y < 32 else 0x203050)      # snow on top
        for k in range(len(CAMPS)):
            x, y = camp(k)
            gx.rect(int(x), int(y) - 1, 2, 2, 0x00FF60 if k < now else 0xFFEC27 if k == now else 0x707070)
        f = min(1, self.t / 1.2)
        (x0, y0), (x1, y1) = camp(now - 1), camp(now)
        hop = 2 if f < 1 and int(self.t * 8) % 2 else 0
        gx.icon(MAN, int(x0 + (x1 - x0) * f) - 3, int(y0 + (y1 - y0) * f) - 7 - hop)
        gx.text("+1 LIFE!" if self.new_life else "TOP!" if now == len(CAMPS) - 1 else "NEW!", 32, 0, 0xFFEC27,
                font=BIG, align="center")
        gx.text(mathq.TITLES[kind], 32, 9, WHITE, align="center")
        gx.text("LEVEL {}".format(g.level), 63, 49, WHITE, align="right")
        gx.text(self.points(), 63, 57, 0xFFEC27, align="right")

    def draw_title(self, ctx, gx):
        gx.icon(self.ICON, 24, 0)
        gx.text("MATH CLIMB", 32, 18, 0x00E436, font=BIG, align="center")
        gx.text("BEST {} L{}".format(self.best, self.best_level or 1), 32, 28, 0x909090, align="center")
        first = self.starts()[self.pick_start]
        many = len(self.starts()) > 1
        gx.text("< START L{} >".format(first) if many else "START L1", 32, 38, WHITE, align="center")
        gx.text(mathq.TITLES[mathq.stage(first)[0]], 32, 46, 0xFFEC27, align="center")
        if not ui.bare(ctx, gx, "PLUG IN A PAD"):
            ui.hint(gx, "B=GO", "X=HELP")

    def draw_over(self, ctx, gx):
        g = self.game
        gx.text("GAME", 32, 2, 0xFF4040, font=BIG, align="center")
        gx.text("OVER", 32, 11, 0xFF4040, font=BIG, align="center")
        gx.text("LEVEL {}".format(g.best_level), 32, 23, WHITE, align="center")
        gx.text("SCORE {}".format(g.score), 32, 30, 0xFFEC27, align="center")
        gx.text("BEST {}".format(self.best), 32, 37, GREY, align="center")
        if self.record and int(self.t * 3) % 2 == 0:
            gx.text("NEW RECORD!", 32, 44, 0x00FF60, align="center")
        if ui.bare(ctx, gx, "PLUG IN A PAD"):
            return
        gx.text("B=AGAIN", 32, 52, 0x808080, align="center")
        gx.text("Y=TITLE", 32, 58, 0x808080, align="center")
