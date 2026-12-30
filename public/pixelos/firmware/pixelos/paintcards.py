# paintcards.py - the parts of Pixel Paint around the canvas: the little bar, the
# COLOURS + TOOLS card (B), and MY PICTURES (in the pause menu).
from pixelos import paintbg
from pixelos.gfx import PAL16, HEXD, WHITE, BLUE, YELLOW

REST_MS, SAVE_MS = 2000, 20000      # save when no button was touched for 2 s, at most every 20 s

TOOLS = ("PEN", "LINE", "BOX", "CIRCLE", "FILL", "STAMP")
PEN, LINE, BOX, CIRCLE, FILL, STAMP = range(6)
ICONS = (("......7", ".....7.", "....7..", "...7...", "..7....", ".7.....", "7......"),
         ("77.....", "77.....", "..7....", "...7...", "....7..", ".....77", ".....77"),
         ("7777777", "7.....7", "7.....7", "7.....7", "7.....7", "7.....7", "7777777"),
         ("..777..", ".7...7.", "7.....7", "7.....7", "7.....7", ".7...7.", "..777.."),
         ("...7...", "..777..", ".77777.", "7777777", "7777777", ".77777.", "..777.."),
         ("...7...", "...7...", "7777777", ".77777.", ".77777.", ".77.77.", "77...77"))
# Stamps: 8 rows of 8 LEDs, two hex digits a row (66 = .##..##.)
STAMPS = (("HEART", "66FFFFFF7E3C1800"), ("STAR", "1818FF7E3C7E6642"), ("SMILE", "3C42A581A599423C"),
          ("TREE", "183C7E3C7EFF1818"), ("BALL", "3C7E9BE7E79B7E3C"), ("ROCKET", "183C3C3C3C7EFF5A"))


class Cards:
    """The part of the PIXEL PAINT app that isn't the canvas."""

    # ---------------------------------------------------------------- the bar with your colour and tool
    def show_bar(self, ctx):
        self.bar_until = ctx.now + 1500
        self.dirty = True

    def say(self, ctx, text):
        self.msg = text
        self.show_bar(ctx)

    def draw_bar(self, g):
        p = self.pen
        y = 0 if p.y > 31 else 57           # never on top of the cursor
        self.over.append((y, y + 7))
        g.rect(0, y, 64, 7, 0)
        if self.msg:
            g.text(self.msg, 32, y + 1, 0xFFEC27, align="center")
            return
        g.rect(1, y + 1, 5, 5, PAL16[p.color] if p.color else 0x303030)
        name = "ERASER" if p.color == 0 and p.tool == PEN else TOOLS[p.tool]
        g.text("{} {}".format(name, p.size), 8, y + 1, WHITE)

    # ---------------------------------------------------------------- the cursor (on = the cross is lit)
    def draw_cursor(self, g, p, n, on):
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

    # ---------------------------------------------------------------- saving while you rest
    def rest_save(self, ctx, inp):
        """A save stops everything for 0.3 s: never do it while somebody is drawing."""
        if inp.p1.held or inp.p2.held or inp.arcade.held:
            self.busy_at = ctx.now
        elif self.changed and ctx.now - self.busy_at > REST_MS and ctx.now - self.saved_at > SAVE_MS:
            self.settle(ctx)

    # ---------------------------------------------------------------- our lines in the pause menu
    def pause_pick(self, ctx, what):
        s = ctx.settings
        if what == "clock":
            if s.get("clock_bg") == self.slot:
                s["clock_bg"] = 0
                self.say(ctx, "CLOCK IS PLAIN")
            elif not any(self.px):
                self.say(ctx, "DRAW FIRST!")
                return
            else:
                s["clock_bg"] = self.slot
                self.say(ctx, "ON THE CLOCK!")
            ctx.save_settings()
        elif not self.disk:             # no files: there is only this one picture
            if what == "new":
                self.begin()
                self.px[:] = bytearray(4096)
                self.changed = True
                self.redraw()
                self.say(ctx, "NEW! X=UNDO")
            else:
                self.say(ctx, "ONLY 1 ON USB")
        elif self.changed:
            pass                        # it could not be saved: stay with it
        elif what == "new":
            free = [n for n in range(1, paintbg.SLOTS + 1) if n != self.slot and not paintbg.used(n)]
            if not any(self.px):
                self.say(ctx, "IT'S EMPTY")
            elif free:
                self.open_slot(ctx, free[0])
                self.say(ctx, "PICTURE {}".format(free[0]))
            else:
                self.open_pics("ALL 6 FULL")
        else:
            self.open_pics("MY PICTURES")

    # ---------------------------------------------------------------- the COLOURS + TOOLS card
    def update_pick(self, ctx, inp):
        p = self.pen
        if inp.hit("X"):
            return "help"
        if inp.hit("Y"):
            return self.close_card(ctx)
        d = int(inp.rep("RIGHT") or inp.arcade.hit("B2")) - int(inp.rep("LEFT"))
        dr = int(inp.rep("DOWN") or inp.hit("R")) - int(inp.rep("UP") or inp.hit("L"))
        wide = (8, 8, 6, 2)
        if dr:
            old = self.row
            self.row = (self.row + dr) % 4
            self.col = self.col * wide[self.row] // wide[old]
        if d:
            self.col += d
            if not 0 <= self.col < wide[self.row]:      # off the end: on to the next row
                self.row = (self.row + d) % 4
                self.col = 0 if d > 0 else wide[self.row] - 1
        if d or dr:
            ctx.sound.ui("move")
            self.dirty = True
        ok = inp.hit("B") or inp.arcade.hit("B1")
        if not ok and not inp.hit("A"):
            return None
        self.dirty = True
        ctx.sound.ui("select")
        if self.row < 2:
            p.color = self.row * 8 + self.col
            p.last = p.color or p.last
        elif self.row == 2:
            if inp.hit("A") and self.col == STAMP and p.tool == STAMP:
                self.stamp = (self.stamp + 1) % len(STAMPS)
            p.tool = self.col
        else:
            if self.col == 0:
                p.size = p.size % 3 + 1
            else:
                self.mirror = (self.mirror + 2) % 6
            return None                 # SIZE and MIRROR change, and the card stays
        return self.close_card(ctx) if ok else None

    def close_card(self, ctx):
        self.state = "draw"
        self.redraw()
        self.show_bar(ctx)

    def draw_pick(self, g):
        p = self.pen
        on = self.row * 8 + self.col if self.row < 2 else p.color
        g.clear()
        g.text("ERASER" if on == 0 else "{} #{:06X}".format(HEXD[on], PAL16[on]), 1, 1, WHITE)
        for k in range(16):
            x, y = k % 8 * 8, 8 + k // 8 * 8
            if k:
                g.rect(x + 1, y + 1, 6, 6, PAL16[k])
            else:                       # the eraser: a red cross
                g.line(x + 1, y + 1, x + 6, y + 6, PAL16[8])
                g.line(x + 6, y + 1, x + 1, y + 6, PAL16[8])
            if k == p.color:
                g.rect(x + 3, y + 3, 2, 2, 0 if k in (6, 7, 10, 13, 15) else WHITE)
        for k in range(6):
            g.icon(ICONS[k], 3 + k * 10, 28)
            if k == p.tool:
                g.rect(3 + k * 10, 37, 7, 1, 0x00E436)
        t = self.col if self.row == 2 else p.tool
        if t == STAMP:
            g.text("A=NEXT" if self.row == 2 and p.tool == STAMP else "STAMP", 1, 40, 0x909090)
            g.text(STAMPS[self.stamp][0], 63, 40, WHITE, align="right")
        else:
            g.text(TOOLS[t], 32, 40, WHITE, align="center")
        g.text("SIZE {}".format(p.size), 1, 49, WHITE)
        g.text("MIRROR {}".format(self.mirror or "-"), 63, 49, WHITE, align="right")
        if self.row < 2:
            g.box(self.col * 8, 8 + self.row * 8, 8, 8, YELLOW)
        elif self.row == 2:
            g.box(1 + self.col * 10, 26, 11, 11, YELLOW)
        elif self.col == 0:
            g.box(0, 47, 26, 9, YELLOW)
        else:
            g.box(28, 47, 36, 9, YELLOW)
        g.text("B=OK", 1, 58, 0x909090)
        g.text("Y=BACK", 63, 58, 0x909090, align="right")

    # ---------------------------------------------------------------- MY PICTURES
    def open_pics(self, title):
        self.state, self.title, self.ask = "pics", title, False
        self.sel = self.slot
        self.thumbs = None
        self.dirty = True

    def update_pics(self, ctx, inp):
        if self.ask:
            if inp.hit("B") or inp.arcade.hit("B1"):
                n = self.sel
                paintbg.erase(n)
                if n == self.slot:
                    self.open_slot(ctx, n)
                if ctx.settings.get("clock_bg") == n:
                    ctx.settings["clock_bg"] = 0
                    ctx.save_settings()
                self.thumbs = None
                ctx.sound.ui("error")
            elif not inp.any_hit():
                return None
            self.ask, self.dirty = False, True
            return None
        if inp.hit("X"):
            return "help"
        d = int(inp.rep("RIGHT") or inp.hit("R") or inp.arcade.hit("B2")) - int(inp.rep("LEFT") or inp.hit("L"))
        d += 3 * (int(inp.rep("DOWN")) - int(inp.rep("UP")))
        if d:
            self.sel = (self.sel - 1 + d) % paintbg.SLOTS + 1
            self.dirty = True
            ctx.sound.ui("move")
        if inp.hit("Y"):
            return self.close_card(ctx)
        if inp.hit("A") and paintbg.used(self.sel):
            self.ask = self.dirty = True
        elif inp.hit("B") or inp.arcade.hit("B1"):
            if self.sel != self.slot:
                self.open_slot(ctx, self.sel)
            self.close_card(ctx)
            self.say(ctx, "PICTURE {}".format(self.slot))
        return None

    def draw_pics(self, ctx):
        g = ctx.gfx
        if self.thumbs is None:         # every third LED is enough for a small picture
            self.thumbs = []
            for n in range(1, paintbg.SLOTS + 1):
                px = self.px if n == self.slot else paintbg.load(ctx.store, n)
                small = bytearray(400)
                if px:
                    for k in range(400):
                        i = k // 20 * 64 // 20 * 64 + k % 20 * 64 // 20
                        a, b = px[i], px[i + 65]        # a thin line wins from what is around it
                        small[k] = b if b != a else px[i + 130]
                self.thumbs.append(small if px else None)
        g.clear()
        g.text(self.title, 32, 0, 0xFFEC27, align="center")
        for n in range(paintbg.SLOTS):
            x, y, t = 1 + n % 3 * 21, 8 + n // 3 * 22, self.thumbs[n]
            g.box(x - 1, y - 1, 22, 22, YELLOW if n + 1 == self.sel else 0x202020)
            if t:
                for k in range(400):
                    if t[k]:
                        g.bmp[x + k % 20, y + k // 20] = t[k]
            else:
                g.text(str(n + 1), x + 9, y + 7, 0x606060)
        x, y = self.sel % 3 or 3, (self.sel - 1) // 3       # the yellow box goes on top
        g.box((x - 1) * 21, 7 + y * 22, 22, 22, YELLOW)
        if self.ask:
            g.rect(4, 20, 56, 23, 0)
            g.box(4, 20, 56, 23, 0xFF004D)
            g.text("ERASE {}?".format(self.sel), 32, 24, WHITE, align="center")
            g.text("B=YES", 7, 34, 0xFF004D)
            g.text("Y=NO", 57, 34, 0x00E436, align="right")
            return
        g.text("B=OPEN", 1, 56, 0x909090)
        g.text("A=ERASE", 63, 56, 0x909090, align="right")
