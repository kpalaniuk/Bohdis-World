# penalty.py - PENALTY SHOOTOUT. 1 player against the computer, or 2 players on one screen.
# Swap kicker and goalie after every kick. Best of 5, then sudden death.
#
# KICKER: 1. Stop the sliding marker with B or A. Everybody sees this. GREEN = hard and into the
#            corner, YELLOW = okay, RED = slow, and it often misses.
#         2. Then you run up. SECRETLY hold the d-pad: LEFT RIGHT UP DOWN or a corner. What you hold
#            (or pressed last) when the foot hits the ball counts. So change your mind, or fake!
#         You have 8 seconds. Too slow = a weak kick.
# GOALIE: dive with the d-pad, or with Y A X B (left right up down), or with L / R.
#         BOTH hands the same way = BIG DIVE. It reaches the post, but it is slower and you can't
#         change it. A one-hand dive can be changed once.
#         Dive before the kick and the kicker sees it!
# 1 PLAYER: tilt the clock left / right to dive too. The computer gets better when you win.
# BIG GREEN BUTTONS (1 player): kicking 2 = aim, 1 = kick. Goalie 1 / 2 = big dive left / right.
import random
from pixelos.font import BIG
from pixelos.gfx import WHITE, BLUE, YELLOW, mix
from pixelos import ui

# ---- change these to make your own rules!
KICKS = 5
SHOT_CLOCK = 8.0             # s to stop the marker
RUN_UP = 0.9                 # s from stopping the marker to the kick
FLY = (1.00, 0.72, 0.60)     # s in the air: red, yellow, green. Less than 0.6: nobody can react
GREEN_W, YELLOW_W = 2, 7     # how far from the middle of the meter still counts (LEDs)
JOIN = 0.2                   # s: both hands this close together = one dive
STRETCH = (0.12, 0.30)       # s until a one-hand / two-hand dive is all the way out
GET_UP = (0.55, 1.6)         # s on the grass after diving before the kick
LAG = (0.07, 0.10)           # s: a press gets here a bit late (1 pad / 2 pads taking turns)

POST_L, POST_R, BAR_Y, LINE_Y = 10, 53, 12, 30
SPOT = (31, 46)
BAR_X, BAR_W = 9, 45         # the meter
RED, GREEN, GOLD = 0xFF3030, 0x00E436, 0xFFEC27
GRADES = (("OOPS!", RED), ("OKAY", GOLD), ("PERFECT!", GREEN))

# What the goalie covers: (left, top, right, bottom). Left side only; the right is its mirror.
STAND = (28, 19, 35, 26)     # (a low ball goes through the legs)
REACH = {
    (-1, 0): ((15, 19, 28, 25), (11, 18, 28, 26)),       # (one hand, both hands)
    (-1, -1): ((16, 16, 28, 23), (11, 13, 28, 23)),
    (-1, 1): ((16, 22, 28, 29), (11, 21, 28, 30)),
    (0, -1): ((26, 17, 37, 27), (22, 13, 41, 26)),
    (0, 1): ((25, 20, 38, 30), (21, 19, 42, 30)),
}
AIMS = ((-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1))
ARROWS = {"LEFT": (-1, 0), "RIGHT": (1, 0), "UP": (0, -1), "DOWN": (0, 1)}
RIGHT_HAND = {"Y": (-1, 0), "A": (1, 0), "X": (0, -1), "B": (0, 1), "L": (-1, 0), "R": (1, 0)}

GOALIE = ("...ff...", "...ff...", "7.cccc.7", "cccccccc", "..cccc..", "..cccc..",
          "..5555..", "..5..5..", "..5..5..", "..5..5..", ".77..77.")
JUMPER = ("77....77", "cc.ff.cc", ".ccffcc.", "..cccc..", "..cccc..", "..cccc..",
          "..5555..", "..5..5..", ".55..55.", ".7....7.")
CROUCH = ("....ff....", "....ff....", "..cccccc..", ".cccccccc.", "cc.cccc.cc", "77.5555.77", ".55555555.",
          ".77.55.77.")
KICKER = (("..44..", "..ff..", ".cccc.", "cccccc", "c.cc.c", "..cc..", ".7777.", ".7..7.", ".f..f.", ".5..5."),
          ("..44..", "..ff..", ".cccc.", "cccccc", "c.cc.c", "..cc..", ".7777.", ".7..ff", ".f..5.", ".5...."))
BALL = (".7.", "757", ".7.")
CUP = ("aaaaaaa", "a7aaaaa", ".aaaaa.", "..aaa..", "...a...", "..aaa..", ".aaaaa.")


def shirt(rows, c):
    return [r.replace("c", c) for r in rows]


def spot_for(aim, grade):
    """Where a kick goes if it is on target."""
    dx, dy = aim
    r = random.randint
    x = 31 + r(0, 1)
    if dx:
        x = (r(17, 21), r(15, 17), 13)[grade]
        if dx > 0:
            x = 63 - x
    if dy < 0:
        y = (r(18, 20), r(16, 18), 15)[grade]
    elif dy > 0:
        y = (r(26, 27), r(26, 28), 29)[grade]
    else:
        y = r(21, 23)
    return x, y


class Goalie:
    """The goalie's body: where the hands are, and which buttons made it dive."""

    def __init__(self):
        self.t = 0
        self.stand()

    def stand(self):
        self.dive = None              # (dx, dy)
        self.big = False
        self.start = 0                # when this dive began
        self.first = None             # the hand that moved first: 0 = d-pad, 1 = the other
        self.hands = [set(), set()]
        self.changed = False
        self.old = STAND

    def box(self, t=None):
        """What the goalie covers right now (or at time t)."""
        if self.dive is None:
            return STAND
        dx, dy = self.dive
        a, b, c, d = REACH[(-abs(dx), dy)][self.big]
        if dx > 0:
            a, c = 63 - c, 63 - a
        f = ((self.t if t is None else t) - self.start) / STRETCH[self.big]
        f = 0 if f < 0 else (1 if f > 1 else f)
        return tuple([p + (q - p) * f for p, q in zip(self.old, (a, b, c, d))])

    def stops(self, x, y):
        a, b, c, d = self.box()
        return a - 1 <= x <= c + 1 and b - 1 <= y <= d + 1      # (1 = half a ball)

    def go(self, dive, big=False):
        self.dive, self.big, self.start = dive, big, self.t

    def press(self, new):
        """new = [arrows, right-hand directions] pressed this frame. True = a new dive."""
        if not new[0] and not new[1]:
            return False
        fresh = self.dive is None
        if not fresh and self.t - self.start > JOIN:
            # too late to join in. One hand: you may change it once.
            if self.big or self.changed or self.meant(new)[0] in (None, self.dive):
                return False
            self.old = self.box()
            self.hands, self.first = [set(), set()], None
            self.changed = fresh = True
        if self.first is None:
            self.first = 0 if new[0] else 1
        self.hands[0] |= new[0]
        self.hands[1] |= new[1]
        dive, big = self.meant(self.hands)
        if dive is None:
            if fresh:
                self.stand()
            return False
        if fresh:
            self.start = self.t
        self.dive, self.big = dive, big and not self.changed
        return fresh

    def meant(self, hands):
        """Two hands -> ((dx, dy), both the same way?). They disagree? The first one wins."""
        way = [(sum([d[0] for d in h]), sum([d[1] for d in h])) for h in hands]
        way = [(max(-1, min(1, x)), max(-1, min(1, y))) for x, y in way]
        a, b = way if not self.first else (way[1], way[0])
        d = (a[0] or b[0], a[1] or b[1])
        if d == (0, 0):
            return None, False
        k = 0 if d[0] else 1
        return d, a[k] == b[k]

    def tick(self, dt, kicked):
        self.t += dt
        if self.dive and not kicked and self.t - self.start > STRETCH[self.big] + GET_UP[self.big]:
            self.stand()


class App:
    HELP = (("HOLD D-PAD", "AIM"), ("", "(SECRETLY!)"), ("B OR A", "KICK"), ("GREEN", "HARD SHOT"),
            ("D-PAD", "DIVE"), ("Y A X B", "DIVE TOO"), ("L R", "DIVE TOO"), ("2 HANDS", "BIG DIVE"),
            ("TILT", "DIVE (1P)"), ("BEST OF", "5 KICKS"))
    ARCADE = True
    TILT = False     # switched on only while you are the goalie against the computer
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
        self.players = 2 if ctx.connected(1) and ctx.connected(2) else 1
        self.msg = None
        self.big = False              # 1 player: playing with the big green buttons?
        self.first = 1                # who kicks first in the next game (they take turns)
        self.easier = 0               # lost against the computer? it goes easier on you
        self.wins = ctx.high("penalty", "wins")
        self.goals = ([], [])         # True = goal, for P1 and P2 (or you and the computer)
        self.kicker = 0
        self.hold = 0                 # s to get ready again after a pause
        self.set_state("title")

    # ---------------------------------------------------------------- helpers
    def set_state(self, s, t=0):
        self.state = s
        self.t = t
        if s in ("title", "end"):
            ui.listen_to_all(self)
            self.TILT = False

    def level(self):
        return max(0, min(6, self.wins - self.easier))

    def cpu(self, who):
        return self.players == 1 and who == 1

    def name(self, who):
        return ("BLUE", "YELLOW")[who]

    def color(self, who):
        return RED if self.cpu(who) else (BLUE, YELLOW)[who]

    def shirt(self, who):
        return "8" if self.cpu(who) else "ca"[who]

    def meter(self, t):
        """Where the marker is: 0 = the left end, 1 = the right end."""
        n = min(4, len(self.goals[0]))
        f = (max(0, t) / (1.0 - 0.05 * n) + self.meter_from) % 2
        return f if f <= 1 else 2 - f

    # ---------------------------------------------------------------- the order of things
    def begin(self, ctx, inp):
        if self.players == 2:
            n = ui.missing_pad(ctx)
            if n:
                self.msg = "PLUG IN PAD {}".format(n)
                ctx.sound.ui("error")
                if self.state != "title":
                    self.set_state("title")
                return
        self.msg = None
        self.big = inp.arcade.any_hit()
        self.one_pad = None if self.big or self.players == 2 else (ui.who(inp) or 1)
        self.ARCADE = self.players == 1       # 2 players: the pads get all the time
        self.goals = ([], [])
        self.kicker = 0 if self.players == 1 else 1 - self.first
        self.first = self.kicker
        self.big_aim = 0
        self.begin_turn()

    def begin_turn(self):
        self.goalie = Goalie()
        self.aim = None               # the kicker's secret
        self.less = 0                 # how long fewer arrows were held than before
        self.grade = None
        self.stopped = 0
        self.meter_from = random.randint(0, 1)
        self.cpu_wait = random.randint(8, 22) / 10
        self.cpu_plan = None
        self.beat = 0
        self.locked = False
        self.lost = None
        self.hold = 0
        self.TILT = self.cpu(self.kicker)
        self.set_state("ready")

    def decided(self):
        """Nobody can catch up any more? -> True"""
        a, b = self.goals
        na, nb, ga, gb = len(a), len(b), sum(a), sum(b)
        if na >= KICKS and nb >= KICKS:
            return na == nb and ga != gb
        return ga > gb + max(0, KICKS - nb) or gb > ga + max(0, KICKS - na)

    def next_turn(self, ctx):
        if self.decided():
            return self.end(ctx)
        self.kicker = 1 - self.kicker
        self.begin_turn()

    def end(self, ctx):
        self.set_state("end")
        self.winner = 0 if sum(self.goals[0]) > sum(self.goals[1]) else 1
        if self.players == 1:
            if self.winner == 0:
                self.easier = 0
                self.wins = ctx.high("penalty", "wins") + 1
                ctx.set_high("penalty", self.wins, "wins")
            else:
                self.easier += 1
        ctx.sound.ui("lose" if self.cpu(self.winner) else "win")

    # ---------------------------------------------------------------- pause: nobody may win by it
    def paused(self, ctx):
        if self.state == "fly" and not self.locked and not self.cpu(1 - self.kicker):
            pads = ctx.inputs.players
            pad = pads[1 - self.kicker] if self.players == 2 else pads[(getattr(self, "one_pad", None) or 1) - 1]
            # the goalie stopped the game to look at the ball: no new dive after that
            self.locked = "START" in pad.eaten or "SELECT" in pad.eaten

    def resumed(self, ctx):
        if self.state in ("aim", "run", "fly"):
            self.hold = 1.0

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        s = self.state
        if s == "title":
            return self.update_title(ctx, inp, dt)
        if s == "end":
            self.t += dt
            if self.t > 1.5 and (inp.hit("B") or inp.hit("A") or inp.hit("START") or inp.arcade.double("B1")):
                self.begin(ctx, inp)
            elif self.t > 1.5 and inp.hit("Y"):
                self.set_state("title")
            return None
        if self.players == 1:                        # listen most to what you are using
            n = ui.who(inp)
            if n:
                self.one_pad, self.big = n, False
            elif inp.arcade.any_hit():
                self.one_pad, self.big = None, True
        elif s in ("ready", "aim", "run"):           # (a ball in the air just lands)
            n = ui.missing_pad(ctx)
            if n:
                self.lost = n
                return None
            if self.lost:                            # it's back: this kick starts again
                self.begin_turn()
                return None
        if s != "result":
            self.watch_kicker(inp, dt)
        if self.hold > 0:
            self.hold -= dt
            return None
        self.t += dt
        if s == "ready":
            if self.t >= 1.6:
                self.set_state("aim")
        elif s == "aim":
            self.goalie.tick(dt, False)
            self.watch_goalie(inp)
            self.do_aim(ctx, inp)
        elif s == "run":
            self.goalie.tick(dt, False)
            self.watch_goalie(inp)
            n = int(self.t / 0.3)
            if n > self.beat:                        # boom... boom...
                self.beat = n
                if n < 3:
                    ctx.sound.tune([(98 + 18 * n, 60)], "soft")
            if self.t >= RUN_UP:
                self.kick(ctx, self.t - RUN_UP)
        elif s == "fly":
            self.goalie.tick(dt, True)
            if not self.locked:
                self.watch_goalie(inp)
            if self.cpu_plan and self.t >= self.cpu_plan[0]:
                self.goalie.go(*self.cpu_plan[1:])
                self.cpu_plan = None
            if self.t >= self.travel:
                self.land(ctx)
        elif s == "result":
            if self.t > 1.8 or (self.t > 0.9 and (inp.hit("B") or inp.hit("A") or inp.arcade.hit("B1"))):
                self.next_turn(ctx)
        return None

    def update_title(self, ctx, inp, dt):
        self.t += dt
        if inp.rep("LEFT") or inp.rep("RIGHT") or inp.arcade.hit("B2"):
            self.players = 3 - self.players
            self.msg = None
            ctx.sound.ui("move")
        if inp.hit("B") or inp.hit("A") or inp.hit("START") or inp.arcade.hit("B1"):
            self.first = 1
            self.begin(ctx, inp)
        elif inp.hit("Y"):
            return "menu"
        return None

    def pad_of(self, inp, who):
        return inp.players[who if self.players == 2 else (self.one_pad or 1) - 1]

    def watch_kicker(self, inp, dt):
        """Remember what the kicker holds or pressed last. Never show it, never make a sound!"""
        if self.cpu(self.kicker) or self.state == "fly":
            return
        if self.players == 1 and inp.arcade.hit("B2"):
            self.big_aim = (self.big_aim + 1) % len(AIMS)
        if self.big:
            self.aim = AIMS[self.big_aim]
            return
        pad = self.pad_of(inp, self.kicker)
        x = y = 0
        new = False
        for b, d in ARROWS.items():
            if pad.down(b):
                x, y = x + d[0], y + d[1]
                new = new or pad.hit(b)
        if (x, y) == (0, 0) or (x, y) == self.aim:
            self.less = 0
        elif new or self.aim is None:
            self.aim, self.less = (x, y), 0
        else:                                        # a thumb leaving a corner lets go of one arrow first
            self.less += dt
            if self.less > 0.15:
                self.aim, self.less = (x, y), 0

    def watch_goalie(self, inp):
        who = 1 - self.kicker
        if self.cpu(who):
            return
        g = self.goalie
        if self.players == 1:
            for b, dx in (("B1", -1), ("B2", 1)):
                if inp.arcade.hit(b) and g.dive is None:
                    g.go((dx, 0), True)
        pad = self.pad_of(inp, who)
        new = [set([d for b, d in ARROWS.items() if pad.hit(b)]),
               set([d for b, d in RIGHT_HAND.items() if pad.hit(b)])]
        if self.players == 1:
            for b in ("LEFT", "RIGHT"):
                if inp.tilt.hit(b):
                    new[1].add(ARROWS[b])
        g.press(new)

    def do_aim(self, ctx, inp):
        left = SHOT_CLOCK - self.t
        if self.cpu(self.kicker):
            if self.t >= self.cpu_wait:
                lv = self.level()
                r = random.random()
                self.grade = 2 if r < 0.10 + 0.05 * lv else (0 if r > 0.75 + 0.03 * lv else 1)
                self.stopped = 0.5 + random.choice((-1, 1)) * ((GREEN_W + YELLOW_W) / 2, 1, 0)[self.grade] / BAR_W \
                    if self.grade else random.choice((0.1, 0.9))
                self.run_up(ctx)
            return
        pad = self.pad_of(inp, self.kicker)
        if pad.hit("B") or pad.hit("A") or (self.players == 1 and inp.arcade.hit("B1")):
            self.stopped = self.meter(self.t - LAG[self.players - 1])
            off = abs(self.stopped - 0.5) * BAR_W
            self.grade = 2 if off <= GREEN_W + 0.5 else (1 if off <= YELLOW_W + 0.5 else 0)
            self.run_up(ctx)
        elif left <= 0:
            self.stopped, self.grade = self.meter(self.t), 0
            self.run_up(ctx)
        elif left < 3 and int(left) != self.beat - 10:
            self.beat = int(left) + 10
            ctx.sound.ui("tick")

    def run_up(self, ctx):
        self.beat = 0
        ctx.sound.tune([(80, 60)], "soft")
        self.set_state("run")

    def kick(self, ctx, late=0):
        self.travel = FLY[self.grade]
        g = self.goalie
        if self.cpu(self.kicker):
            lv = self.level()
            self.travel *= 1.2 - lv * 0.03
            ways = list(AIMS) if lv > 1 else [a for a in AIMS if not (a[0] and a[1])]
            if g.dive and g.t - g.start > 0.25:      # you moved too early: it shoots the other way
                ways = [a for a in ways if a[0] != g.dive[0]]
            self.aim = random.choice(ways)
        aim = self.aim or (0, 0)
        self.target = spot_for(aim, self.grade)
        self.miss = None
        if random.random() < (0.4, 0.05 + (0.04 if aim[1] < 0 else 0), 0)[self.grade]:
            x, y = self.target
            if aim[0] and (aim[1] >= 0 or random.random() < 0.5):
                self.miss = random.choice(("POST!", "WIDE!"))
                x = POST_L if self.miss == "POST!" else 5
                x = 63 - x if aim[0] > 0 else x
            else:
                self.miss = random.choice(("BAR!", "OVER!"))
                y = BAR_Y if self.miss == "BAR!" else 8
            self.target = (x, y)
        self.react_ms = None
        self.guessed = g.dive is not None
        if self.cpu(1 - self.kicker):
            self.plan_dive(aim)
        ctx.sound.tune([(16, 60)], "noise")
        self.set_state("fly", late)

    def plan_dive(self, aim):
        """The computer goalie: sometimes it sees where the ball goes, sometimes it guesses."""
        lv = self.level()
        if random.random() < (0.45, 0.16, 0.08)[self.grade] + 0.04 * lv:
            if aim != (0, 0):
                self.cpu_plan = (self.travel - 0.26, aim, self.grade == 2 or random.random() < 0.5)
        elif random.random() < 0.9:                  # (or it just stands there)
            self.cpu_plan = (random.randint(2, 25) / 100, random.choice(AIMS), random.random() < 0.3 + 0.1 * lv)

    def land(self, ctx):
        g = self.goalie
        ok = False
        if self.miss:
            self.msg2 = self.miss
        elif g.stops(*self.target):
            self.msg2 = "BIG SAVE!" if g.big else "SAVED!"
        else:
            self.msg2, ok = "GOAL!", True
        if g.dive and not self.guessed:
            self.react_ms = int(1000 * (self.travel - (g.t - g.start)))
        self.goals[self.kicker].append(ok)
        self.good = ok if not self.cpu(self.kicker) else not ok      # (against the computer)
        if self.players == 1:
            ctx.sound.ui("score" if self.good else "error")
        else:
            ctx.sound.ui("score" if ok else ("error" if self.miss else "save"))
        self.set_state("result")

    # ---------------------------------------------------------------- drawing
    def draw_pitch(self, g, flash):
        for y in range(LINE_Y + 1, 64, 4):           # grass with mown stripes
            g.rect(0, y, 64, 4, 0x005010 if (y // 4) % 2 else 0x003808)
        net = 0x606078 if flash else 0x303040
        for x in range(POST_L + 3, POST_R, 3):
            g.rect(x, BAR_Y + 1, 1, LINE_Y - BAR_Y, net)
        for y in range(BAR_Y + 3, LINE_Y + 1, 3):
            g.rect(POST_L + 1, y, POST_R - POST_L - 1, 1, net)
        g.rect(POST_L, BAR_Y, 1, LINE_Y - BAR_Y + 1, WHITE)
        g.rect(POST_R, BAR_Y, 1, LINE_Y - BAR_Y + 1, WHITE)
        g.rect(POST_L, BAR_Y, POST_R - POST_L + 1, 1, WHITE)
        g.rect(0, LINE_Y + 1, 64, 1, 0x30C030)

    def draw_score(self, g):
        a, b = self.goals
        one = self.players == 1
        g.text("YOU" if one else "P1", 1, 0, self.color(0))
        g.text("CPU" if one else "P2", 63, 0, self.color(1), align="right")
        g.text("{}-{}".format(sum(a), sum(b)), 32, 0, WHITE, align="center")
        playing = self.state != "result"
        n = max(len(a), len(b)) - (0 if playing and len(a) == len(b) else 1)
        page = max(0, n) // 5 * 5                    # sudden death: a fresh row of dots
        for who, x0 in ((0, 1), (1, 45)):
            lst = self.goals[who]
            for k in range(5):
                col = 0x303030
                if page + k < len(lst):
                    col = GREEN if lst[page + k] else 0xFF2020
                elif playing and who == self.kicker and page + k == len(lst) and int(self.t * 3) % 2 == 0:
                    col = WHITE                      # this kick
                g.rect(x0 + k * 4, 7, 2, 2, col)

    def draw_goalie(self, g):
        k, c = self.goalie, self.shirt(1 - self.kicker)
        a, b, r, d = [int(v + 0.5) for v in k.box()]
        if k.dive is None:
            sway = int(self.t * 2.5) % 2 if self.state in ("aim", "run") else 0
            return g.icon(shirt(GOALIE, c), 28 - sway, LINE_Y - 10)
        dx, dy = k.dive
        if not dx:
            if dy < 0:
                g.icon(shirt(JUMPER, c), 28, b)
            else:
                g.icon(shirt(CROUCH, c), 27, LINE_Y - 7)
            if k.big:                                # arms wide
                col = self.color(1 - self.kicker)
                y = b + 1 if dy < 0 else LINE_Y - 3
                g.rect(a, y, r - a + 1, 2, col)
                g.rect(a, y - 1, 2, 4, WHITE)
                g.rect(r - 1, y - 1, 2, 4, WHITE)
            return
        # a side dive: feet near the middle, hands at the end of the reach
        col = self.color(1 - self.kicker)
        hx = a if dx < 0 else r
        hy = (b + d) // 2
        fx, fy = (34, LINE_Y - 3) if dx < 0 else (29, LINE_Y - 3)
        if dy > 0:
            fy = LINE_Y - 1
        n = abs(hx - fx)
        for i in range(0, n + 1):                    # legs, body, arms: one slanted line, 3 thick
            f = i / max(1, n)
            x, y = fx + (hx - fx) * i // max(1, n), int(fy + (hy - fy) * f + 0.5)
            if f < 0.35:
                g.rect(x, y - 1, 1, 2, 0x5F574F)
            elif f < 0.72:
                g.rect(x, y - 2, 1, 4, col)
            else:
                g.rect(x, y - 1, 1, 2, col)
        x, y = int(fx + (hx - fx) * 0.76), int(fy + (hy - fy) * 0.76)
        g.rect(x - 1, y - 4, 3, 3, 0xFFCCAA)
        s = 1 if dx < 0 else -1
        if k.big:                                    # both hands: gloves spread out
            for yy in (b + 1, d - 2):
                g.line(int(fx + (hx - fx) * 0.7), y, hx + s, yy, col)
                g.rect(min(hx, hx + s), yy, 2, 2, WHITE)
        else:
            g.rect(min(hx, hx + s), hy - 1, 2, 3, WHITE)

    def draw_meter(self, g):
        mid = BAR_X + BAR_W // 2
        g.rect(BAR_X - 1, 49, BAR_W + 2, 6, 0)
        g.rect(BAR_X, 50, BAR_W, 4, 0x701010)
        g.rect(mid - YELLOW_W, 50, 2 * YELLOW_W + 1, 4, 0x907000)
        g.rect(mid - GREEN_W, 50, 2 * GREEN_W + 1, 4, 0x00C030)
        f = self.stopped if self.state == "run" else self.meter(self.t if self.state == "aim" else 0)
        g.rect(BAR_X + int(f * (BAR_W - 1) + 0.5), 48, 1, 8, WHITE)
        if self.state == "aim" and not self.cpu(self.kicker):         # the shot clock
            left = max(0, 1 - self.t / SHOT_CLOCK)
            g.rect(BAR_X, 56, int(BAR_W * left + 0.5), 1, ui.timer_color(left))

    def draw_hints(self, ctx, g):
        g.rect(0, 57, 64, 7, 0)
        if self.state == "run":
            word, col = GRADES[self.grade]
            return g.text(word, 32, 58, col, align="center")
        k = self.kicker
        if self.players == 1:
            if k == 1:
                text = "1 = <   2 = >" if self.big else "WAIT... DIVE!"
            else:
                text = "2=AIM 1=KICK" if self.big else ("HOLD D-PAD: AIM", "B = KICK")[int(self.t / 1.5) % 2]
            if not self.big or not ctx.now // 2000 % 2 or not ui.bare(ctx, g, text):
                g.text(text, 32, 58, GOLD, align="center")
            return
        a, b = ("D-PAD=AIM", "B=KICK")[int(self.t / 1.5) % 2], "DIVE"
        ha, hb = (a, b) if k == 0 else (b, a)
        g.text(ha, 1, 58, BLUE)
        g.text(hb, 63, 58, YELLOW, align="right")

    def draw_title(self, ctx, g):
        two = self.players == 2
        g.text("PENALTY", 32, 1, GREEN, font=BIG, align="center")
        g.text("SHOOTOUT", 32, 10, WHITE, align="center")
        g.icon(self.ICON, 24, 17)
        g.icon(shirt(KICKER[int(self.t * 2) % 2], "c"), 8, 22)
        g.icon(shirt(GOALIE, "a" if two else "8"), 48, 21)
        g.text("< {} PLAYER{} >".format(self.players, "S" if two else ""), 32, 36, WHITE, align="center")
        if two:
            g.text("KICK AND SAVE", 32, 43, GOLD, align="center")
            g.text("BEST OF 5", 32, 50, 0x909090, align="center")
        else:
            g.text("CPU LEVEL {}".format(self.level() + 1), 32, 43, RED, align="center")
            g.text("WINS {}".format(self.wins), 32, 50, 0x909090, align="center")
        if self.msg:
            g.text(self.msg, 32, 58, 0xFF4040, align="center")
        elif not ui.bare(ctx, g, "1=GO"):
            ui.hint(g, "B=GO", "X=HELP")

    def draw_end(self, ctx, g):
        w = self.winner
        c = self.color(w)
        if self.players == 1:
            g.text("CPU WINS" if w else "YOU WIN!", 32, 8, c if w else GREEN, font=BIG, align="center")
        else:
            g.text(self.name(w), 32, 2, c, font=BIG, align="center")
            g.text("WINS!", 32, 11, c, font=BIG, align="center")
        g.text("{} - {}".format(sum(self.goals[0]), sum(self.goals[1])), 32, 22, WHITE, font=BIG, align="center")
        if not self.cpu(w):
            g.icon(CUP, 25, 33, 2)
            g.icon(shirt(GOALIE, self.shirt(w)), 8, 36)
            g.icon(shirt(KICKER[0], self.shirt(w)), 48, 37)
        if self.t > 1.5 and not ui.bare(ctx, g, "1 TWICE=AGAIN"):
            ui.hint(g, "B=AGAIN", "Y=TITLE")

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        s, k = self.state, self.kicker
        if s == "title":
            return self.draw_title(ctx, g)
        if s == "end":
            return self.draw_end(ctx, g)
        self.draw_pitch(g, s == "result" and self.msg2 == "GOAL!" and self.t < 0.8 and int(self.t * 10) % 2 == 0)
        self.draw_score(g)
        self.draw_goalie(g)
        x, y = SPOT
        if s in ("ready", "aim", "run"):
            if self.players == 1 and k == 0 and s != "ready" and self.aim:
                self.draw_ring(g)                    # only the computer is watching: show the aim
            f = self.t / RUN_UP if s == "run" else 0
            step = int(f * 6) % 2 if s == "run" else 0
            g.icon(shirt(KICKER[step], self.shirt(k)), x - 20 + int(14 * min(1, f)), y - 8)
        else:
            f = min(1, self.t / self.travel) if s == "fly" else 1
            tx, ty = self.target
            for back, col in ((0.16, 0x406040), (0.08, 0x90A090)):       # a little tail
                if s == "fly" and f > back:
                    g.px(int(x + (tx - x) * (f - back) + 0.5), int(y + (ty - y) * (f - back) + 0.5), col)
            x, y = int(x + (tx - x) * f + 0.5), int(y + (ty - y) * f + 0.5)
            if s == "result" and self.miss in ("POST!", "BAR!"):         # bounces back
                b = min(1, self.t * 2)
                y = int(y + 7 * b)
                x = int(x + ((31 - x) * 0.25) * b)
        g.icon(BALL, x - 1, y - 1)
        if s == "result":
            return self.draw_result(g)
        if s != "fly" and s != "ready":
            self.draw_meter(g)
        if s != "ready" and s != "fly":
            self.draw_hints(ctx, g)
        if s == "ready" or self.lost or self.hold > 0:
            self.draw_banner(g)

    def draw_ring(self, g):
        dx, dy = self.aim
        x = 31 + dx * 18 + (1 if dx > 0 else 0)
        y = (22, 28, 16)[dy]
        for a, b in ((-2, -1), (-2, 1), (2, -1), (2, 1), (-1, -2), (1, -2), (-1, 2), (1, 2)):
            g.px(x + a, y + b, GOLD)

    def draw_banner(self, g):
        k = self.kicker
        if self.lost:
            lines = (("PLUG IN PAD {}".format(self.lost), 0xFF4040),)
        elif self.hold > 0:
            lines = (("READY...", GOLD),)
        elif self.players == 1:
            lines = (("YOU ARE GOALIE", BLUE), ("CPU KICKS", RED)) if k else (("YOU KICK", BLUE), ("CPU IN GOAL", RED))
        else:
            lines = ((self.name(k) + " KICKS", self.color(k)), (self.name(1 - k) + " IN GOAL", self.color(1 - k)))
        a, b = len(self.goals[0]), len(self.goals[1])
        if self.state == "ready" and not self.lost and (a + b >= 2 * KICKS):
            lines += (("SUDDEN DEATH!", 0xFF4040),)
        h = 7 * len(lines) + 3
        g.rect(0, 35, 64, h, 0)
        for n, (text, col) in enumerate(lines):
            g.text(text, 32, 37 + 7 * n, col, align="center")

    def draw_result(self, g):
        if self.players == 1:
            col = GREEN if self.good else RED
        elif self.miss:
            col = 0xFF8000
        else:
            col = self.color(self.kicker if self.msg2 == "GOAL!" else 1 - self.kicker)
        g.rect(0, 45, 64, 19, 0)
        g.text(self.msg2, 32, 48, col, font=BIG, align="center")
        if self.react_ms is not None:                # how fast the goalie was
            g.text("GOALIE {} MS".format(self.react_ms), 32, 58, 0x909090, align="center")
        elif self.guessed:
            g.text("GOALIE GUESSED", 32, 58, 0x909090, align="center")
        else:
            g.text(("", "", "PERFECT KICK")[self.grade], 32, 58, 0x909090, align="center")
