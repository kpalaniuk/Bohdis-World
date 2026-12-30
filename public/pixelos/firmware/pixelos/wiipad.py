# wiipad.py - read SNES-Classic-style controllers through the Wii plug adapter (#4836).
#
# SNES Classic / NES Classic / Wii Classic controllers all speak the Wii *Classic
# Controller* extension protocol (NOT the Nunchuk one) at I2C address 0x52:
#   1. write F0 55, then FB 00   -> "unencrypted" mode
#   2. write FE 03               -> ask for data format 3 ("high-res", 8-byte reports)
#   3. read the 6-byte ID at FA  -> byte 4 is register FE (the format), byte 5 the type
#   4. every frame: write 00, wait, read 8 bytes (format 1 only fills the first 6)
#
# Buttons are ACTIVE LOW: a 0 bit means "pressed".
#   format 1 (standard, 6 bytes): buttons are bytes 4 and 5
#   format 3 (high-res, 8 bytes): bytes 0-5 are sticks/triggers, buttons are bytes 6 and 7
#
#   button byte "hi" (4 or 6):  bit7 RIGHT  bit6 DOWN  bit5 L   bit4 SELECT(-)
#                               bit3 HOME   bit2 START(+)  bit1 R  bit0 (always 1)
#   button byte "lo" (5 or 7):  bit7 ZL  bit6 B  bit5 Y  bit4 A  bit3 X  bit2 ZR
#                               bit1 LEFT  bit0 UP
# Same bit map as Adafruit's adafruit_wii_classic library and wiibrew.org.
#
# Third-party (clone) pads don't all follow the rules, so this reader is careful:
#   * Some clones refuse (NACK) the FE 03 write. That's fine: we keep going.
#   * Clone NES/SNES pads often ONLY send format 3; clone Wii pads often ONLY format 1.
#     Their ID byte can lie, so the data picks the format (format 1 leaves bytes 6-7
#     at 00), and we switch if only the other format makes sense for a few reads.
#   * CircuitPython's time.sleep() rounds to whole milliseconds, so the read delay
#     must be >= 1 ms (0.0003 would be 0 ms). We use 2 ms, like Adafruit's library.
#   * NES/SNES Classic pads need a moment after power-up, so set-up waits 100 ms
#     after F0 55 (Adafruit's library does the same).
#   * One bad read is ignored. Several in a row (pad pulled out, or it reset and lost
#     its set-up) -> no buttons, and the pad is set up again (hot-plug).
#   * A Wii Nunchuk (ID xx xx A4 20 xx 00) has no pad buttons: it's ignored.
import time

READ_DELAY = 0.002   # s between "write 00" and the read (pads need >= 200 us)
UNLOCK_DELAY = 0.1   # s after F0 55 (slow clones and freshly plugged pads)
STEP_DELAY = 0.02    # s after the other set-up writes
RETRY_MS = 1000      # how often a missing pad is looked for again
ERR_LIMIT = 3        # I2C errors in a row before we call it unplugged
BAD_LIMIT = 15       # impossible reports in a row (~0.5 s) before setting it up again
SWAP_LIMIT = 5       # reads in a row that only make sense in the other format
FF_LIMIT = 90        # all-0xFF reports in a row (~3 s) before setting it up again

_HI = (("RIGHT", 0x80), ("DOWN", 0x40), ("L", 0x20), ("SELECT", 0x10),
       ("HOME", 0x08), ("START", 0x04), ("R", 0x02))
_LO = (("L", 0x80), ("B", 0x40), ("Y", 0x20), ("A", 0x10), ("X", 0x08),
       ("R", 0x04), ("LEFT", 0x02), ("UP", 0x01))   # ZL/ZR count as L/R
_ALL_FF = b"\xff" * 8


def decode(report, fmt=1):
    """Turn a raw report into a set of pressed button names.
    Returns None for a report that can't be real (bad length, all bits 0,
    or opposite d-pad directions at once): keep the last good state then."""
    if fmt == 3:
        if len(report) < 8:
            return None
        hi, lo = report[6], report[7]
    else:
        if len(report) < 6:
            return None
        hi, lo = report[4], report[5]
    if hi == 0 and lo == 0:
        return None            # every bit low = bus glitch / pad not set up yet
    held = set()
    for name, bit in _HI:
        if not hi & bit:
            held.add(name)
    for name, bit in _LO:
        if not lo & bit:
            held.add(name)
    if ("UP" in held and "DOWN" in held) or ("LEFT" in held and "RIGHT" in held):
        return None            # a real d-pad can't do this
    return held


def encode(held, fmt=1):
    """The opposite of decode (used by the simulator and the tests)."""
    hi, lo = 0xFF, 0xFF
    for name, bit in _HI:
        if name in held and name not in ("L", "R"):
            hi &= ~bit
    for name, bit in _LO:
        if name in held and name not in ("L", "R"):
            lo &= ~bit
    if "L" in held:
        hi &= ~0x20     # SNES Classic L/R are the digital trigger bits
    if "R" in held:
        hi &= ~0x02
    if fmt == 3:
        return bytes((0x80, 0x80, 0x80, 0x80, 0x00, 0x00, hi, lo))
    # standard format: sticks centred (LX=32, LY=32, RX=16, RY=16), triggers 0
    return bytes((0x60, 0xE0, 0x90, 0x00, hi, lo))


def is_nunchuk(ident):
    """Wii Nunchuk ID: xx xx A4 20 xx 00 (a Classic-type pad ends in 01)."""
    return (ident is not None and len(ident) >= 6 and ident[2] == 0xA4
            and ident[3] == 0x20 and ident[5] == 0x00)


def detect_format(report, ident=None):
    """Which format is this pad REALLY sending? Look at an idle 8-byte report."""
    if len(report) < 8 or (report[6] == 0 and report[7] == 0):
        return 1               # format 1 leaves bytes 6-7 empty
    d1, d3 = decode(report, 1), decode(report, 3)
    if d3 is not None and d1 is None:
        return 3               # e.g. clone NES pads: format 3 only, whatever the ID says
    if d1 is not None and d3 is None:
        return 1
    if report[4] == 0xFF and report[5] == 0xFF:
        return 1               # idle buttons (in format 3 these are the triggers: ~00)
    if ident is not None and len(ident) >= 5 and ident[4] == 3:
        return 3
    return 1


class ClassicController:
    def __init__(self, bus, addr=0x52):
        self.bus = bus          # a mux channel (or any I2C bus)
        self.addr = addr
        self.fmt = 1
        self.ok = False
        self.ident = None
        self.retry_at = 0
        self.held = set()
        self.reads = 0
        self.bad = 0            # impossible reports, all time
        self.inits = 0          # good set-ups (more than 1 = re-plugged or reset)
        self.junk = 0           # set-ups in a row that only gave junk (slows retries)
        self._clear_runs()

    def _clear_runs(self):
        self.err_run = 0
        self.bad_run = 0
        self.swap_run = 0
        self.ff_run = 0

    def _lock(self):
        while not self.bus.try_lock():
            pass

    def _write(self, data):
        self._lock()
        try:
            self.bus.writeto(self.addr, data)
        finally:
            self.bus.unlock()

    def _read(self, reg, n):
        buf = bytearray(n)
        self._lock()
        try:
            self.bus.writeto(self.addr, bytes((reg,)))
            time.sleep(READ_DELAY)
            self.bus.readfrom_into(self.addr, buf)
        finally:
            self.bus.unlock()
        return buf

    def _ident(self):
        try:
            return bytes(self._read(0xFA, 6))
        except OSError:
            return None         # ID not readable: the data decides

    def begin(self):
        """Set the pad up. False if nothing usable answered (poll() tries again)."""
        self.ok = False
        self._clear_runs()
        try:
            self._write(b"\xf0\x55")
            time.sleep(UNLOCK_DELAY)
            self._write(b"\xfb\x00")
            time.sleep(STEP_DELAY)
        except OSError:
            return False        # not plugged in (or not awake yet)
        self.ident = self._ident()
        if self.ident is None or self.ident[4] != 3:
            try:
                self._write(b"\xfe\x03")    # please send high-res reports
            except OSError:
                pass            # some clones refuse this; they send what they send
            time.sleep(STEP_DELAY)
            self.ident = self._ident()
        if is_nunchuk(self.ident):
            return False        # a Nunchuk has no pad buttons
        try:
            self._read(0x00, 8)              # the first report can be stale
            time.sleep(READ_DELAY)
            rep = self._read(0x00, 8)
        except OSError:
            return False
        self.fmt = detect_format(rep, self.ident)
        self.ok = True
        self.inits += 1
        print("controller found", self.ident and self.ident.hex(), "format", self.fmt)
        self.held = set()
        return True

    def _drop(self, now_ms, junk):
        self.ok = False
        self.held = set()
        if junk:                # it answers but makes no sense: set up again soon,
            self.junk += 1      # then back off so a broken pad can't stall the games
            self.retry_at = now_ms + (0 if self.junk == 1 else RETRY_MS * min(self.junk, 5))
        else:
            self.retry_at = now_ms + RETRY_MS

    def poll(self, now_ms):
        """Read the pad. Unplugged? Returns an empty set and looks again every second."""
        if not self.ok:
            if now_ms >= self.retry_at:
                self.retry_at = now_ms + RETRY_MS * max(1, min(self.junk, 5))
                self.begin()
            if not self.ok:
                self.held = set()
                return self.held
        try:
            rep = self._read(0x00, 8)   # 8 bytes always: works for both formats
        except OSError:
            self.err_run += 1
            if self.err_run >= ERR_LIMIT:
                self._drop(now_ms, False)   # unplugged
            return self.held                # one glitch: keep the last state
        self.err_run = 0
        self.reads += 1
        if rep == _ALL_FF:
            self.ff_run += 1
            if self.ff_run >= FF_LIMIT:
                self._drop(now_ms, True)    # looks un-set-up: set it up again
                return self.held
        else:
            self.ff_run = 0
        s = decode(rep, self.fmt)
        if s is None:
            other = 1 if self.fmt == 3 else 3
            if decode(rep, other) is not None:
                self.swap_run += 1
                if self.swap_run >= SWAP_LIMIT:
                    self.fmt = other        # the pad uses the other format after all
                    self.swap_run = 0
                    s = decode(rep, other)
            else:
                self.swap_run = 0
        else:
            self.swap_run = 0
        if s is None:
            self.bad += 1
            self.bad_run += 1
            if self.bad_run >= BAD_LIMIT:
                self._drop(now_ms, True)    # lost its set-up (reset / re-plugged): redo it
            return self.held
        self.bad_run = 0
        if rep != _ALL_FF:
            self.junk = 0
        self.held = s
        return self.held
