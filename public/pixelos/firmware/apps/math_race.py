# math_race.py - MATH RACE: Dad vs Bohdi, same question, fastest right answer scores.
#
# Each player answers on their OWN controller (X top, Y left, A right, B bottom).
# A wrong answer locks you out until the next question. First to 10 wins.
# Setup screen: UP/DOWN pick a line, LEFT/RIGHT change it, A on START!
# Handicap: Dad has to wait 1-3 seconds before he can answer, or Bohdi starts with points.
import random
from pixelos import mathq, ui
from pixelos.font import BIG
from pixelos.gfx import WHITE, BLUE, YELLOW

ROUND_SECONDS = 20
LEVELS = (("EASY", 1), ("MEDIUM", 4), ("HARD", 8))
TARGETS = (5, 10, 15)
HANDICAPS = (("EVEN", 0, 0), ("DAD 1S", 1000, 0), ("DAD 2S", 2000, 0),
             ("DAD 3S", 3000, 0), ("BOHDI +2", 0, 2), ("BOHDI +4", 0, 4))
ROWS = ("TYPE", "TO", "LEVEL", "HCAP", "DAD", "START!")


class App:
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
        for k, v in (("cat", 6), ("to", 1), ("lvl", 1), ("hcap", 0), ("dad", 2)):
            self.opt.setdefault(k, v)
        self.t = 0
        self.flash = None

    def names(self, ctx):
        me = (ctx.settings.get("name") or "BOHDI")[:6]
        dad = self.opt["dad"]
        return {dad: "DAD", (1 if dad == 2 else 2): me}

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        self.t += dt
        if self.state == "setup":
            return self.update_setup(ctx, inp)
        if self.state == "ask":
            return self.update_ask(ctx, inp)
        if self.state == "between":
            if self.t > 1.6:
                if self.race.winner():
                    self.state = "won"
                    self.t = 0
                    ctx.sound.tune([(523, 120), (659, 120), (784, 120), (1047, 360)])
                else:
                    self.next_round(ctx)
        elif self.state == "won":
            if self.t > 1.5 and (inp.hit("A") or inp.hit("START")):
                self.state = "setup"
            elif self.t > 1.5 and inp.hit("B"):
                return "menu"
        return None

    def update_setup(self, ctx, inp):
        o = self.opt
        if inp.rep("DOWN"):
            self.row = (self.row + 1) % len(ROWS)
        if inp.rep("UP"):
            self.row = (self.row - 1) % len(ROWS)
        d = 1 if inp.rep("RIGHT") else (-1 if inp.rep("LEFT") else 0)
        if d:
            ctx.sound.beep(700, 25)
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
        if (inp.hit("A") and ROWS[self.row] == "START!") or inp.hit("START"):
            self.begin(ctx)
        elif inp.hit("B"):
            return "menu"
        return None

    def begin(self, ctx):
        o = self.opt
        _, delay, head = HANDICAPS[o["hcap"]]
        self.race = mathq.Race(TARGETS[o["to"]], o["dad"], delay, head)
        self.kinds = mathq.RACE_CATS[o["cat"]][1]
        self.d = LEVELS[o["lvl"]][1]
        self.round = 0
        ctx.store.save()          # remember the setup for next time
        self.next_round(ctx)

    def next_round(self, ctx):
        kind = self.kinds[random.randint(0, len(self.kinds) - 1)]
        self.round += 1
        q = mathq.make(kind, self.d + self.round // 6, random)
        self.race.new_round(q, ctx.now)
        self.out = {1: None, 2: None}      # wrong picks, per player
        self.state = "ask"
        self.t = 0
        self.flash = None
        ctx.sound.beep(880, 40)

    def update_ask(self, ctx, inp):
        r = self.race
        for player, pad in ((1, inp.p1), (2, inp.p2)):
            pick = ui.button_for(pad)
            if pick is None:
                continue
            res = r.buzz(player, pick, ctx.now)
            if res == "score":
                ctx.sound.tune([(784, 70), (1047, 140)])
                self.flash = player
            elif res == "wrong":
                self.out[player] = pick
                ctx.sound.tune([(200, 150)])
            elif res == "wait":
                ctx.sound.beep(120, 40)
            if r.done:
                break
        if not r.done and self.t > ROUND_SECONDS:
            r.timeout()
        if r.done:
            self.state = "between"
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
            if p in r.locked:
                g.text("LOCKED", x, y, 0x804040, align="left" if p == 1 else "right")
        if wait > 0 and self.state == "ask":
            g.bar(33 if dad == 2 else 0, 55, 31, 2, wait, 0xFF6000)
        left = 1 - self.t / ROUND_SECONDS if self.state == "ask" else 0
        g.bar(0, 62, 64, 2, left, 0x404040, back=0)
        if self.state == "between":
            if r.round_winner:
                c = col[r.round_winner]
                g.box(0, 0, 64, 64, c) if (ctx.now // 120) % 2 else None
                g.text("+1 " + names[r.round_winner], 32, 56, c, align="center")
            else:
                g.text("NOBODY!", 32, 56, 0x909090, align="center")

    def draw_setup(self, ctx, g):
        o = self.opt
        g.text("MATH RACE", 32, 0, 0xFFC000, font=BIG, align="center")
        vals = (mathq.RACE_CATS[o["cat"]][0], str(TARGETS[o["to"]]), LEVELS[o["lvl"]][0],
                HANDICAPS[o["hcap"]][0], "P{}".format(o["dad"]), "")
        for i, key in enumerate(ROWS):
            y = 10 + i * 8
            sel = i == self.row
            if sel:
                g.rect(0, y - 1, 64, 7, 0x002050)
            if key == "START!":
                g.text("START!", 32, y, 0x00FF60 if sel else 0x00A040, align="center")
                continue
            g.text(key, 1, y, WHITE if sel else 0x808080)
            g.text(vals[i], 63, y, 0xFFEC27 if sel else 0xA0A0A0, align="right")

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
        for k in range(10):     # confetti
            x = (k * 37 + int(self.t * 25) * (k % 3 + 1)) % 64
            y = (k * 11 + int(self.t * 40)) % 64
            g.px(x, y, (0xFF004D, 0x00E436, 0x29ADFF, 0xFFEC27)[k % 4])
        ui.hint(g, "A=AGAIN", "B=MENU")
