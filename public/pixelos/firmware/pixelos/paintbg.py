# paintbg.py - the Pixel Paint pictures: load them, save them, show them (also behind the clock).
#
# Six pictures live in /paint/1.bin ... 6.bin: "PXP1" + 2048 bytes (two LEDs per byte).
# If the program can't write files (the clock is plugged into a computer), the picture you
# are drawing goes into store.data["paint"] instead, and moves to its file later.
import os
from pixelos.gfx import PAL16, scale
from pixelos.store import pack_pixels, unpack_pixels
try:
    import bitmaptools
except ImportError:
    bitmaptools = None

# The panel has only a few steps of light, so plain dimming makes colours look the same (at brightness 1
# seven pairs did). So: for white = 2, 3, 4, 5, 6 steps, our 16 colours mixed by hand. 420 = red 4,
# green 2, blue 0. A lonely step 1 is the shortest flash, and that one shakes: used as little as we can.
TINTS = ("000001102021110111122222200210220020002022202221",
         "000002201021210111222333300320330030013023312321",
         "000002202021210222233444400420440040014034423432",
         "000002302031310222333555500520550050015045523542",
         "000002302032310222444666600630660060026046624642")

DIR = "/paint"
SLOTS = 6
MAGIC = b"PXP1"


class _Disk:
    """with DISK: programs may write files. CircuitPython normally keeps the drive read-only for
    us. On wall power we may open it: only while saving, then it's closed again. (Plugged into
    a computer the drive belongs to the computer, and opening it does nothing.)"""
    depth = 0

    def _set(self, readonly):
        try:
            import storage
            storage.remount("/", readonly=readonly)
        except (ImportError, AttributeError, RuntimeError, OSError):
            pass

    def __enter__(self):
        if self.depth == 0:
            self._set(False)
        self.depth += 1

    def __exit__(self, *_):
        self.depth -= 1
        if self.depth == 0:
            try:
                os.sync()
            except (AttributeError, OSError):
                pass
            self._set(True)


DISK = _Disk()


def path(n, end=".bin"):
    return "{}/{}{}".format(DIR, n, end)


def writable():
    with DISK:
        return writable_()


def writable_():
    """Can we make files right now?"""
    try:
        os.mkdir(DIR)
    except OSError:
        pass                    # it's there already (or we can't: the next line finds out)
    try:
        with open(DIR + "/test", "wb") as f:
            f.write(b"ok")
        os.remove(DIR + "/test")
        return True
    except OSError:
        return False


def used(n):
    for end in (".bin", ".tmp"):
        try:
            os.stat(path(n, end))
            return True
        except OSError:
            pass
    return False


def _read(name):
    try:
        with open(name, "rb") as f:
            raw = f.read()
    except OSError:
        return None
    if len(raw) != 2052 or raw[:4] != MAGIC:
        return None
    px = bytearray(4096)
    for k in range(2048):
        b = raw[k + 4]
        px[2 * k] = b >> 4
        px[2 * k + 1] = b & 15
    return px


def load(store, n):
    """Picture n as 4096 colour numbers, or None if there isn't one."""
    d = store.data
    if d.get("paint") and d.get("paint_slot", 1) == n:
        try:
            return bytearray(unpack_pixels(d["paint"]))
        except (ValueError, IndexError):
            pass
    px = _read(path(n))
    if px is None:
        px = _read(path(n, ".tmp"))     # the power went off in the middle of a save
        if px is not None:
            _swap_in(n)
    return px


def _swap_in(n):
    with DISK:
        return _swap_in_(n)


def _swap_in_(n):
    try:
        os.remove(path(n))
    except OSError:
        pass
    try:
        os.rename(path(n, ".tmp"), path(n))
        return True
    except OSError:
        return False


def _write(n, px):
    with DISK:
        return _write_(n, px)


def _write_(n, px):
    raw = bytearray(MAGIC) + bytearray(2048)
    for k in range(2048):
        raw[k + 4] = (px[2 * k] << 4) | px[2 * k + 1]
    try:
        with open(path(n, ".tmp"), "wb") as f:
            f.write(raw)
        return _read(path(n, ".tmp")) == px and _swap_in(n)     # check it before the old one goes
    except OSError:
        return False


def save(store, n, px):
    """Returns "file", "nvm" (no files allowed) or None (it did not work)."""
    d = store.data
    was = d.get("paint_slot", 1)
    if d.get("paint") and was != n:     # another picture still waits there: file it first
        if not _write(was, load(store, was)):
            return None
        del d["paint"]
    if _write(n, px):
        if was != n or "paint" in d:
            old = d.pop("paint", None)
            d["paint_slot"] = n
            if store.save() is None and old:
                d["paint"] = pack_pixels(px)
        return "file"
    d["paint_slot"] = n
    d["paint"] = pack_pixels(px)
    return store.save()


def erase(n):
    with DISK:
        return erase_(n)


def erase_(n):
    for end in (".bin", ".tmp"):
        try:
            os.remove(path(n, end))
        except OSError:
            pass


def tint(g):
    """Give the 16 paint colours their hand-mixed light for the brightness of right now."""
    top = max(2, (int(255 * g.level) + 8) // 16)         # white, in steps
    t, f = TINTS[min(top, 6) - 2], 16 * max(top, 6) / 6
    for k in range(1, 16):
        r, gr, b = [min(255, int(int(ch) * f)) for ch in t[3 * k:3 * k + 3]]
        g.pal[g.c(PAL16[k])] = (r << 16) | (gr << 8) | b


_fast = hasattr(bitmaptools, "arrayblit")


def rows(g, px, y0, y1):
    """Copy rows y0..y1-1 to the screen. px holds palette slots."""
    global _fast
    if _fast:
        try:
            bitmaptools.arrayblit(g.bmp, memoryview(px)[y0 * 64:y1 * 64], x1=0, y1=y0, x2=64, y2=y1)
            return
        except (TypeError, ValueError):
            _fast = False       # this CircuitPython wants something else: the slow way works too
    b = g.bmp
    i = y0 * 64
    for y in range(y0, y1):
        for x in range(64):
            b[x, y] = px[i]
            i += 1


class Background:
    """A dimmed picture behind the clock. Words get a black edge so they stay easy to read."""

    def __init__(self, ctx, n):
        self.px = load(ctx.store, n) if _fast else None    # the slow way is too slow for a clock
        if self.px is not None:
            slot = [ctx.gfx.c(scale(c, 0.3)) for c in PAL16]
            px = self.px
            for i in range(4096):
                px[i] = slot[px[i]]

    def under(self, g):
        """Draw the picture, and hand back a gfx that puts black edges around words."""
        self.g = g
        self.rect, self.text_width = g.rect, g.text_width
        rows(g, self.px, 0, 64)
        return self

    def text(self, s, x, y, color, font=None, scale=1, align="left"):
        from pixelos.font import SMALL
        g = self.g
        font = font or SMALL
        w = font.width(s, scale)
        if align != "left":
            x -= w // 2 if align == "center" else w
        edge = 2 if scale > 1 else 1
        side = scale + 2 * edge
        xx = x
        for ch in s:
            gw, pts = font.glyph(ch)
            for dx, dy in pts:
                g.rect(xx + dx * scale - edge, y + dy * scale - edge, side, side, 0)
            xx += (gw + 1) * scale
        return g.text(s, x, y, color, font=font, scale=scale)
