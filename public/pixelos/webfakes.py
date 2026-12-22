"""webfakes: PixelOS in a web browser.

A browser port of firmware/sim/fakes.py from the Pixel Clock repo (same fake parts: displayio,
board, I2C, seesaw buttons, splitter, DS3231, tilt sensor, Wii Classic pads, I2S speaker,
Wi-Fi/NTP, nvm). The REAL code.py, pixelos/ and apps/ run unchanged on top of it.

Differences from the desktop simulator:
  * No endless frame loop. boot() starts PixelOS up to its first app, then the page calls
    tick() about 30 times a second (requestAnimationFrame) and draws the 64x64 bitmap.
  * Time is the real time: the page passes the UTC clock and the browser's time zone.
  * The speaker becomes WebAudio square-wave notes; settings and high scores (nvm) are
    handed back to the page, which keeps them in localStorage.

    import webfakes
    webfakes.install()
    webfakes.boot("/pixel/firmware", utc=..., tz_offset_s=..., nvm=b"...")
    frame = webfakes.tick(utc, p1=["A"], p2=[], arcade=["B1"])
"""
import sys
import os
import types
import time as T
import calendar
import builtins
import importlib

_real_open = builtins.open
FIRMWARE = "/pixel/firmware"


class World:
    """Everything outside the computer: the parts plugged in, the buttons held, the time."""

    def reset(self):
        self.i2c_devices = {0x68, 0x3A, 0x70, 0x19}
        self.mux_devices = {0: {0x52}, 1: {0x52}}
        self.pad_hr = {0: True, 1: False}
        self.pads = {0: set(), 1: set()}
        self.pad_quirks = {}
        self.pressed = set()                # arcade seesaw pins held (18 = button 1, 19 = button 2)
        self.accel = (0.0, 0.0, 1.0)
        self.utc = 0.0
        self.offset = -8 * 3600
        self.wifi = True
        self.frames = 0
        self.display = None
        self.files = {}                     # no /sounds/alarm.mp3: the alarm beeps instead
        self.readonly = True                # like real CircuitPython: saves go to nvm
        self.nvm = bytearray(8192)
        self.nvm_dirty = False
        self.leds = {}
        self.pad_regs = {}
        self.audio_cmds = []

    def __init__(self):
        self.reset()


W = World()


def mod(name, **attrs):
    m = types.ModuleType(name)
    m.__dict__.update(attrs)
    sys.modules[name] = m
    return m


# ------------------------------------------------------------------ time
def _sleep(s):
    W.utc += s


def make_time():
    t = types.ModuleType("time")
    # Keep everything the real module has (Pyodide itself uses some of it), then fake the clock.
    for k in dir(T):
        if not k.startswith("__"):
            setattr(t, k, getattr(T, k))
    t.struct_time = T.struct_time
    t.mktime = lambda st: calendar.timegm(tuple(st)[:6] + (0, 0, 0))
    t.localtime = lambda s=None: T.gmtime(W.utc if s is None else s)
    t.monotonic = lambda: W.utc
    t.monotonic_ns = lambda: int(round(W.utc * 1e9))
    t.sleep = _sleep
    t.time = lambda: W.utc
    return t


# ------------------------------------------------------------------ I2C
def encode_pad(held, fmt):
    from pixelos.wiipad import encode
    return encode(held, fmt)


class FakeClassic:
    """A SNES-Classic-style pad on the Wii adapter, at 0x52 on one mux channel."""

    # Clone quirks, per channel in W.pad_quirks[n] (all optional):
    #   nack_fe   refuses (NACKs) the FE 03 write
    #   hr_only   always sends format 3 (clone NES/SNES pads)
    #   std_only  always sends format 1, ignores FE 03 (clone Wii pads)
    #   ident     the 6 ID bytes it reports (clones can lie about byte 4)
    #   tail      what format 1 puts in bytes 6-7 (real pads: 00; default here FF)
    #   all_ff    every read gives FF FF FF ... (stuck / un-set-up clone)
    #   nack_reads  this many reads fail with an I2C error, then it's fine
    #   nack_id   the ID read fails
    def __init__(self, n):
        self.n = n
        self.q = W.pad_quirks.get(n, {})
        self.fmt = 3 if self.q.get("hr_only") else 1
        self.ptr = 0
        self.unlocked = False
        self.writes = []

    def write(self, data):
        data = bytes(data)
        self.writes.append(data)
        if data == b"\xf0\x55":
            self.unlocked = True
        elif data[:1] == b"\xfe" and len(data) == 2:
            if self.q.get("nack_fe"):
                raise OSError(5, "fake clone: NACK on FE")
            if self.q.get("hr_only") or self.q.get("std_only"):
                return
            if W.pad_hr.get(self.n) and data[1] == 3:
                self.fmt = 3
        elif len(data) == 1:
            self.ptr = data[0]

    def reset(self):
        """Power blip / quick re-plug: the pad forgets its set-up."""
        self.unlocked = False
        self.fmt = 3 if self.q.get("hr_only") else 1

    def read(self, buf):
        if self.q.get("nack_reads", 0) > 0:
            self.q["nack_reads"] -= 1
            raise OSError(5, "fake: read glitch")
        tail = self.q.get("tail", 0xFF)
        if self.ptr == 0xFA:
            if self.q.get("nack_id"):
                raise OSError(5, "fake clone: no ID")
            out = self.q.get("ident") or bytes((0x01 if self.fmt == 3 else 0x00, 0x00, 0xA4, 0x20, self.fmt, 0x01))
        elif self.q.get("all_ff"):
            out = b"\xff" * 8
        elif self.unlocked:
            out = encode_pad(W.pads[self.n], self.fmt)
        else:
            out = b"\x00" * 8      # not set up yet: looks like every button held
        for i in range(len(buf)):
            buf[i] = out[i] if i < len(out) else tail


class FakeLIS3DH:
    def __init__(self):
        self.ptr = 0

    def write(self, data):
        self.ptr = data[0] & 0x7F

    def read(self, buf):
        vals = []
        for g in W.accel:
            v = int(g * 16384)
            v = max(-32768, min(32767, v)) & 0xFFFF
            vals += [v & 0xFF, v >> 8]
        for i in range(len(buf)):
            buf[i] = vals[i] if self.ptr == 0x28 and i < 6 else 0


class Bus:
    def __init__(self, channel=None):
        self.channel = channel
        self.lis = FakeLIS3DH()

    def _devs(self):
        devs = set(W.i2c_devices)
        if self.channel is not None:
            devs |= W.mux_devices.get(self.channel, set())
        return devs

    def _dev(self, addr):
        if addr not in self._devs():
            raise OSError(19, "No such device")
        if addr == 0x52 and self.channel is not None:
            regs = W.pad_regs.setdefault(self.channel, FakeClassic(self.channel))
            return regs
        if addr == 0x19:
            return self.lis
        raise OSError(5, "fake: no model for 0x%02x" % addr)

    def try_lock(self):
        return True

    def unlock(self):
        pass

    def scan(self):
        return sorted(self._devs())

    def writeto(self, addr, buf, **kw):
        self._dev(addr).write(buf)

    def readfrom_into(self, addr, buf, **kw):
        self._dev(addr).read(buf)

    def writeto_then_readfrom(self, addr, out, inb, **kw):
        d = self._dev(addr)
        d.write(out)
        d.read(inb)


# ------------------------------------------------------------------ displayio
class Bitmap:
    def __init__(self, w, h, n):
        self.width, self.height, self.n = w, h, n
        self.data = bytearray(w * h)

    def __setitem__(self, xy, v):
        x, y = xy
        if not (0 <= x < self.width and 0 <= y < self.height):
            raise IndexError("pixel off the bitmap: %r" % (xy,))
        self.data[y * self.width + x] = v

    def __getitem__(self, xy):
        x, y = xy
        return self.data[y * self.width + x]

    def fill(self, v):
        self.data[:] = bytes([v]) * len(self.data)


class Palette:
    def __init__(self, n):
        self.colors = [0] * n

    def __setitem__(self, i, c):
        self.colors[i] = c

    def __getitem__(self, i):
        return self.colors[i]

    def __len__(self):
        return len(self.colors)


class TileGrid:
    def __init__(self, bitmap, pixel_shader=None, **kw):
        self.bitmap, self.pixel_shader = bitmap, pixel_shader


class Group(list):
    pass


def fill_region(bmp, x1, y1, x2, y2, v):
    w = bmp.width
    row = bytes([v]) * (x2 - x1)
    for y in range(y1, y2):
        bmp.data[y * w + x1:y * w + x2] = row


class Display:
    def __init__(self):
        self.rotation = 0
        self.root_group = None
        self.auto_refresh = True

    def refresh(self, **kw):
        # The browser draws the bitmap itself after every step(), so a refresh only counts.
        W.frames += 1


class Matrix:
    def __init__(self, **kw):
        self.display = Display()
        W.display = self.display


# ------------------------------------------------------------------ seesaw / mux / rtc
class Seesaw:
    INPUT_PULLUP = 2

    def __init__(self, i2c, addr=0x49):
        self.addr = addr

    def pin_mode_bulk(self, pins, mode):
        pass

    def digital_read_bulk(self, pins, delay=0.008):
        _sleep(delay)
        v = pins
        for p in W.pressed:
            v &= ~(1 << p)
        return v


class PWMOut:
    def __init__(self, ss, pin):
        self.pin = pin
        self._d = 0
        W.leds[pin] = 0

    @property
    def duty_cycle(self):
        return self._d

    @duty_cycle.setter
    def duty_cycle(self, v):
        self._d = v
        W.leds[self.pin] = v


class PCA9546A:
    def __init__(self, i2c):
        pass

    def __getitem__(self, ch):
        return Bus(ch)


class DS3231:
    def __init__(self, i2c):
        pass

    @property
    def datetime(self):
        return T.gmtime(W.utc + W.offset)

    @datetime.setter
    def datetime(self, st):
        pass


# ------------------------------------------------------------------ audio
class I2SOut:
    """The speaker. Each looping square-wave sample becomes a WebAudio square note."""

    def __init__(self, *pins):
        self.playing = None

    def play(self, s, loop=False):
        self.playing = s
        freq = getattr(s, "freq", 0)
        if freq:
            W.audio_cmds.append(("play", freq, getattr(s, "amp", 0)))

    def stop(self):
        if self.playing is not None:
            W.audio_cmds.append(("stop", 0, 0))
        self.playing = None


class RawSample:
    def __init__(self, buf, sample_rate=8000):
        self.n, self.rate = len(buf), sample_rate
        self.freq = sample_rate / max(1, len(buf))      # one wave per buffer (sound.py)
        self.amp = abs(buf[0]) if len(buf) else 0


class MP3:
    def __init__(self, f):
        # No MP3 player in the browser: the alarm falls back to its beeping tune.
        raise OSError(2, "no mp3 in the browser")


# ------------------------------------------------------------------ wifi / ntp
class Radio:
    connected = True

    def connect(self, ssid, pw):
        if W.wifi:
            self.connected = True
        else:
            raise OSError("no AP")


class NTP:
    def __init__(self, pool, tz_offset=0):
        pass

    @property
    def datetime(self):
        if not W.wifi:
            raise OSError("no network")
        return T.gmtime(W.utc)


# ------------------------------------------------------------------ files
class FakeFile:
    def __init__(self, path, mode):
        self.path, self.mode = path, mode
        self.buf = W.files.get(path, "") if "r" in mode else ""

    def read(self, *a):
        return self.buf

    def write(self, s):
        self.buf += s

    def close(self):
        if "w" in self.mode:
            W.files[self.path] = self.buf

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


def _virtual(p):
    return isinstance(p, str) and (p == "/pixelos.json" or p.startswith("/sounds/"))


def fake_open(p, mode="r", *a, **k):
    if _virtual(p):
        if "w" in mode or "a" in mode:
            if W.readonly:
                raise OSError(30, "Read-only filesystem")
            return FakeFile(p, mode)
        if p not in W.files:
            raise OSError(2, "No such file")
        return FakeFile(p, mode)
    return _real_open(p, mode, *a, **k)


class WatchedNvm(bytearray):
    """microcontroller.nvm that tells the page when PixelOS saved something."""

    def __setitem__(self, i, v):
        bytearray.__setitem__(self, i, v)
        W.nvm_dirty = True


# ------------------------------------------------------------------ install
_installed = False


def install():
    global _installed
    if _installed:
        return
    _installed = True
    sys.modules["time"] = make_time()
    mod("board", I2C=lambda: Bus(), A1="A1", A2="A2", A3="A3")
    mod("digitalio", Direction=types.SimpleNamespace(INPUT="in"), Pull=types.SimpleNamespace(UP="up"))
    mod("displayio", Bitmap=Bitmap, Palette=Palette, TileGrid=TileGrid, Group=Group)
    mod("bitmaptools", fill_region=fill_region)
    mod("adafruit_matrixportal")
    mod("adafruit_matrixportal.matrix", Matrix=Matrix)
    mod("audiobusio", I2SOut=I2SOut)
    mod("audiocore", RawSample=RawSample)
    mod("audiomp3", MP3Decoder=MP3)
    mod("adafruit_ds3231", DS3231=DS3231)
    mod("adafruit_tca9548a", PCA9546A=PCA9546A)
    mod("adafruit_seesaw")
    mod("adafruit_seesaw.seesaw", Seesaw=Seesaw)
    mod("adafruit_seesaw.pwmout", PWMOut=PWMOut)
    mod("wifi", radio=Radio())
    mod("socketpool", SocketPool=lambda r: None)
    mod("adafruit_ntp", NTP=NTP)
    mod("rtc", RTC=lambda: types.SimpleNamespace(datetime=None))
    mod("microcontroller", nvm=W.nvm)
    builtins.open = fake_open
    os.environ.setdefault("CIRCUITPY_WIFI_SSID", "BrowserNet")
    sys.dont_write_bytecode = True       # edited apps must never load a stale .pyc


def purge():
    for name in list(sys.modules):
        if name == "pixelos" or name.startswith("pixelos.") or name == "apps" or name.startswith("apps."):
            del sys.modules[name]


OS = None


def os_():
    return OS


def boot(firmware=FIRMWARE, utc=None, tz_offset_s=-8 * 3600, nvm=None, settings=None):
    """Start PixelOS: PARTS CHECK (instant), set the time, open the CLOCK app. Returns the OS."""
    global OS
    install()
    W.reset()
    W.utc = float(utc if utc is not None else T.time())
    W.offset = int(tz_offset_s)
    W.nvm = WatchedNvm(8192)
    if nvm:
        W.nvm[0:len(nvm)] = bytes(nvm)[:8192]
    W.nvm_dirty = False
    sys.modules["microcontroller"].nvm = W.nvm
    sys.modules["wifi"].radio.connected = True
    purge()
    if firmware not in sys.path:
        sys.path.insert(0, firmware)
    importlib.invalidate_caches()
    os.chdir(firmware)
    import pixelos.kernel as kernel
    # The real kernel loops forever; in a browser the page drives the frames instead.
    kernel.OS.run = lambda self, first="clock": self.switch(first)
    with _real_open(os.path.join(firmware, "code.py")) as f:
        src = f.read()
    if settings:
        import re
        for k, v in settings.items():
            src = re.sub(r'^(\s*"%s": )[^,]*,' % k, lambda m: m.group(1) + repr(v) + ",", src, flags=re.M)
    started = W.utc
    g = {"__name__": "__main__"}
    exec(compile(src, "code.py", "exec"), g)
    # The PARTS CHECK skipped ahead in fake time; snap back to the real clock.
    W.utc = max(started, float(utc if utc is not None else started))
    OS = sys.modules["pixelos.startup"].OS_INSTANCE
    OS.inputs.consume_all()
    return OS


ARCADE_PINS = {"B1": 18, "B2": 19}


def tick(utc=None, p1=(), p2=(), arcade=(), tilt=(0.0, 0.0)):
    """Run one frame with these buttons held. Returns (pixels, palette, leds, audio, nvm_or_None, app)."""
    o = OS
    if utc is not None and utc > W.utc:
        W.utc = float(utc)
    W.pads[0] = set(p1)
    W.pads[1] = set(p2)
    W.pressed = {ARCADE_PINS[b] for b in arcade if b in ARCADE_PINS}
    W.accel = (float(tilt[0]), float(tilt[1]), 1.0)
    now = int(W.utc * 1000)
    last = getattr(o, "_web_last", now - 33)
    dt = max(0.0, min(0.1, (now - last) / 1000))
    o._web_last = now
    o.step(now, dt)
    hw = o.hw
    leds = [max(0, v) for v in hw._led_val] if hw is not None else [0, 0]
    audio = W.audio_cmds[:]
    del W.audio_cmds[:]
    nvm = None
    if W.nvm_dirty:
        W.nvm_dirty = False
        nvm = bytes(W.nvm)
    return bytes(o.gfx.bmp.data), list(o.gfx.base), leds, audio, nvm, o.cur


def install_app(name, source):
    """Save an app file (e.g. the Make-your-own-app editor) and refresh the menu."""
    o = OS
    path = os.path.join(FIRMWARE if o is None else os.getcwd(), "apps", name + ".py")
    with _real_open(path, "w") as f:
        f.write(source)
    importlib.invalidate_caches()
    if o is not None:
        if o.cur == name:
            o.switch("menu")
        o.discover()
    return path


def launch(name):
    """Jump straight into an app (the page's app buttons and the editor's RUN)."""
    o = OS
    names = [a[0] for a in o.apps]
    if name not in names and name != "menu":
        raise KeyError(name)
    o.switch(name)
    if name != "menu":
        o.menu.i = names.index(name)
    return o.cur


def apps():
    return [[a[0], a[1]] for a in OS.apps]
