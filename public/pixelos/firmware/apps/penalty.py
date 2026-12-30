# penalty.py - PENALTY SHOOTOUT. You (FC Balboa blue) vs the computer. 5 kicks each.
#
# SHOOTING: the target slides across the goal. Press B or A to shoot where it is!
#           Corners are hard to save... but too far and you hit the post.
# SAVING:   watch the striker. The moment the ball is kicked ("!"), dive:
#           LEFT / RIGHT (or L / R, or tilt the clock!), or UP to stay in the middle.
#           Dive too early and the striker shoots the other way.
# BIG GREEN BUTTONS: 1 = shoot, 1 / 2 = dive left / right. Tap 1 twice at the end = again.
import random
from pixelos.font import BIG
from pixelos.gfx import WHITE, BLUE
from pixelos import ui

POST_L, POST_R, BAR_Y, LINE_Y = 10, 53, 12, 30
SPOT = (32, 52)
ZONES = {"LEFT": (13, 28), "MID": (26, 38), "RIGHT": (36, 51)}   # where a keeper's dive reaches
KEEPER = ["..f..", ".fff.", "99999", "9.9.9", "..9..", ".9.9.", ".9.9."]
KEEPER_DIVE = ["f9999999", ".f99999."]
STRIKER = ["..4..", ".fff.", "ccccc", "c.c.c", "..7..", ".7.7.", ".f.f."]
CPU_STRIKER = ["..4..", ".fff.", "88888", "8.8.8", "..7..", ".7.7.", ".f.f."]
BALL = [".7.", "757", ".7."]
LAG = 0.06            # s: a press gets here a bit late, so shoot from where the target was
FASTEST = 0.6         # s: the quickest a ball flies. Less than this and nobody can react


class App:
    HELP = (("B OR A", "SHOOT"), ("LEFT RIGHT", "DIVE"), ("UP", "STAY MIDDLE"), ("TILT IT", "DIVE TOO"),
            ("BEST OF", "5 KICKS"))
    TILT = False     # switched on only while you are the keeper (reading it takes time)
    NAME = "PENALTY"
    COLOR = 0x00E436
    ICON = [
        "................",
        ".77777777777777.",
        ".7.5.5.5.5.5.57.",
        ".75.5.5.5.5.5.7.",
        ".7.5.5.5.5.5.57.",
        ".75.5.5.5.5.5.7.",
        ".7.5.5.5.777.57.",
        ".75.5.5.7757577.",
        ".7.5.5.57555757.",
        ".75.5.5.5777757.",
        "3333333333333333",
        "3b3b3b3b3b3b3b3b",
        "b3b3b3b3b3b3b3b3",
        "3b3b3b3b3b3b3b3b",
        "b3b3b3b3b3b3b3b3",
        "3b3b3b3b3b3b3b3b",
    ]

    def start(self, ctx):
        self.state = "title"
        self.t = 0
        self.you, self.cpu = [], []       # True = goal, False = no goal
        self.best = ctx.high("penalty", "wins")     # (wins are saved the moment you win)
        ui.listen_to_all(self)

    # ---------------------------------------------------------------- helpers
    def rnd(self):
        return len(self.cpu) + 1

    def set_state(self, s):
        self.state = s
        self.t = 0
        self.TILT = s in ("wait_kick", "save")
        if s in ("title", "end"):
            ui.listen_to_all(self)

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        self.t += dt
        s = self.state
        if s != "end":
            ui.follow(self, inp)
        if s == "title":
            if inp.hit("B") or inp.hit("A") or inp.hit("START") or inp.arcade.hit("B1"):
                self.kick_off()
            elif inp.hit("Y"):
                return "menu"
        elif s == "aim":
            speed = 38 + 7 * len(self.you)               # pixels per second, faster each kick
            self.aim += self.aim_dir * speed * dt
            if self.aim > POST_R + 4:
                self.aim, self.aim_dir = POST_R + 4, -1
            if self.aim < POST_L - 4:
                self.aim, self.aim_dir = POST_L - 4, 1
            if inp.hit("B") or inp.hit("A") or inp.arcade.hit("B1"):
                self.shoot(ctx)
        elif s == "fly":
            if self.t >= 0.5:
                self.finish_shot(ctx)
        elif s == "wait_kick":
            dive = self.read_dive(inp)
            if dive and not self.early:
                self.early = dive                  # dived before the kick!
            if self.t >= self.kick_at:
                self.kick(ctx)
        elif s == "save":
            dive = self.read_dive(inp)
            if dive and not self.dive:
                self.dive = dive
                self.react_ms = int(self.t * 1000)
            if self.t >= self.travel:
                self.finish_save(ctx)
        elif s == "result":
            if self.t > 1.4:
                self.next_turn(ctx)
        elif s == "end":
            if self.t > 1.5 and (inp.hit("B") or inp.hit("A") or inp.hit("START") or inp.arcade.double("B1")):
                ui.follow(self, inp)
                self.kick_off()
            elif self.t > 1.5 and inp.hit("Y"):
                self.set_state("title")
        return None

    def read_dive(self, inp):
        if inp.hit("LEFT") or inp.hit("L") or inp.tilt.hit("LEFT") or inp.arcade.hit("B1"):
            return "LEFT"
        if inp.hit("RIGHT") or inp.hit("R") or inp.tilt.hit("RIGHT") or inp.arcade.hit("B2"):
            return "RIGHT"
        if inp.hit("UP") or inp.hit("B") or inp.hit("A"):
            return "MID"
        return None

    def kick_off(self):
        self.you, self.cpu = [], []
        self.begin_shot()

    def begin_shot(self):
        self.aim = 32.0
        self.aim_dir = 1 if random.randint(0, 1) else -1
        self.set_state("aim")

    def shoot(self, ctx):
        x = self.aim - self.aim_dir * (38 + 7 * len(self.you)) * LAG
        x = min(x, 2 * (POST_R + 4) - x)           # it had just bounced off the side
        x = max(x, 2 * (POST_L - 4) - x)
        self.target = int(x)
        self.target_y = random.randint(BAR_Y + 3, LINE_Y - 4)
        # the computer keeper guesses: sometimes it reads your shot
        side = "LEFT" if self.target < 26 else ("RIGHT" if self.target > 38 else "MID")
        if random.random() < 0.35:
            self.cpu_dive = side
        else:
            self.cpu_dive = ("LEFT", "MID", "RIGHT")[random.randint(0, 2)]
        ctx.sound.tune([(16, 60)], "noise")
        self.set_state("fly")

    def finish_shot(self, ctx):
        x = self.target
        if x <= POST_L or x >= POST_R:
            self.msg, ok = ("POST!" if x in (POST_L, POST_R) else "WIDE!"), False
        else:
            lo, hi = ZONES[self.cpu_dive]
            ok = not (lo <= x <= hi)
            self.msg = "GOAL!" if ok else "SAVED!"
        self.you.append(ok)
        self.result_side = "you"
        self.sound_result(ctx, ok)
        self.set_state("result")

    def begin_save(self):
        self.kick_at = random.randint(6, 16) / 10     # run-up time (s)
        self.early = None
        self.dive = None
        self.react_ms = None
        self.set_state("wait_kick")

    def kick(self, ctx):
        # ball flies faster every round
        self.travel = max(FASTEST, 0.95 - 0.08 * (self.rnd() - 1))
        sides = ["LEFT", "MID", "RIGHT"]
        if self.early:                   # the striker saw you move: shoots the other way
            sides.remove(self.early)
            self.dive = self.early
        side = sides[random.randint(0, len(sides) - 1)]
        lo, hi = ZONES[side]
        if side == "MID":
            self.target = random.randint(29, 35)
        elif side == "LEFT":
            self.target = random.randint(lo + 1, 22)
        else:
            self.target = random.randint(42, hi - 1)
        self.target_y = random.randint(BAR_Y + 3, LINE_Y - 4)
        self.shot_side = side
        if random.random() < 0.08:       # even pros miss sometimes
            self.target = POST_L - 2 if side == "LEFT" else POST_R + 2
        ctx.sound.tune([(16, 60)], "noise")
        self.set_state("save")

    def finish_save(self, ctx):
        x = self.target
        if x <= POST_L or x >= POST_R:
            goal, self.msg = False, "MISSED!"
        else:
            dive = self.dive or "MID"
            lo, hi = ZONES[dive]
            goal = not (lo <= x <= hi)
            self.msg = "GOAL..." if goal else "SAVED!"
        self.cpu.append(goal)
        self.result_side = "cpu"
        self.sound_result(ctx, not goal)
        self.set_state("result")

    def sound_result(self, ctx, good):
        if good:
            ctx.sound.ui("score")
        else:
            ctx.sound.ui("error")

    def next_turn(self, ctx):
        y, c = sum(self.you), sum(self.cpu)
        n = len(self.cpu)
        if len(self.you) > len(self.cpu):
            return self.begin_save()
        # after 5 each (or sudden death pairs) - is it decided?
        if n >= 5 and y != c:
            return self.end(ctx)
        self.begin_shot()

    def end(self, ctx):
        self.set_state("end")
        self.won = sum(self.you) > sum(self.cpu)
        if self.won:
            ctx.set_high("penalty", ctx.high("penalty", "wins") + 1, "wins")
            ctx.sound.ui("win")
        else:
            ctx.sound.ui("lose")
        self.best = ctx.high("penalty", "wins")

    # ---------------------------------------------------------------- drawing
    def draw_pitch(self, g):
        for y in range(LINE_Y + 1, 64):        # grass with mown stripes
            g.rect(0, y, 64, 1, 0x00781A if (y // 4) % 2 else 0x00500C)
        for x in range(POST_L + 1, POST_R):    # the net
            for y in range(BAR_Y + 1, LINE_Y + 1):
                if (x - POST_L) % 3 == 0 or (y - BAR_Y) % 3 == 0:
                    g.px(x, y, 0x3A3A48)
        g.rect(POST_L, BAR_Y, 1, LINE_Y - BAR_Y + 1, 0xE6E6EB)
        g.rect(POST_R, BAR_Y, 1, LINE_Y - BAR_Y + 1, 0xE6E6EB)
        g.rect(POST_L, BAR_Y, POST_R - POST_L + 1, 1, 0xE6E6EB)
        g.rect(0, LINE_Y + 1, 64, 1, 0x30C030)
        g.rect(SPOT[0], SPOT[1] + 2, 1, 1, WHITE)

    def draw_score(self, g):
        g.text("YOU", 1, 0, BLUE)
        g.text("CPU", 63, 0, 0xFF3030, align="right")
        g.text("{}-{}".format(sum(self.you), sum(self.cpu)), 32, 0, WHITE, align="center")
        page = (max(1, len(self.you)) - 1) // 5 * 5      # sudden death: a fresh row of dots
        for k in range(5):
            for lst, x0 in ((self.you, 1), (self.cpu, 45)):
                col = 0x303030
                if page + k < len(lst):
                    col = 0x00E436 if lst[page + k] else 0xFF2020
                g.rect(x0 + k * 4, 7, 2, 2, col)

    def draw_keeper(self, g, dive, x_mid=32):
        if dive == "LEFT":
            g.icon(KEEPER_DIVE, 14, LINE_Y - 5)
        elif dive == "RIGHT":
            g.icon(KEEPER_DIVE, 42, LINE_Y - 5)
        else:
            g.icon(KEEPER, x_mid - 2, LINE_Y - 6)

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        s = self.state
        if s == "title":
            g.icon(self.ICON, 16, 1, 2)
            g.text("PENALTY", 32, 35, 0x00E436, font=BIG, align="center")
            g.text("SHOOTOUT", 32, 44, WHITE, align="center")
            g.text("WINS {}".format(self.best), 32, 51, 0x808080, align="center")
            if not ui.bare(ctx, g, "1=GO"):
                ui.hint(g, "B=GO", "X=HELP")
            return
        if s == "end":
            won = self.won
            g.text("YOU WIN!" if won else "CPU WINS", 32, 8, 0x00E436 if won else 0xFF3030, font=BIG, align="center")
            g.text("{} - {}".format(sum(self.you), sum(self.cpu)), 32, 22, WHITE, font=BIG, align="center")
            if won:
                cup = ["aaaaaaa", "a7aaaaa", ".aaaaa.", "..aaa..", "...a...", "..aaa..", ".aaaaa."]
                g.icon(cup, 25, 33, 2)
            if not ui.bare(ctx, g, "1 TWICE=AGAIN"):
                ui.hint(g, "B=AGAIN", "Y=TITLE")
            return
        self.draw_pitch(g)
        self.draw_score(g)
        bx, by = SPOT
        shooting = s in ("aim", "fly") or (s == "result" and self.result_side == "you")
        if shooting:
            # you shoot: the computer keeper waits in the goal
            dive = self.cpu_dive if s in ("fly", "result") else None
            if s == "fly" and self.t < 0.15:
                dive = None
            self.draw_keeper(g, dive)
            if s == "aim":
                ax = int(self.aim)
                g.rect(ax, BAR_Y + 2, 1, LINE_Y - BAR_Y - 2, 0xFFEC27)
                if len(self.cpu) >= 5 and self.t < 1.5:
                    g.rect(0, 33, 64, 9, 0)
                    g.text("SUDDEN DEATH!", 32, 35, 0xFF4040, align="center")
                if not ui.bare(ctx, g, "1 = SHOOT"):
                    g.text("B = SHOOT", 32, 58, 0xFFEC27, align="center")
                g.icon(STRIKER, bx - 6, by - 5)
            else:
                f = min(1, self.t / 0.5) if s == "fly" else 1
                bx = int(SPOT[0] + (self.target - SPOT[0]) * f)
                by = int(SPOT[1] + (self.target_y - SPOT[1]) * f)
            g.icon(BALL, bx - 1, by - 1)
        else:
            # you are the keeper (blue): the red striker runs up
            dive = self.dive if s in ("save", "result") else None
            self.draw_keeper(g, dive)
            if s == "wait_kick":
                run = min(1, self.t / max(0.1, self.kick_at))
                g.icon(CPU_STRIKER, bx - 14 + int(8 * run), by - 5)
                g.icon(BALL, bx - 1, by - 1)
                if self.early:
                    g.text("TOO EARLY!", 32, 58, 0xFF4040, align="center")
                else:
                    g.text("DIVE ON !  < ^ >", 32, 58, 0xFFEC27, align="center")
            else:
                f = min(1, self.t / self.travel) if s == "save" else 1
                bx = int(SPOT[0] + (self.target - SPOT[0]) * f)
                by = int(SPOT[1] + (self.target_y - SPOT[1]) * f)
                g.icon(BALL, bx - 1, by - 1)
                if s == "save" and self.t < 0.25:
                    g.text("!", 32, 40, 0xFF2020, font=BIG, align="center")
        if s == "result":
            good = self.msg in ("GOAL!", "SAVED!", "MISSED!")
            g.rect(0, 46, 64, 11, 0)
            g.text(self.msg, 32, 48, 0x00E436 if good else 0xFF3030, font=BIG, align="center")
            if self.result_side == "cpu" and self.react_ms is not None:
                g.text("{} MS".format(self.react_ms), 32, 58, 0x909090, align="center")
