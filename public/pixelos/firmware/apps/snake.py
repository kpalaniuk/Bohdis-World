# snake.py - SNAKE for 1 or 2 players. Blue (P1) vs yellow (P2). Eat apples, grow,
# don't crash into yourself or the other snake! No walls: go off one side of the
# screen and you come back on the other.
# After every 5 apples a GEM shows up for 7 seconds: 3 points. Be quick!
# About to crash? The snake waits one step (its head turns red): your last chance to turn.
# 2 players: an apple = 1 point. If the other snake crashes you get 3 points, then both
# start again and the score keeps going. First to 20 wins!
# 1 player: SLOW, NORMAL and FAST each keep their own best score.
#   Title: LEFT/RIGHT = 1 or 2 players    L/R = slow, normal, fast    B = go    Y = menu
#   Play:  d-pad = steer    hold A = faster (1 player)    START = pause
import random
from pixelos import ui
from pixelos.font import BIG
from pixelos.gfx import BLUE, YELLOW, WHITE, mix

GW, GH = 32, 27          # play area in cells (each cell is 2x2 LEDs)
X0, Y0 = 0, 10           # top-left LED of cell (0, 0)
NAMES = ("UP", "DOWN", "LEFT", "RIGHT")
DIRS = {"UP": (0, -1), "DOWN": (0, 1), "LEFT": (-1, 0), "RIGHT": (1, 0)}
CRASH_POINTS = 3         # change these two to make your own rules!
WIN_POINTS = 20
GEM_POINTS = 3
GEM_EVERY = 5            # apples
GEM_TIME = 7             # seconds
SPEEDS = (("SLOW", 4.5), ("NORMAL", 6.0), ("FAST", 8.0))     # moves per second at the start
TOP_SPEED = 10.0         # faster than this and the controllers can't keep up
BOOST = 1.6              # hold A in a 1-player game
SLOPPY_MS = 150          # two arrows this close together = one thumb, a bit crooked
ALONE_MS = 70
BEST = ("slow", "score", "fast")          # where each speed keeps its best score
APPLE = ["..b.", "888.", "8888", ".88."]   # 4x4 LEDs = a 2x2-cell apple
GEM = ([".dd.", "d77d", "d77d", ".dd."], [".77.", "7dd7", "7dd7", ".77."])      # it sparkles


class Snake:
    def __init__(self, cells, d, color):
        self.cells = cells        # head is the LAST cell
        self.d = d
        self.way = d              # the way it really moved last
        self.stuck = False        # waiting one step in front of a crash
        self.next = []
        self.color = color
        self.shades = [mix(0, color, 0.45 + 0.55 * k / 6) for k in range(7)]     # tail to head
        self.headcol = mix(color, WHITE, 0.55)
        self.grow = 0
        self.alive = True
        self.apples = 0           # points
        self.forget()

    def forget(self):
        self.turned = None        # the button of the last turn, when, and the way we went before
        self.turned_at = 0
        self.before = None
        self.later = None         # a second arrow under the same thumb: maybe later
        self.alone = None

    def head(self):
        return self.cells[-1]

    def turn(self, name):
        """True if the snake will really turn."""
        d = DIRS[name]
        last = self.next[-1] if self.next else self.d
        back = self.way if self.stuck and not self.next else last
        if (d[0] == -back[0] and d[1] == -back[1]) or d == last:
            return False          # no U-turns
        if len(self.next) >= 2:
            return False
        self.next.append(d)
        self.before = last
        return True

    def steer(self, pad):
        """Read one controller. A thumb often touches two arrows at once: going right and
        pressing UP, it brushes RIGHT too. That must not turn the snake straight back!"""
        for name in NAMES:
            if not pad.hit(name):
                continue
            if self.turned and DIRS[name] == self.before and pad.down(self.turned) \
                    and pad.now - self.turned_at < SLOPPY_MS:
                self.later, self.alone = name, None
            elif self.turn(name):
                self.turned, self.turned_at, self.later = name, pad.now, None
        if self.later:
            if not pad.down(self.later):
                self.later = None                  # just a brush
            elif pad.down(self.turned):
                self.alone = None
            elif self.alone is None:
                self.alone = pad.now
            elif pad.now - self.alone >= ALONE_MS:     # still held on its own: they mean it
                name, self.later = self.later, None
                if self.turn(name):
                    self.turned, self.turned_at = name, pad.now

    def aim(self, pad, held=False):
        """Before the start: choose the first turn (the last sideways arrow wins)."""
        for name in NAMES:
            d = DIRS[name]
            if d[0] * self.d[0] + d[1] * self.d[1] == 0 and (pad.down(name) if held else pad.hit(name)):
                self.next = []
                self.turn(name)
                self.turned, self.turned_at = name, pad.now


class App:
    HELP = (("D-PAD", "STEER"), ("HOLD A", "FAST (1P)"), ("APPLE", "+1"), ("GEM", "+3"), ("THEY CRASH", "+3"))
    gem = None         # where the gem is
    gem_left = 0       # seconds until it is gone
    eaten = 0          # apples in this game
    ARCADE = False     # nobody steers with the big buttons, so don't spend time on them
    NAME = "SNAKE"
    COLOR = 0x0060FF
    ICON = [
        "................",
        "................",
        "..CCCCCCC.......",
        "..C.....C.......",
        "..C.....C...b...",
        "..C.....C..888..",
        "..C.....C.88888.",
        "..C.....C.88888.",
        "..CCCC..C..888..",
        ".....C..C.......",
        "aaaa.C..C.......",
        "a..a.C..CCC7....",
        "a..aaa..........",
        "a...............",
        "aaaaaaaaaa......",
        "................",
    ]

    def start(self, ctx):
        self.state = "title"
        self.dirty = True         # False = nothing moved, don't draw again (more time for buttons)
        self.one_pad = None
        self.pad = 1              # who steers in a 1-player game
        self.players = 2 if ctx.connected(1) and ctx.connected(2) else 1
        self.level = 1
        self.msg = None
        self.snakes = []
        self.cheer = self.record = False
        self.t = 0
        self.best = ctx.high("snake", BEST[self.level])

    def resumed(self, ctx):
        self.dirty = True
        for sn in self.snakes:
            sn.forget()

    def stop(self, ctx):
        if self.state in ("ready", "play") and self.players == 1:
            ctx.set_high("snake", self.snakes[0].apples, BEST[self.level])      # quitting keeps your best score

    def new_game(self, ctx):
        self.eaten = 0
        self.new_round([0, 0])
        self.winner = None

    def new_round(self, points):
        self.snakes = [Snake([(2 + i, 6) for i in range(4)], (1, 0), BLUE)]
        if self.players == 2:
            self.snakes.append(Snake([(GW - 3 - i, GH - 7) for i in range(4)], (-1, 0), YELLOW))
        for sn, p in zip(self.snakes, points):
            sn.apples = p
        self.speed = SPEEDS[getattr(self, "level", 1)][1]
        self.acc = 0
        self.count = 0
        self.apple = self.gem = None
        self.apple = self.free_spot(first=True)
        self.state = "ready"
        self.t = ui.COUNT_STEP if any(points) else 0      # later rounds: only 2 - 1

    def occupied(self):
        s = set()
        for sn in self.snakes:
            for c in sn.cells:
                s.add(c)
        return s

    def free_spot(self, first=False):
        """An empty place for an apple or a gem. The first apple of a round is not under the
        3-2-1, and just as far from both snakes."""
        busy = self.occupied()
        for thing in (self.apple, self.gem):
            busy.update(self.cells_of(thing))
        for _ in range(300):
            x, y = random.randint(0, GW - 2), random.randint(0, GH - 2)
            if any(c in busy for c in self.cells_of((x, y))):
                continue
            if first and (10 <= x <= 20 and 7 <= y <= 18 or not self.fair(x, y)):
                continue
            return (x, y)
        return None

    def fair(self, x, y):
        far = []
        for sn in self.snakes:
            hx, hy = sn.head()
            far.append(min([min(abs(hx - cx), GW - abs(hx - cx)) + min(abs(hy - cy), GH - abs(hy - cy))
                            for cx, cy in self.cells_of((x, y))]))      # (it can go round the edge)
        return min(far) >= 5 and max(far) - min(far) <= 2

    def cells_of(self, spot):
        if spot is None:
            return ()
        x, y = spot
        return ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1))

    # ---------------------------------------------------------------- logic
    def pads(self, inp):
        if self.players == 2:
            return (inp.p1, inp.p2)
        return (inp.players[self.pad - 1],)       # 1 player: whoever pressed go

    def update(self, ctx, inp, dt):
        self.t += dt
        self.dirty = True
        go = inp.hit("B") or inp.hit("A") or inp.hit("START")
        if self.state == "title":
            return self.update_title(ctx, inp, go)
        if self.state == "crash":
            if self.t > 1.5:
                self.new_round([sn.apples for sn in self.snakes])
            return None
        if self.state == "over":
            self.one_pad = None
            if self.cheer and self.t > 0.8:
                self.cheer = False
                ctx.sound.ui("win")
            if self.t > 1 and go:
                self.begin(ctx, inp)
            elif self.t > 1 and inp.hit("Y"):
                self.state = "title"
            return None
        pads = self.pads(inp)
        if self.state == "ready":
            n = int(self.t / ui.COUNT_STEP)
            if n >= self.count:                   # 3 - 2 - 1 - go!
                self.count = n + 1
                ctx.sound.beep(1319 if n >= 3 else 659, 60)
            for sn, pad in zip(self.snakes, pads):
                sn.aim(pad)
            if n >= 3:
                for sn, pad in zip(self.snakes, pads):
                    if not sn.next:
                        sn.aim(pad, held=True)    # already leaning on an arrow
                self.state = "play"
            return None
        for sn, pad in zip(self.snakes, pads):
            sn.steer(pad)
        fast = BOOST if self.players == 1 and pads[0].down("A") else 1
        self.acc += dt * self.speed * fast
        self.dirty = self.acc >= 1
        if self.gem:
            self.gem_left -= dt
            if self.gem_left <= 0:
                self.gem, self.dirty = None, True
        while self.acc >= 1 and self.state == "play":
            self.acc -= 1
            self.tick(ctx)
        return None

    def update_title(self, ctx, inp, go):
        if inp.rep("LEFT") or inp.rep("RIGHT"):
            self.players = 3 - self.players
            self.msg = None
            ctx.sound.ui("move")
        d = (1 if inp.hit("R") else 0) - (1 if inp.hit("L") else 0)
        if d:
            self.level = (self.level + d) % len(SPEEDS)
            self.best = ctx.high("snake", BEST[self.level])
            ctx.sound.ui("change")
        if go:
            self.begin(ctx, inp)
        elif inp.hit("Y"):
            return "menu"
        return None

    def begin(self, ctx, inp):
        if self.players == 2:
            n = ui.missing_pad(ctx)
            if n:
                self.msg = "PLUG IN PAD {}".format(n)
                self.state = "title"
                ctx.sound.ui("error")
                return
        else:
            self.pad = self.one_pad = ui.who(inp) or 1
        self.msg = None
        self.new_game(ctx)

    def tick(self, ctx):
        heads, came = [], []
        for sn in self.snakes:
            came.append(sn.d)
            if sn.next:
                sn.d = sn.next.pop(0)
            hx, hy = sn.head()
            heads.append(((hx + sn.d[0]) % GW, (hy + sn.d[1]) % GH))   # % = wrap around
        waits = []                # these stand still for one step instead of crashing
        while True:
            # bodies after this move (tails move away unless the snake is growing or waiting)
            bodies = set()
            for i, sn in enumerate(self.snakes):
                bodies.update(sn.cells if sn.grow > 0 or i in waits else sn.cells[1:])
            crash = [i for i in range(len(heads)) if i not in waits and (heads[i] in bodies or any(
                j != i and j not in waits and heads[j] == heads[i] for j in range(len(heads))))]
            more = [i for i in crash if not self.snakes[i].stuck]
            if not more:
                break
            waits += more
        if crash:
            for i in crash:
                self.snakes[i].alive = False
            return self.end(ctx)
        for i in waits:
            sn = self.snakes[i]
            sn.stuck, sn.way = True, came[i]
            sn.next = [d for d in sn.next if d != (-came[i][0], -came[i][1])]
            ctx.sound.ui("tick")
        ate = None
        apple, gem = self.cells_of(self.apple), self.cells_of(self.gem)
        for i, sn in enumerate(self.snakes):
            if i in waits:
                continue
            sn.stuck, sn.way = False, sn.d
            sn.cells.append(heads[i])
            if sn.grow > 0:
                sn.grow -= 1
            else:
                sn.cells.pop(0)
            if heads[i] in apple:
                sn.grow += 3
                sn.apples += 1
                ate = i
            elif heads[i] in gem:
                sn.apples += GEM_POINTS
                self.gem = None
                ctx.sound.ui("start", 5 * i)
        if ate is not None:
            ctx.sound.ui("score", 5 * ate)        # yellow's apples sound a bit higher
            self.speed = min(TOP_SPEED, self.speed + 0.25)
            self.eaten += 1
            self.apple = self.free_spot()
            if self.eaten % GEM_EVERY == 0:
                self.gem, self.gem_left = self.free_spot(), GEM_TIME
        if len(self.snakes) == 2 and max(sn.apples for sn in self.snakes) >= WIN_POINTS:
            self.end(ctx)

    def end(self, ctx):
        self.state = "over"
        self.t = 0
        alive = [i for i, sn in enumerate(self.snakes) if sn.alive]
        if len(self.snakes) == 2:
            if len(alive) == 1:
                self.snakes[alive[0]].apples += CRASH_POINTS
            a, b = self.snakes[0].apples, self.snakes[1].apples
            self.scorer = alive[0] + 1 if len(alive) == 1 else 0
            if max(a, b) < WIN_POINTS:
                self.state = "crash"
            self.winner = 0 if a == b else (1 if a > b else 2)
        else:
            self.record = ctx.set_high("snake", self.snakes[0].apples, BEST[self.level])
            self.best = ctx.high("snake", BEST[self.level])
        self.cheer = self.state == "over" and (len(self.snakes) == 2 or self.record)
        ctx.sound.ui("crash" if len(alive) < len(self.snakes) else "score")

    # ---------------------------------------------------------------- drawing
    def draw_title(self, ctx, g):
        two = self.players == 2
        g.icon(self.ICON, 2, 0)
        g.text("SNAKE", 40, 5, 0x0060FF, font=BIG, align="center")
        g.text("< {} PLAYER{} >".format(self.players, "S" if two else ""), 32, 18, WHITE, align="center")
        g.text("L  {}  R".format(SPEEDS[self.level][0]), 32, 25, 0x29ADFF, align="center")
        if two:
            g.text("APPLE +1 GEM +{}".format(GEM_POINTS), 32, 34, 0x00E436, align="center")
            g.text("THEY CRASH +{}".format(CRASH_POINTS), 32, 41, 0xFFA300, align="center")
            g.text("FIRST TO {}!".format(WIN_POINTS), 32, 48, 0xFF77A8, align="center")
        else:
            g.text("APPLE +1 GEM +{}".format(GEM_POINTS), 32, 34, 0x00E436, align="center")
            g.text("HOLD A = FASTER", 32, 41, 0xFFA300, align="center")
            g.text("BEST {}".format(self.best), 32, 48, 0x909090, align="center")
        if ui.bare(ctx, g, "PLUG IN A PAD"):
            pass
        elif self.msg:
            g.text(self.msg, 32, 58, 0xFF4040, align="center")
        else:
            ui.hint(g, "B=GO", "X=HELP")

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.state == "title":
            return self.draw_title(ctx, g)
        # header: scores, like the render
        s = self.snakes
        g.text("P1 {:02d}".format(s[0].apples), 1, 0, BLUE, font=BIG)
        if len(s) > 1:
            g.text("P2 {:02d}".format(s[1].apples), 36, 0, YELLOW, font=BIG)
        else:
            g.text("HI {:02d}".format(self.best), 36, 0, 0x707070, font=BIG)
        if self.apple is not None:
            g.icon(APPLE, X0 + 2 * self.apple[0], Y0 + 2 * self.apple[1])
        if self.gem is not None and (self.gem_left > 2 or int(self.gem_left * 5) % 2):
            g.icon(GEM[int(self.gem_left * 4) % 2], X0 + 2 * self.gem[0], Y0 + 2 * self.gem[1])
        for sn in s:
            n = len(sn.cells)
            for i, (cx, cy) in enumerate(sn.cells):
                col = sn.shades[i * 6 // max(1, n - 1)]            # tail fades (6 steps)
                if i == n - 1:
                    col = sn.headcol
                    if sn.stuck and sn.alive or not sn.alive and int(self.t * 6) % 2:
                        col = 0xFF0000
                g.rect(X0 + 2 * cx, Y0 + 2 * cy, 2, 2, col)
        if self.state == "ready":
            for sn in s:                          # a dot shows which way each snake will go
                dx, dy = sn.next[0] if sn.next else sn.d
                hx, hy = sn.head()
                for k in (2, 4):
                    g.rect(X0 + 2 * (hx + dx * k), Y0 + 2 * (hy + dy * k), 2, 2, mix(0, sn.color, 0.5))
            ui.count_in(g, self.t, 30)
        if self.state == "crash" and self.t > 0.4:
            g.rect(8, 28, 48, 12, 0)
            c = (WHITE, BLUE, YELLOW)[self.scorer]
            g.box(8, 28, 48, 12, c)
            g.text(("CRASH!", "BLUE +{}", "YELLOW +{}")[self.scorer].format(CRASH_POINTS), 32, 32, c, align="center")
        if self.state == "over" and self.t > 0.8:
            g.rect(4, 24, 56, 26, 0x000000)
            g.box(4, 24, 56, 26, WHITE)
            if len(s) == 2:
                if self.winner:
                    c = BLUE if self.winner == 1 else YELLOW
                    g.text("{} WINS!".format("BLUE" if self.winner == 1 else "YELLOW"), 32, 27, c, align="center")
                else:
                    g.text("DRAW!", 32, 27, WHITE, align="center")
            else:
                g.text("NEW BEST {}!".format(s[0].apples) if self.record else "GAME OVER", 32, 27,
                       0xFFEC27 if self.record else WHITE, align="center")
            g.text("B=AGAIN", 32, 35, 0x909090, align="center")
            g.text("Y=TITLE", 32, 42, 0x909090, align="center")
