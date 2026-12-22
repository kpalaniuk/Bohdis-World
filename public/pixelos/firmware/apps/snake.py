# snake.py - SNAKE for 1 or 2 players. Blue (P1) vs yellow (P2). Eat apples, grow,
# don't crash into a wall, yourself, or the other snake!
#   d-pad = steer    A = start    START = pause
import random
from pixelos.font import BIG
from pixelos.gfx import BLUE, YELLOW, WHITE, mix

GW, GH = 30, 26          # play area in cells (each cell is 2x2 LEDs)
X0, Y0 = 2, 10           # top-left LED of cell (0, 0)
WALL = 0x4A4A70
DIRS = {"UP": (0, -1), "DOWN": (0, 1), "LEFT": (-1, 0), "RIGHT": (1, 0)}
APPLE = ["..b.", "888.", "8888", ".88."]   # 4x4 LEDs = a 2x2-cell apple


class Snake:
    def __init__(self, cells, d, color):
        self.cells = cells        # head is the LAST cell
        self.d = d
        self.next = []
        self.color = color
        self.grow = 0
        self.alive = True
        self.apples = 0

    def head(self):
        return self.cells[-1]

    def turn(self, name):
        d = DIRS[name]
        last = self.next[-1] if self.next else self.d
        if (d[0] == -last[0] and d[1] == -last[1]) or d == last:
            return            # no U-turns
        if len(self.next) < 2:
            self.next.append(d)


class App:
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
        self.players = 2 if ctx.connected(2) else 1
        self.t = 0
        self.best = ctx.high("snake")

    def new_game(self, ctx):
        self.snakes = [Snake([(2 + i, 6) for i in range(4)], (1, 0), BLUE)]
        if self.players == 2:
            self.snakes.append(Snake([(GW - 3 - i, GH - 7) for i in range(4)], (-1, 0), YELLOW))
        self.speed = 7.0        # moves per second
        self.acc = 0
        self.apple = None
        self.place_apple()
        self.state = "play"
        self.t = 0
        self.winner = None

    def occupied(self):
        s = set()
        for sn in self.snakes:
            for c in sn.cells:
                s.add(c)
        return s

    def place_apple(self):
        busy = self.occupied()
        for _ in range(200):
            x, y = random.randint(0, GW - 2), random.randint(0, GH - 2)
            cells = ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1))
            if not any(c in busy for c in cells):
                self.apple = (x, y)
                return
        self.apple = None

    def apple_cells(self):
        if self.apple is None:
            return ()
        x, y = self.apple
        return ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1))

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        self.t += dt
        if self.state == "title":
            if inp.rep("LEFT") or inp.rep("RIGHT"):
                self.players = 3 - self.players
                ctx.sound.beep(660, 30)
            if inp.hit("A") or inp.hit("START"):
                self.new_game(ctx)
            elif inp.hit("B"):
                return "menu"
            return None
        if self.state == "over":
            if self.t > 1 and (inp.hit("A") or inp.hit("START")):
                self.new_game(ctx)
            elif self.t > 1 and inp.hit("B"):
                self.state = "title"
            return None
        if self.state == "pause":
            if inp.hit("START") or inp.hit("A"):
                self.state = "play"
            return None
        if inp.hit("START"):
            self.state = "pause"
            return None
        for sn, pad in zip(self.snakes, (inp.p1, inp.p2)):
            for name in ("UP", "DOWN", "LEFT", "RIGHT"):
                if pad.hit(name):
                    sn.turn(name)
        self.acc += dt * self.speed
        while self.acc >= 1 and self.state == "play":
            self.acc -= 1
            self.tick(ctx)
        return None

    def tick(self, ctx):
        heads = []
        for sn in self.snakes:
            if sn.next:
                sn.d = sn.next.pop(0)
            hx, hy = sn.head()
            heads.append((hx + sn.d[0], hy + sn.d[1]))
        # bodies after this move (tails move away unless the snake is growing)
        bodies = set()
        for sn in self.snakes:
            cells = sn.cells if sn.grow > 0 else sn.cells[1:]
            for c in cells:
                bodies.add(c)
        for i, sn in enumerate(self.snakes):
            x, y = heads[i]
            crash = not (0 <= x < GW and 0 <= y < GH) or (x, y) in bodies
            for j in range(len(heads)):
                if j != i and heads[j] == heads[i]:
                    crash = True
            if crash:
                sn.alive = False
        if not all(sn.alive for sn in self.snakes):
            return self.end(ctx)
        ate = False
        apple = self.apple_cells()
        for i, sn in enumerate(self.snakes):
            sn.cells.append(heads[i])
            if sn.grow > 0:
                sn.grow -= 1
            else:
                sn.cells.pop(0)
            if heads[i] in apple:
                sn.grow += 3
                sn.apples += 1
                ate = True
        if ate:
            ctx.sound.tune([(988, 40), (1319, 60)])
            self.speed = min(14.0, self.speed + 0.35)
            self.place_apple()

    def end(self, ctx):
        self.state = "over"
        self.t = 0
        alive = [i for i, sn in enumerate(self.snakes) if sn.alive]
        if len(self.snakes) == 2:
            self.winner = alive[0] + 1 if len(alive) == 1 else 0
        else:
            self.record = ctx.set_high("snake", self.snakes[0].apples)
            self.best = ctx.high("snake")
        ctx.sound.tune([(330, 100), (262, 100), (196, 300)])

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        if self.state == "title":
            g.icon(self.ICON, 16, 1, 2)
            g.text("SNAKE", 32, 34, 0x0060FF, font=BIG, align="center")
            g.text("< {} PLAYER{} >".format(self.players, "S" if self.players == 2 else ""), 32, 45, WHITE, align="center")
            if self.players == 1:
                g.text("BEST {}".format(self.best), 32, 52, 0x808080, align="center")
            if int(self.t * 2) % 2 == 0:
                g.text("A = GO", 32, 58, 0xFFEC27, align="center")
            return
        # header: scores, like the render
        s = self.snakes
        g.text("P1 {:02d}".format(s[0].apples), 1, 0, BLUE, font=BIG)
        if len(s) > 1:
            g.text("P2 {:02d}".format(s[1].apples), 36, 0, YELLOW, font=BIG)
        else:
            g.text("HI {:02d}".format(self.best), 36, 0, 0x707070, font=BIG)
        g.rect(0, 8, 64, 1, WALL)
        g.rect(0, 63, 64, 1, WALL)
        g.rect(0, 8, 1, 56, WALL)
        g.rect(63, 8, 1, 56, WALL)
        if self.apple is not None:
            g.icon(APPLE, X0 + 2 * self.apple[0], Y0 + 2 * self.apple[1])
        for sn in s:
            n = len(sn.cells)
            for i, (cx, cy) in enumerate(sn.cells):
                f = 0.45 + 0.55 * (i * 6 // max(1, n - 1)) / 6     # tail fades (6 steps)
                col = mix(0, sn.color, f)
                if i == n - 1:
                    col = mix(sn.color, WHITE, 0.55)
                    if not sn.alive and int(self.t * 6) % 2:
                        col = 0xFF0000
                g.rect(X0 + 2 * cx, Y0 + 2 * cy, 2, 2, col)
        if self.state == "pause":
            g.rect(14, 30, 36, 9, 0)
            g.text("PAUSED", 32, 32, WHITE, align="center")
        if self.state == "over" and self.t > 0.8:
            g.rect(4, 26, 56, 20, 0x000000)
            g.box(4, 26, 56, 20, WHITE)
            if len(s) == 2:
                if self.winner:
                    c = BLUE if self.winner == 1 else YELLOW
                    g.text("{} WINS!".format("BLUE" if self.winner == 1 else "YELLOW"), 32, 29, c, align="center")
                else:
                    g.text("DRAW!", 32, 29, WHITE, align="center")
            else:
                g.text("NEW BEST!" if getattr(self, "record", False) else "GAME OVER", 32, 29, WHITE, align="center")
            g.text("A=AGAIN", 32, 37, 0x909090, align="center")
