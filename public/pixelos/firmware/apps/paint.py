# paint.py - PIXEL PAINT: draw on all 64x64 LEDs. One or two players, six pictures.
#
#   d-pad  move (hold = faster)     A    paint: hold it and move
#   B      colours and tools        X    undo (hold = keep undoing)
#   Y      pause menu               L R  colour      L+R together = eraser
#   top button 1: undo, twice = redo      top button 2: next tool, twice = brush size
# Your picture saves itself every time you leave. Nothing you press can lose it.
from pixelos import paintbg
from pixelos.gfx import PAL16, WHITE, BLUE, YELLOW
from pixelos.paintcards import Cards, TOOLS, STAMPS, PEN, LINE, BOX, CIRCLE, FILL, STAMP

UNDOS = 8
HINT = (("A", "PAINT"), ("B", "COLORS+TOOLS"), ("X", "UNDO"), ("START", "MENU"))
BARE = (("PLUG IN A PAD", ""), ("1", "UNDO"), ("2", "TOOL"), ("HOLD 2", "MENU"))


class Pen:
    """One player's brush."""

    def __init__(self, x, color):
        self.x, self.y = x, 32
        self.fx = self.fy = 0.0     # part of an LED still to move
        self.color, self.last = color, color
        self.tool, self.size = PEN, 1
        self.on = False             # has this player joined in?
        self.stroke = False         # A is held and painting
        self.ax = self.ay = 0       # where a line / box / circle started
        self.lr_at, self.before = -999, color


class App(Cards):
    NAME = "PIXEL PAINT"
    COLOR = 0xFF77A8
    QUIT = "SAVE + QUIT"
    HELP = (("D-PAD", "MOVE"), ("A", "PAINT"), ("B", "COLORS+TOOLS"), ("X", "UNDO"), ("Y", "MENU"),
            ("L R", "COLOR"), ("L+R", "ERASER"), ("TOP 1", "UNDO"), ("TOP 1 X2", "REDO"),
            ("TOP 2", "TOOL"), ("TOP 2 X2", "SIZE"), ("CARD A", "CHANGE"))
    ICON = [
        "................",
        "..........666...",
        ".........6e66...",
        "........6eee6...",
        ".......6eee6....",
        "......6eee6.....",
        ".....5eee6......",
        "....545e6.......",
        "...54445........",
        "..8a445.........",
        ".88aa5..........",
        ".88cc...........",
        "..bcc...........",
        "..bb............",
        "................",
        "................",
    ]

    def start(self, ctx):
        for c in PAL16:             # colour number = palette slot, so pictures copy fast
            ctx.gfx.c(c)
        self.state = "draw"         # "draw", "pick" (colours + tools), "pics" (my pictures)
        self.disk = paintbg.writable()
        self.slot = ctx.store.data.get("paint_slot", 1)
        self.pens = (Pen(32, 12), Pen(40, 10))
        self.pens[0].on = True
        self.pen = self.pens[0]     # whoever pressed something last
        self.mirror = 0
        self.stamp = 0
        self.ring = [bytearray(4096) for _ in range(UNDOS)]
        self.rows = bytearray(64)   # 1 = this row must be drawn again
        self.over = []              # (top, bottom) rows with the bar and cursors on them
        self.bar_until = 0
        self.msg = ""
        self.hint = True
        self.blink = 0
        self.saved_at = self.edit_at = ctx.now
        self.open_slot(ctx, self.slot)
        if self.disk and ctx.store.data.get("paint"):
            paintbg.save(ctx.store, self.slot, self.px)     # the old picture gets its own file

    def open_slot(self, ctx, n):
        px = paintbg.load(ctx.store, n)
        self.px = px or bytearray(4096)
        self.slot = n
        d = ctx.store.data
        if d.get("paint_slot", 1) != n and not d.get("paint"):
            d["paint_slot"] = n         # next time, start with this one
            ctx.store.save()
        self.changed = False
        self.pos = self.top = self.low = 0
        self.redraw()

    def redraw(self):
        for y in range(64):
            self.rows[y] = 1
        self.dirty = True

    # ---------------------------------------------------------------- saving
    def settle(self, ctx):
        """Finish what the pens are doing and save. True = the picture is safe."""
        for p in self.pens:
            if p.stroke:
                self.lift(p)
        if self.changed:
            self.saved_at = ctx.now
            if paintbg.save(ctx.store, self.slot, self.px):
                self.changed = False
        return not self.changed

    def stop(self, ctx):
        self.settle(ctx)

    def pause_rows(self, ctx):
        self.QUIT = "SAVE + QUIT" if self.settle(ctx) else "QUIT, NO SAVE"
        on = ctx.settings.get("clock_bg") == self.slot
        return [("pics", "MY PICTURES"), ("new", "NEW PAGE"), ("clock", "OFF THE CLOCK" if on else "PUT ON CLOCK")]

    def paused(self, ctx):
        self.settle(ctx)

    def resumed(self, ctx):
        self.redraw()
        if self.changed:
            self.say(ctx, "CAN'T SAVE!")

    # ---------------------------------------------------------------- undo
    def begin(self):
        """Remember the picture as it is now (before a stroke)."""
        self.ring[self.pos % UNDOS][:] = self.px
        self.pos += 1
        self.top = self.pos
        self.low = max(self.low, self.top - UNDOS)

    def undo(self, ctx, d=-1):
        if self.pens[0].stroke or self.pens[1].stroke:
            return
        if (self.pos <= self.low) if d < 0 else (self.pos >= self.top):
            self.say(ctx, "NO MORE UNDO" if d < 0 else "NO MORE REDO")
            return
        k = (self.pos - 1 if d < 0 else self.pos) % UNDOS
        self.px, self.ring[k] = self.ring[k], self.px
        self.pos += d
        self.edited(ctx)
        self.redraw()
        self.show_bar(ctx)
        ctx.sound.ui("back" if d < 0 else "select")

    def edited(self, ctx):
        self.changed = True
        self.edit_at = ctx.now

    # ---------------------------------------------------------------- painting
    def plot(self, x, y, c, size=1):
        px, rows, m = self.px, self.rows, self.mirror
        x -= (size - 1) // 2
        y -= (size - 1) // 2
        for yy in range(max(0, y), min(64, y + size)):
            rows[yy] = 1
            for xx in range(max(0, x), min(64, x + size)):
                i = yy * 64 + xx
                px[i] = c
                if m:
                    px[i ^ 63] = c              # the same spot from the other side
                    if m == 4:
                        px[i ^ 4032] = px[i ^ 4095] = c
                        rows[63 - yy] = 1

    def line(self, x0, y0, x1, y1, c, size):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.plot(x0, y0, c, size)
            if x0 == x1 and y0 == y1:
                return
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def circle(self, cx, cy, r, c, size):
        x, y, d = r, 0, 1 - r
        while x >= y:
            for a, b in ((x, y), (y, x)):
                for sx in (1, -1):
                    self.plot(cx + a * sx, cy + b, c, size)
                    self.plot(cx + a * sx, cy - b, c, size)
            y += 1
            if d < 0:
                d += 2 * y + 1
            else:
                x -= 1
                d += 2 * (y - x) + 1

    def shape(self, p, size):
        """The line / box / circle from where A went down to the cursor."""
        self.px[:] = self.ring[(self.pos - 1) % UNDOS]
        self.redraw()
        x0, y0, x1, y1, c = p.ax, p.ay, p.x, p.y, p.color
        if p.tool == LINE:
            self.line(x0, y0, x1, y1, c, size)
        elif p.tool == BOX:
            for a in ((x0, y0, x1, y0), (x0, y1, x1, y1), (x0, y0, x0, y1), (x1, y0, x1, y1)):
                self.line(a[0], a[1], a[2], a[3], c, size)
        else:
            r = int(((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 + 0.5)
            self.circle(x0, y0, r, c, size)

    def stamp_cells(self, p):
        """Top-left corner of every block of the stamp, around the cursor."""
        bits, s = STAMPS[self.stamp][1], p.size
        for r in range(8):
            row = int(bits[2 * r:2 * r + 2], 16)
            for k in range(8):
                if row & (128 >> k):
                    yield p.x + (k - 4) * s, p.y + (r - 4) * s

    def fill(self, x, y, c):
        """Paint bucket: colour a whole run of LEDs, then look at the rows above and below."""
        px = self.px
        old = px[y * 64 + x]
        todo = [y * 64 + x]
        while todo:
            i = todo.pop()
            if px[i] != old:
                continue
            row = i & 4032
            a = b = i
            while a > row and px[a - 1] == old:
                a -= 1
            while b < row + 63 and px[b + 1] == old:
                b += 1
            for k in range(a, b + 1):
                px[k] = c
            for up in (-64, 64):
                if 0 <= row + up < 4096:
                    was = False
                    for k in range(a + up, b + up + 1):
                        now = px[k] == old
                        if now and not was:
                            todo.append(k)
                        was = now
        self.redraw()

    def press_a(self, ctx, p, other):
        shape = LINE <= p.tool <= CIRCLE
        if other.stroke and (shape or p.tool == FILL or other.tool != PEN):
            return                      # a shape needs the page to itself for a moment
        if p.tool == FILL and self.px[p.y * 64 + p.x] == p.color:
            return
        if not other.stroke:
            self.begin()                # (two pens at once = one undo)
        self.edited(ctx)
        p.ax, p.ay = p.x, p.y
        if p.tool == FILL:
            self.fill(p.x, p.y, p.color)
            ctx.sound.ui("select")
        elif p.tool == STAMP:
            for x, y in self.stamp_cells(p):
                self.plot(x + (p.size - 1) // 2, y + (p.size - 1) // 2, p.color, p.size)
            ctx.sound.ui("back")
        else:
            p.stroke = True
            self.plot(p.x, p.y, p.color, 1 if shape else p.size)

    def lift(self, p):
        p.stroke = False
        if p.tool != PEN:
            self.shape(p, p.size)

    # ---------------------------------------------------------------- every frame
    def update(self, ctx, inp, dt):
        if self.state == "pick":
            return self.update_pick(ctx, inp)
        if self.state == "pics":
            return self.update_pics(ctx, inp)
        if self.hint and inp.any_hit():
            self.hint = False
            self.redraw()
            self.show_bar(ctx)
        for n in (0, 1):
            r = self.update_pen(ctx, inp.players[n], self.pens[n], self.pens[1 - n], dt)
            if r:
                return r
        arc = inp.arcade
        if arc.double("B1"):
            self.undo(ctx, 1)
        elif arc.tap("B1"):
            self.undo(ctx)
        p = self.pen
        if not p.stroke:
            if arc.double("B2"):
                p.size = p.size % 3 + 1
                self.show_bar(ctx)
                ctx.sound.ui("change", 3 * p.size)
            elif arc.tap("B2"):
                p.tool = (p.tool + 1) % 6
                self.show_bar(ctx)
                ctx.sound.ui("move")
        if self.changed and ctx.now - self.edit_at > 10000 and ctx.now - self.saved_at > 30000:
            self.settle(ctx)            # you stopped for a moment: save quietly
        if self.bar_until and ctx.now >= self.bar_until:
            self.bar_until, self.msg = 0, ""
            self.dirty = True
        if ctx.now // 300 != self.blink:
            self.blink = ctx.now // 300
            self.dirty = True
        return None

    def update_pen(self, ctx, pad, p, other, dt):
        if pad.any_hit():
            self.pen = p
            p.on = True
        if not p.on:
            return None
        if pad.hit("Y"):
            if p.stroke and p.tool != PEN:      # never mind that shape
                p.stroke = False
                self.pos -= 1
                self.top = self.pos
                self.px[:] = self.ring[self.pos % UNDOS]
                self.redraw()
                return None
            return "pause"
        if pad.hit("B") and not p.stroke:
            self.settle(ctx)
            self.state = "pick"
            self.row, self.col = (p.color // 8, p.color % 8)
            self.dirty = True
            ctx.sound.ui("back")
            return None
        ox, oy = p.x, p.y
        if pad.hit("A") and not p.stroke:
            self.press_a(ctx, p, other)     # (before moving, or the first LED is missed)
        self.move(pad, p, dt)
        moved = (ox, oy) != (p.x, p.y)
        if moved:
            self.dirty = True
        if p.stroke and moved:
            if p.tool == PEN:
                self.line(ox, oy, p.x, p.y, p.color, p.size)
            else:
                self.shape(p, 1)                # a thin preview while you drag
            self.edited(ctx)
        if p.stroke and not pad.down("A"):
            self.lift(p)
        if p.stroke:
            return None
        if pad.rep("X"):
            self.undo(ctx)
        self.colors(ctx, pad, p)
        return None

    def move(self, pad, p, dt):
        dx = int(pad.down("RIGHT")) - int(pad.down("LEFT"))
        dy = int(pad.down("DOWN")) - int(pad.down("UP"))
        sx = int(pad.hit("RIGHT")) - int(pad.hit("LEFT"))   # a tap = exactly one LED
        sy = int(pad.hit("DOWN")) - int(pad.hit("UP"))
        t = max(pad.hold_ms("LEFT"), pad.hold_ms("RIGHT"), pad.hold_ms("UP"), pad.hold_ms("DOWN"))
        if t > 250:
            v = min(40, 15 + (t - 250) / 30)    # LEDs a second
            if p.stroke:
                v = min(v, 20)
            p.fx += 0 if sx else dx * v * dt
            p.fy += 0 if sy else dy * v * dt
        if not dx:
            p.fx = 0
        if not dy:
            p.fy = 0
        ix, iy = int(p.fx), int(p.fy)
        p.fx -= ix
        p.fy -= iy
        p.x = min(63, max(0, p.x + sx + ix))
        p.y = min(63, max(0, p.y + sy + iy))

    def colors(self, ctx, pad, p):
        r, l = pad.hit("R"), pad.hit("L")
        if (r and l) or ((r and pad.down("L") or l and pad.down("R")) and ctx.now - p.lr_at < 300):
            c = p.color if r and l else p.before        # both together = eraser on / off
            p.color = p.last if c == 0 else 0
            p.last = c or p.last
            p.lr_at = -999
        elif (pad.rep("R") or pad.rep("L")) and not (pad.down("R") and pad.down("L")):
            if r or l:
                p.before, p.lr_at = p.color, ctx.now
            d = 1 if pad.rep("R") else -1
            p.color = ((p.color or p.last) - 1 + d) % 15 + 1
            p.last = p.color
        else:
            return
        ctx.sound.ui("change", p.color - 8)
        self.show_bar(ctx)

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        """Only the rows that changed, then the cursors and the bar on top."""
        self.dirty = False
        g, rows = ctx.gfx, self.rows
        if self.state == "pick":
            return self.draw_pick(g)
        if self.state == "pics":
            return self.draw_pics(ctx)
        for a, b in self.over:              # clean up the last frame's extras
            for y in range(a, b):
                rows[y] = 1
        self.over = []
        y = 0
        while y < 64:
            if rows[y]:
                a = y
                while y < 64 and rows[y]:
                    rows[y] = 0
                    y += 1
                paintbg.rows(g, self.px, a, y)
            y += 1
        for n in (0, 1):
            if self.pens[n].on:
                self.draw_cursor(g, self.pens[n], n)
        if self.hint:
            self.over.append((17, 47))
            g.rect(0, 17, 64, 30, 0)
            for k, (b, what) in enumerate(HINT if ctx.connected(1) or ctx.connected(2) else BARE):
                g.text(b, 2, 19 + 7 * k, 0x29ADFF)
                g.text(what, 62, 19 + 7 * k, WHITE, align="right")
        elif self.bar_until:
            self.draw_bar(g)

    def draw_cursor(self, g, p, n):
        on = self.blink % 2 == 0
        reach = 2 + p.size // 2
        far = 12 if p.tool == STAMP and p.size > 2 else 8 if p.tool == STAMP else 3
        self.over.append((max(0, p.y - far), min(64, p.y + far + 1)))
        if p.tool == STAMP and not p.stroke:
            if on:
                for x, y in self.stamp_cells(p):
                    g.rect(x, y, p.size, p.size, PAL16[p.color] if p.color else 0x404040)
            return
        g.px(p.x, p.y, PAL16[p.color] if p.color else 0x404040)
        if not on:
            return
        two = self.pens[1].on
        for dx, dy in ((reach, 0), (-reach, 0), (0, reach), (0, -reach)):
            x, y = p.x + dx, p.y + dy
            if 0 <= x < 64 and 0 <= y < 64:
                light = self.px[y * 64 + x] in (6, 7, 10, 15)
                g.px(x, y, (YELLOW if n else BLUE) if two else 0 if light else WHITE)
