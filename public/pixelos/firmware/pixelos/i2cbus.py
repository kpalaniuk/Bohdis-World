# i2cbus.py - the two wires every board shares, slow enough for the controllers.
#
# Our controllers hold the clock wire down while they think. The Portal's I2C gives up
# on that above about 12 kHz (measured: 12.5 kHz always works, 15 kHz never does), so
# EVERYTHING runs at 10 kHz. (Changing speed means rebuilding the bus, and doing that
# many times a second locked the Portal up after about a minute.)
# They also answer to EVERY address, so never scan() while a controller is switched in.
# scan() and probe() always run at 100 kHz, too fast for a controller: never use them on one.
# A jammed bus is freed and built again: carrying on with it crashed CircuitPython. But
# every rebuild leaks a little memory (CircuitPython 9.2.9), so ONLY do it for a real jam.
# An empty socket says "nobody home" in about 1 ms; a jam takes longer.
import time
import board
import busio
import digitalio

FAST = SLOW = 10000
MUX = 0x70
JAM_MS = 6


class SharedBus:
    def __init__(self):
        self.speed = 0
        self._bus = None
        self._open(SLOW)
        while not self.try_lock():
            pass
        try:
            self.writeto(MUX, b"\x00")   # a restart can leave a controller switched in
        except OSError:
            pass
        self.gear(FAST)
        self.unlock()

    def _open(self, speed):
        if self._bus is not None:
            if self.speed == speed:
                return
            self._bus.deinit()
            self._bus = None
        self.speed = speed
        try:
            self._bus = busio.I2C(board.SCL, board.SDA, frequency=speed)
        except RuntimeError as e:      # a wire is held down: a short or a backwards plug
            print("I2C jammed:", e)

    def _real(self):
        if self._bus is None:
            self._open(self.speed)
            if self._bus is None:
                raise OSError(5)
            self._bus.try_lock()
        return self._bus

    def recover(self, speed=FAST):
        """Tick the clock wire until whoever is stuck lets go, then start again (locked)."""
        if self._bus is not None:
            self._bus.deinit()
            self._bus = None
        clk = digitalio.DigitalInOut(board.SCL)
        clk.switch_to_output(True, digitalio.DriveMode.OPEN_DRAIN)
        for _ in range(20):
            clk.value = False
            time.sleep(0.001)
            clk.value = True
            time.sleep(0.001)
        clk.deinit()
        self._open(speed)
        if self._bus is not None:
            self._bus.try_lock()

    def gear(self, speed):
        """Change speed. Only while locked; stays locked."""
        if speed != self.speed or self._bus is None:
            self._open(speed)
            if self._bus is not None:
                self._bus.try_lock()

    # ---- the same calls as busio.I2C, so the libraries can use this ----
    def try_lock(self):
        return True if self._bus is None else self._bus.try_lock()

    def unlock(self):
        if self._bus is not None:
            self._bus.unlock()

    def scan(self):
        return [] if self._bus is None else self._bus.scan()

    def probe(self, addr):
        return self._real().probe(addr)

    def writeto(self, addr, buf, **kw):
        self._real().writeto(addr, buf, **kw)

    def readfrom_into(self, addr, buf, **kw):
        self._real().readfrom_into(addr, buf, **kw)

    def writeto_then_readfrom(self, addr, out, inb, **kw):
        self._real().writeto_then_readfrom(addr, out, inb, **kw)


class PadPort:
    """One controller socket on the SPLITTER. Locking it switches it in, slowly."""

    def __init__(self, bus, channel):
        self.bus = bus
        self.pick = bytes((1 << channel,))

    def _do(self, call, *args):
        t = time.monotonic_ns()
        try:
            call(*args)
        except OSError:
            if time.monotonic_ns() - t > JAM_MS * 1000000:
                print("I2C jam: starting the bus again")
                self.bus.recover(SLOW)
            raise

    def try_lock(self):
        if not self.bus.try_lock():
            return False
        self.bus.gear(SLOW)
        try:
            self._do(self.bus.writeto, MUX, self.pick)
        except OSError:
            self.unlock()
            raise
        return True

    def unlock(self):
        for _ in range(3):             # always switch the controller out again
            try:
                self.bus.writeto(MUX, b"\x00")
                break
            except OSError:
                self.bus.recover(SLOW)
        self.bus.gear(FAST)
        self.bus.unlock()

    def writeto(self, addr, buf):
        self._do(self.bus.writeto, addr, buf)

    def readfrom_into(self, addr, buf):
        self._do(self.bus.readfrom_into, addr, buf)
