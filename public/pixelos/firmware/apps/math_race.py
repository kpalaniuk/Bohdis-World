# math_race.py - MATH RACE: Dad vs Bohdi, same question, fastest right answer scores.
#
# Each player answers on their OWN controller (X top, Y left, A right, B bottom).
# A wrong answer locks you out until the next question, and the other player gets 8 more
# seconds at most. First to 10 wins.
# Setup screen: UP/DOWN pick a line, LEFT/RIGHT (or L/R, or A) change it, START = go
# (or B on START!). B on another line = next line. Y = menu.
# Race again (B) and it counts who has won the most races.
# Handicap: Dad has to wait 1-3 seconds before he can answer, or Bohdi starts with points.
import random
from pixelos import mathq, ui
from pixelos.font import BIG
from pixelos.gfx import WHITE, BLUE, YELLOW

ROUND_SECONDS = 20
LAST_SECONDS = 8      # time left once one player is locked out
TOO_SOON = 0.4        # s: nobody can read that fast, so it was a press for the last question
LEVELS = (("EASY", 1), ("MEDIUM", 4), ("HARD", 8))
TARGETS = (5, 10, 15)
HANDICAPS = (("EVEN", 0, 0), ("DAD 1S", 1000, 0), ("DAD 2S", 2000, 0),
             ("DAD 3S", 3000, 0), ("{} +2", 0, 2), ("{} +4", 0, 4))   # {} = your name
ROWS = ("TYPE", "TO", "LEVEL", "HCAP", "DAD", "START!")


class App:
    HELP = (("X Y A B", "ANSWER"), ("FASTEST", "+1"), ("WRONG", "LOCKED"), ("YOU NEED", "2 PADS"))
    ARCADE = False     # the big buttons do nothing here, so don't spend time on them
    dirty = True       # False = nothing changed, don't draw again (more time for buttons)
    NAME = "MATH RACE"
    COLOR = 0xFFC000
    ICON = [
        "................",
        ".CCCC......AAAA.",
        ".C..C......A..A.",
        ".CCCC......AAAA.",
        "..CC........AA..",
        "................",
        "..7..........7..",
        ".777...777..777.",
        "..7....777...7..",
        "................",
        "......7777......",
        "......7..7......",
        "........7.......",
        ".......7........",
        ".......7........",
        "................",
    ]

    def start(self, ctx):
        self.state = "setup"
        self.row = 0
        self.opt = ctx.store.section("race_opts")
        for k, v in (("cat", 2), ("to", 1), ("lvl", 1), ("hcap", 0), ("dad", 2)):
            self.opt.setdefault(k, v)
        self.t = 0
        self.msg = None
        self.wins = [0, 0]        # races won since you opened the game

    def resumed(self, ctx):
        self.dirty = True
        if self.state == "ask":   # no thinking while the clock stands still: a new question
            self.race.q = self.new_q()
            self.out = {1: None, 2: None}

    def me(self, ctx):
        return (ctx.settings.get("name") or "BOHDI")[:6]

    def names(self, ctx):
        me = self.me(ctx)
        dad = self.opt["dad"]
        return {dad: "DAD", (1 if dad == 2 else 2): me}

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        self.t += dt
        self.dirty = True
        if self.state == "setup":
            return self.update_setup(ctx, inp)
        if self.state == "count":
            n = int(self.t / ui.COUNT_STEP)
            if n >= 3:
                self.next_round(ctx)
            elif n >= self.count:
                self.count = n + 1
                ctx.sound.beep(659, 60)
            return None
        if self.state == "ask":
            return self.update_ask(ctx, inp, dt)
        if self.state == "between":
            if self.t > (1.6 if self.race.round_winner else 2.6):     # nobody? time to see why
                if self.race.winner():
                    self.wins[self.race.winner() - 1] += 1
                    self.state = "won"
                    self.t = 0
                    ctx.sound.ui("win")
                else:
                    self.next_round(ctx)
        elif self.state == "won":
            if self.t > 1.5 and (inp.hit("B") or inp.hit("A") or inp.hit("START")):
                self.begin(ctx)
            elif self.t > 1.5 and inp.hit("Y"):
                self.state = "setup"
        return None

    def update_setup(self, ctx, inp):
        o = self.opt
        if inp.rep("DOWN"):
            self.row = (self.row + 1) % len(ROWS)
        if inp.rep("UP"):
            self.row = (self.row - 1) % len(ROWS)
        start_row = ROWS[self.row] == "START!"
        d = 1 if inp.rep("RIGHT") or inp.hit("R") or (inp.hit("A") and not start_row) else \
            (-1 if inp.rep("LEFT") or inp.hit("L") else 0)
        if self.msg and inp.any_pad_hit():
            self.msg = None
        if d:
            ctx.sound.ui("change", 2 * d)
            key = ROWS[self.row]
            if key == "TYPE":
                o["cat"] = (o["cat"] + d) % len(mathq.RACE_CATS)
            elif key == "TO":
                o["to"] = (o["to"] + d) % len(TARGETS)
            elif key == "LEVEL":
                o["lvl"] = (o["lvl"] + d) % len(LEVELS)
            elif key == "HCAP":
                o["hcap"] = (o["hcap"] + d) % len(HANDICAPS)
            elif key == "DAD":
                o["dad"] = 1 if o["dad"] == 2 else 2
                self.wins = [self.wins[1], self.wins[0]]
        if (start_row and (inp.hit("B") or inp.hit("A"))) or inp.hit("START"):
            self.begin(ctx)
        elif inp.hit("B"):
            self.row += 1
            ctx.sound.ui("move")
        elif inp.hit("Y"):
            return "menu"
        return None

    def begin(self, ctx):
        n = ui.missing_pad(ctx)
        if n:
            self.msg, self.state = "PLUG IN PAD {}".format(n), "setup"
            ctx.sound.ui("error")
            return
        o = self.opt
        _, delay, head = HANDICAPS[o["hcap"]]
        self.race = mathq.Race(TARGETS[o["to"]], o["dad"], delay, head)
        self.kinds = mathq.RACE_CATS[o["cat"]][1]
        self.d = LEVELS[o["lvl"]][1]
        self.round = 0
        self.fresh = mathq.Fresh(random)
        ctx.store.save()          # remember the setup for next time
        self.state = "count"
        self.t = self.count = 0

    def new_q(self):
        kind = self.kinds[random.randint(0, len(self.kinds) - 1)]
        return self.fresh.make(kind, self.d + self.round // 6)

    def next_round(self, ctx):
        self.round += 1
        self.race.new_round(self.new_q(), ctx.now)
        self.out = {1: None, 2: None}      # wrong picks, per player
        self.state = "ask"
        self.t = 0
        self.left = self.limit = ROUND_SECONDS
        ctx.sound.beep(1319, 60)

    def update_ask(self, ctx, inp, dt):
        r = self.race
        before = self.left
        self.left -= dt
        self.dirty = int(self.left * 10) != int(before * 10) or inp.any_pad_hit()
        if self.t < TOO_SOON:
            return
        for player, pad in ((1, inp.p1), (2, inp.p2)):
            pick = ui.button_for(pad)
            if pick is None:
                continue
            res = r.buzz(player, pick, ctx.now)
            if res == "score":
                ctx.sound.ui("score", 5 * (player - 1))     # each player has their own ding
            elif res == "wrong":
                self.out[player] = pick
                self.left = self.limit = min(self.left, LAST_SECONDS)
                ctx.sound.ui("error")
            elif res == "wait":
                ctx.sound.ui("tick")
            if r.done:
                break
        if not r.done and self.left <= 0:
            r.timeout()
        if r.done:
            self.state = "between"
            self.dirty = True
            self.t = 0

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.state == "setup":
            return self.draw_setup(ctx, g)
        if self.state == "won":
            return self.draw_won(ctx, g)
        r = self.race
        names = self.names(ctx)
        col = {1: BLUE, 2: YELLOW}
        if self.state == "count":
            g.text(names[1], 32, 4, col[1], font=BIG, align="center")
            g.text("VS", 32, 14, WHITE, align="center")
            ui.count_in(g, self.t, 26)
            g.text(names[2], 32, 47, col[2], font=BIG, align="center")
            g.text("FIRST TO {}".format(r.target), 32, 58, 0x909090, align="center")
            return
        # split-screen score: P1 left in blue, P2 right in yellow, bars grow toward the middle
        g.text("{} {}".format(names[1][:5], r.scores[0]), 0, 0, col[1])
        g.text("{} {}".format(r.scores[1], names[2][:5]), 64, 0, col[2], align="right")
        g.bar(0, 6, 31, 2, r.scores[0] / r.target, col[1])
        w = int(31 * min(1, r.scores[1] / r.target))
        g.rect(33, 6, 31, 2, 0x202020)
        g.rect(64 - w, 6, w, 2, col[2])
        ui.question(g, r.q, 10)
        dad = r.dad
        wait = (r.dad_delay_ms - (ctx.now - r.start)) / max(1, r.dad_delay_ms) if r.dad_delay_ms else 0
        out = set()
        for p in (1, 2):
            if self.out[p] is not None:
                out.add(mathq.BUTTONS[self.out[p]])
        reveal = self.state == "between"
        ui.options(g, r.q, 25, out=out if not reveal else (), reveal=reveal)
        # who is locked out / Dad's wait bar / round timer
        y = 49
        for p, x in ((1, 1), (2, 63)):
            if p in r.locked and not reveal:
                g.text("LOCKED", x, y, 0x804040, align="left" if p == 1 else "right")
        if wait > 0 and self.state == "ask":
            g.bar(33 if dad == 2 else 0, 55, 31, 2, wait, 0xFF6000)
        if self.state == "ask":
            left = self.left / self.limit
            g.bar(0, 62, 64, 2, left, ui.timer_color(left), back=0)
        if self.state == "between":
            if r.round_winner:
                c = col[r.round_winner]
                g.box(0, 9, 64, 55, c) if (ctx.now // 120) % 2 else None
                g.text("+1 " + names[r.round_winner], 32, 56, c, align="center")
            else:
                g.text("NOBODY!", 32, 50, 0x909090, align="center")
                g.text(r.q.full(), 32, 57, WHITE, align="center")

    def draw_setup(self, ctx, g):
        o = self.opt
        g.text("MATH RACE", 32, 0, 0xFFC000, font=BIG, align="center")
        vals = (mathq.RACE_CATS[o["cat"]][0], str(TARGETS[o["to"]]), LEVELS[o["lvl"]][0],
                HANDICAPS[o["hcap"]][0].format(self.me(ctx)), "P{}".format(o["dad"]), "")
        for i, key in enumerate(ROWS):
            y = 9 + i * 8
            sel = i == self.row
            if sel:
                g.rect(0, y - 1, 64, 7, 0x002050)
            if key == "START!":
                g.text("START!", 32, y, 0x00FF60 if sel else 0x00A040, align="center")
                continue
            g.text(key, 1, y, WHITE if sel else 0x808080)
            g.text(vals[i], 63, y, 0xFFEC27 if sel else 0xA0A0A0, align="right")

        if ui.bare(ctx, g, "PLUG IN 2 PADS"):
            pass
        elif self.msg:
            g.text(self.msg, 32, 58, 0xFF4040, align="center")
        else:
            ui.hint(g, "A=CHANGE", "X=HELP")

    def draw_won(self, ctx, g):
        r = self.race
        w = r.winner()
        names = self.names(ctx)
        c = BLUE if w == 1 else YELLOW
        # trophy
        cup = ["aaaaaaa", "a7aaaaa", ".aaaaa.", "..aaa..", "...a...", "..aaa..", ".aaaaa."]
        g.icon(cup, 25, 3, 2)
        g.text(names[w], 32, 21, c, font=BIG, align="center")
        g.text("WINS!", 32, 30, c, font=BIG, align="center")
        g.text("{} - {}".format(r.scores[0], r.scores[1]), 32, 41, WHITE, align="center")
        if sum(self.wins) > 1:
            g.text("RACES {} - {}".format(*self.wins), 32, 49, 0xFFEC27, align="center")
        for k in range(10):     # confetti
            x = (k * 37 + int(self.t * 25) * (k % 3 + 1)) % 64
            y = (k * 11 + int(self.t * 40)) % 64
            g.px(x, y, (0xFF004D, 0x00E436, 0x29ADFF, 0xFFEC27)[k % 4])
        ui.hint(g, "B=AGAIN", "Y=SETUP")
