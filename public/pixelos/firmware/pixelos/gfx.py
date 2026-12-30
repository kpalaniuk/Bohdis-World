# gfx.py - drawing on the 64x64 screen.
#
# The whole screen is ONE displayio Bitmap (64x64 pixels) plus a Palette.
# Apps draw with hex colours like 0x0060FF; gfx turns each colour into a palette
# slot for you. Brightness and night mode just re-scale the palette, so dimming
# the whole screen costs nothing.
import displayio
try:
    import bitmaptools
except ImportError:  # not in every CircuitPython build
    bitmaptools = None
from pixelos.font import SMALL, BIG

W = H = 64

# The 16 hex-digit colours (0-9, A-F). Icons and Pixel Paint use these.
PAL16 = (0x000000, 0x1D2B53, 0x7E2553, 0x008751, 0xAB5236, 0x5F574F, 0xC2C3C7, 0xFFFFFF,
         0xFF004D, 0xFFA300, 0xFFEC27, 0x00E436, 0x0060FF, 0x29ADFF, 0xFF77A8, 0xFFCCAA)
HEXD = "0123456789ABCDEF"

# Named colours apps share
BLUE = 0x0060FF      # FC Balboa blue (player 1)
YELLOW = 0xFFC000    # player 2
WHITE = 0xFFFFFF
RED = 0xFF1010
GREEN = 0x00E436
ORANGE = 0xFF8000
GREY = 0x5F574F
DARK = 0x1D2B53
# The face-button colours, in the same spot as on the controller:
#        X (top)
#  Y (left)   A (right)
#        B (bottom)
BTN_COLORS = {"A": 0xFF2020, "B": 0xFFD000, "X": 0x2080FF, "Y": 0x00D040}


STEP = 16      # the panel shows 16 steps per colour (bit_depth 4 in hw.py)
MIN_LIT = 32   # the very first step is the shortest pulse, and that one shakes: start at step 2


def scale(color, level):
    r = int(((color >> 16) & 0xFF) * level)
    g = int(((color >> 8) & 0xFF) * level)
    b = int((color & 0xFF) * level)
    return (r << 16) | (g << 8) | b


def scale_visible(color, level):
    """Like scale(), but a dimmed colour never fades to black: at night the
    brightest part of each colour stays at least MIN_LIT, keeping its hue."""
    out = scale(color, level)
    top = max((color >> 16) & 0xFF, (color >> 8) & 0xFF, color & 0xFF)
    if top and max((out >> 16) & 0xFF, (out >> 8) & 0xFF, out & 0xFF) < MIN_LIT:
        out = scale(color, MIN_LIT / top)
    # round each part to a step the panel can show (nearest, not down)
    r, g, b = [min(255, (((out >> sh) & 0xFF) + STEP // 2) // STEP * STEP) for sh in (16, 8, 0)]
    return (r << 16) | (g << 8) | b


def mix(a, b, t):
    """Blend colour a toward b (t = 0..1)."""
    out = 0
    for sh in (16, 8, 0):
        ca, cb = (a >> sh) & 0xFF, (b >> sh) & 0xFF
        out |= int(ca + (cb - ca) * t) << sh
    return out


class Gfx:
    def __init__(self, display=None, ncolors=256):
        self.display = display
        self.bmp = displayio.Bitmap(W, H, ncolors)
        self.pal = displayio.Palette(ncolors)
        self.ncolors = ncolors
        self.base = [0] * ncolors      # un-dimmed colours (the simulator reads these)
        self.level = 1.0
        self.trace = None              # tests set this to a list to record text draws
        self.reset_colors()
        self.root = displayio.Group()
        self.root.append(displayio.TileGrid(self.bmp, pixel_shader=self.pal))
        if display is not None:
            display.root_group = self.root

    # ---- colours ----
    def reset_colors(self):
        self.idx = {0: 0}
        self.n = 1
        self.pal[0] = 0

    def c(self, color):
        """Palette slot for a 0xRRGGBB colour."""
        i = self.idx.get(color)
        if i is None:
            if self.n >= self.ncolors:
                return self._nearest(color)
            i = self.n
            self.n += 1
            self.idx[color] = i
            self.base[i] = color
            self.pal[i] = scale_visible(color, self.level)
        return i

    def _nearest(self, color):
        best, bd = 0, 1 << 30
        r, g, b = color >> 16, (color >> 8) & 255, color & 255
        for i in range(1, self.n):
            o = self.base[i]
            d = abs(r - (o >> 16)) + abs(g - ((o >> 8) & 255)) + abs(b - (o & 255))
            if d < bd:
                best, bd = i, d
        return best

    def set_level(self, level):
        if level == self.level:
            return
        self.level = level
        for i in range(1, self.n):
            self.pal[i] = scale_visible(self.base[i], level)

    # ---- drawing ----
    def clear(self, color=0):
        self.bmp.fill(self.c(color))
        if self.trace is not None:
            del self.trace[:]

    def px(self, x, y, color):
        if 0 <= x < W and 0 <= y < H:
            self.bmp[x, y] = self.c(color)

    def get(self, x, y):
        """Colour (0xRRGGBB) at a pixel."""
        return self.base[self.bmp[x, y]]

    def rect(self, x, y, w, h, color):
        x0, y0 = max(0, x), max(0, y)
        x1, y1 = min(W, x + w), min(H, y + h)
        if x1 <= x0 or y1 <= y0:
            return
        i = self.c(color)
        if bitmaptools is not None:
            bitmaptools.fill_region(self.bmp, x0, y0, x1, y1, i)
        else:
            b = self.bmp
            for yy in range(y0, y1):
                for xx in range(x0, x1):
                    b[xx, yy] = i

    def box(self, x, y, w, h, color):
        self.rect(x, y, w, 1, color)
        self.rect(x, y + h - 1, w, 1, color)
        self.rect(x, y, 1, h, color)
        self.rect(x + w - 1, y, 1, h, color)

    def line(self, x0, y0, x1, y1, color):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.px(x0, y0, color)
            if x0 == x1 and y0 == y1:
                return
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def text_width(self, s, font=SMALL, scale=1):
        return font.width(s, scale)

    def text(self, s, x, y, color, font=SMALL, scale=1, align="left"):
        """Draw text with its top-left at (x, y). align='center' or 'right' moves x
        to the middle / right edge of the text. Returns the width in pixels."""
        s = str(s)
        w = font.width(s, scale)
        if align == "center":
            x -= w // 2
        elif align == "right":
            x -= w
        if self.trace is not None:
            self.trace.append((s, x, y, color, w, font.height * scale))
        i = self.c(color)
        b = self.bmp
        fh = font.height * scale
        for ch in s:
            gw, pts = font.glyph(ch)
            inside = x >= 0 and y >= 0 and x + gw * scale <= W and y + fh <= H
            if scale == 1 and inside:
                for dx, dy in pts:
                    b[x + dx, y + dy] = i
            elif scale == 1:
                for dx, dy in pts:
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < W and 0 <= yy < H:
                        b[xx, yy] = i
            else:
                for dx, dy in pts:
                    self.rect(x + dx * scale, y + dy * scale, scale, scale, color)
            x += (gw + 1) * scale
        return w

    def icon(self, rows, x, y, scale=1, pal=PAL16):
        """Draw a pixel picture made of hex-digit strings ('.' = see-through)."""
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch != "." and ch != " ":
                    col = pal[HEXD.index(ch.upper())]
                    if scale == 1:
                        self.px(x + i, y + j, col)
                    else:
                        self.rect(x + i * scale, y + j * scale, scale, scale, col)

    def bar(self, x, y, w, h, frac, color, back=0x202020):
        """A progress/timer bar, frac = 0..1."""
        frac = 0 if frac < 0 else (1 if frac > 1 else frac)
        fw = int(w * frac + 0.5)
        self.rect(x, y, w, h, back)
        self.rect(x, y, fw, h, color)

    def texts(self):
        """(tests) all strings drawn since the last clear()."""
        return [t[0] for t in (self.trace or [])]

    def show(self):
        if self.display is not None:
            try:
                self.display.refresh(minimum_frames_per_second=0)
            except TypeError:
                self.display.refresh()


def wrap(s, width_chars=16):
    """Split text into lines that fit (16 small letters per 64 px)."""
    out, line = [], ""
    for word in s.split(" "):
        while len(word) > width_chars:
            if line:
                out.append(line)
                line = ""
            out.append(word[:width_chars])
            word = word[width_chars:]
        if not line:
            line = word
        elif len(line) + 1 + len(word) <= width_chars:
            line += " " + word
        else:
            out.append(line)
            line = word
    if line:
        out.append(line)
    return out
