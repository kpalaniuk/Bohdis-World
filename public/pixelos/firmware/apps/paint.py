# paint.py - PIXEL PAINT: draw on all 64x64 LEDs.
#
#   d-pad   move (hold to go faster)        A   paint (hold A and move to draw lines)
#   B       erase                           L / R   change colour (shows its hex code!)
#   Y       fill an area (paint bucket)     X   save your picture (it's there next time)
#   SELECT  twice = clear the screen
# The 16 colours are numbered 0-F in hex, like the colours in every app icon.
from pixelos.gfx import PAL16, HEXD, WHITE
from pixelos.store import pack_pixels, unpack_pixels


class App:
    NAME = "PIXEL PAINT"
    COLOR = 0xFF77A8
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
        saved = ctx.store.data.get("paint")
        # one byte per LED (a bytearray is 4 KB; a list of 4096 numbers would be 16 KB)
        self.px = bytearray(unpack_pixels(saved)) if saved else bytearray(4096)
        self.x, self.y = 32, 32
        self.color = 12
        self.popup = 0          # seconds left to show the colour bar
        self.msg = ""
        self.msg_t = 0
        self.clear_armed = 0
        self.full = True        # redraw the whole canvas next frame
        self.cursor_on = True

    # ---------------------------------------------------------------- logic
    def update(self, ctx, inp, dt):
        p = inp.p1 if inp.p1.held or inp.p1.ups else inp.p2
        self.t_blink = ctx.now
        old = (self.x, self.y)
        for name, dx, dy in (("LEFT", -1, 0), ("RIGHT", 1, 0), ("UP", 0, -1), ("DOWN", 0, 1)):
            if p.rep(name):
                step = 2 if p.hold_ms(name) > 1500 else 1
                self.x = min(63, max(0, self.x + dx * step))
                self.y = min(63, max(0, self.y + dy * step))
        if p.down("A"):
            self.set(old[0], old[1], self.color)
            self.set(self.x, self.y, self.color)
        elif p.down("B"):
            self.set(old[0], old[1], 0)
            self.set(self.x, self.y, 0)
        if p.rep("R") or p.rep("L"):
            self.color = (self.color + (1 if p.rep("R") else -1)) % 16
            self.popup = 2.0
            ctx.sound.beep(400 + 40 * self.color, 30)
        if p.hit("Y"):
            self.fill(self.x, self.y, self.color)
            self.full = True
            ctx.sound.tune([(523, 40), (784, 80)])
        if p.hit("X") or inp.arcade.hit("B1"):
            ctx.store.data["paint"] = pack_pixels(self.px)
            where = ctx.store.save()
            self.say("SAVED!" if where else "NO ROOM!")
            ctx.sound.tune([(784, 60), (1047, 120)])
        if p.hit("SELECT") and not p.down("START"):
            if self.clear_armed > 0:
                self.px = bytearray(4096)
                self.full = True
                self.clear_armed = 0
                self.say("CLEARED")
            else:
                self.clear_armed = 1.0
                self.say("AGAIN=CLEAR")
        self.clear_armed = max(0, self.clear_armed - dt)
        if self.popup > 0:
            self.popup -= dt
            if self.popup <= 0:
                self.full = True
        if self.msg_t > 0:
            self.msg_t -= dt
            if self.msg_t <= 0:
                self.full = True
        if (self.x, self.y) != old:
            self.dirty = old
        return None

    def say(self, text):
        self.msg = text
        self.msg_t = 1.2
        self.full = True

    def set(self, x, y, c):
        self.px[y * 64 + x] = c
        self.changed = getattr(self, "changed", [])
        self.changed.append((x, y))

    def fill(self, x, y, c):
        """Paint bucket. Each LED is coloured the moment it is added to the to-do
        list, so the list never holds more than 4096 numbers."""
        px = self.px
        start = y * 64 + x
        old = px[start]
        if old == c:
            return
        px[start] = c
        todo = [start]
        while todo:
            i = todo.pop()
            x = i & 63
            for j in (i - 1 if x > 0 else -1, i + 1 if x < 63 else -1, i - 64, i + 64):
                if 0 <= j < 4096 and px[j] == old:
                    px[j] = c
                    todo.append(j)

    # ---------------------------------------------------------------- drawing
    def draw(self, ctx):
        g = ctx.gfx
        px = self.px
        # Redrawing 4096 LEDs is slow on the board, so only redraw what changed.
        if self.full:
            self.full = False
            for y in range(64):
                for x in range(64):
                    g.px(x, y, PAL16[px[y * 64 + x]])
        else:
            for (x, y) in getattr(self, "changed", []):
                g.px(x, y, PAL16[px[y * 64 + x]])
            d = getattr(self, "dirty", None)
            if d:
                g.px(d[0], d[1], PAL16[px[d[1] * 64 + d[0]]])
        self.changed = []
        self.dirty = None
        # the colour bar: 16 swatches with the hex code of the chosen colour
        if self.popup > 0:
            g.rect(0, 50, 64, 14, 0)
            col = PAL16[self.color]
            g.text("{} #{:06X}".format(HEXD[self.color], col), 1, 51, WHITE)
            for k in range(16):
                g.rect(k * 4, 59, 4, 5, PAL16[k] if k else 0x282828)
            g.rect(self.color * 4, 57, 4, 1, WHITE)    # marker over the chosen colour
        if self.msg_t > 0:
            g.rect(0, 0, 64, 7, 0)
            g.text(self.msg, 32, 1, 0xFFEC27, align="center")
        # blinking cursor in the opposite colour
        under = PAL16[px[self.y * 64 + self.x]]
        if (ctx.now // 300) % 2 == 0:
            g.px(self.x, self.y, WHITE if under != WHITE else 0x000000)
        else:
            g.px(self.x, self.y, PAL16[self.color] if self.color else 0x404040)
