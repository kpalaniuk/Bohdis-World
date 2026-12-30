# hw.py - wake up every part, and keep going if one is missing.
#
#   I2C addresses: 0x19 tilt sensor (LIS3DH, on the Portal)   0x3A arcade buttons (seesaw)
#                  0x68 clock chip (DS3231)                    0x70 splitter (PCA9546 mux)
#                  0x52 controller adapters, mux channels 0 (P1) and 1 (P2)
import time
import board

ARC_B1, ARC_B2 = 2, 19       # LED Arcade 1x4: button 1 = SWITCH4, button 2 = SW #2 (nearest sockets)
ARC_LED1, ARC_LED2 = 1, 13   # and their lights: LED4, LED2
LIS3DH = 0x19
# How the tilt sensor sits in the case. If tilting right shows up as LEFT, flip a sign.
TILT_X, TILT_Y = 0, 1        # which sensor axis is screen-x / screen-y
TILT_SX, TILT_SY = 1, -1     # and its direction


def scan(bus):
    while not bus.try_lock():
        pass
    try:
        return bus.scan()
    finally:
        bus.unlock()


def slow_pads(bus):
    return hasattr(bus, "gear")


class Hardware:
    def __init__(self, rotation=0):
        from adafruit_matrixportal.matrix import Matrix
        # bit_depth 4: the panel is redrawn ~250 times a second. With 5 it is only ~120, and dim
        # colours (made of the shortest light pulses) shake.
        self.matrix = Matrix(width=64, height=64, bit_depth=4)
        self.display = self.matrix.display
        self.display.rotation = rotation
        try:
            self.display.auto_refresh = False   # we refresh once per frame: no tearing
        except AttributeError:
            pass
        try:
            from pixelos.i2cbus import SharedBus
            self.i2c = SharedBus()
        except ImportError:             # the simulator has no busio
            self.i2c = board.I2C()
        self.found = scan(self.i2c)
        print("I2C found:", [hex(a) for a in self.found])
        self.has_clock = 0x68 in self.found
        self.has_buttons = 0x3A in self.found
        self.has_split = 0x70 in self.found
        self.has_tilt = LIS3DH in self.found
        self.pads = [None, None]
        self.p1 = self.p2 = False
        self._turn = False
        self._pads_next = 0
        self._other_next = 0
        self._setup_pads()
        self.arcade = None
        self.leds = [None, None]
        self._led_val = [-1, -1]
        self._setup_arcade()
        self._setup_tilt()
        self.audio = None
        try:
            import audiobusio
            self.audio = audiobusio.I2SOut(board.A1, board.A2, board.A3)  # BCLK, LRC, DIN
        except Exception as e:  # amp not wired yet
            print("sound off:", e)
        self.rtc_chip = None
        if self.has_clock:
            import adafruit_ds3231
            self.rtc_chip = adafruit_ds3231.DS3231(self.i2c)
        self._arc_state = set()
        self._arc_next = 0
        self._accel = (0.0, 0.0, 1.0)
        self._accel_next = 0

    # ---- controllers ----
    def _setup_pads(self):
        if not self.has_split:
            return
        from pixelos.wiipad import ClassicController
        for n in (0, 1):
            if slow_pads(self.i2c):
                from pixelos.i2cbus import PadPort
                ch = PadPort(self.i2c, n)
            else:
                import adafruit_tca9548a
                ch = adafruit_tca9548a.PCA9546A(self.i2c)[n]
            pad = ClassicController(ch)
            here = pad.begin()
            if n == 0:
                self.p1 = here
            else:
                self.p2 = here
            self.pads[n] = pad    # unplugged pads keep retrying (hot-plug)

    # ---- arcade buttons ----
    def _setup_arcade(self):
        if not self.has_buttons:
            return
        from adafruit_seesaw.seesaw import Seesaw
        from adafruit_seesaw.pwmout import PWMOut
        self.arcade = Seesaw(self.i2c, addr=0x3A)
        self.arcade.pin_mode_bulk((1 << ARC_B1) | (1 << ARC_B2), self.arcade.INPUT_PULLUP)
        self.leds = [PWMOut(self.arcade, ARC_LED1), PWMOut(self.arcade, ARC_LED2)]
        for led in self.leds:
            led.duty_cycle = 0
        self._led_val = [0, 0]

    def read_arcade(self, now_ms, every_ms=0):
        """{'B1', 'B2'} held. Read 20x a second (each seesaw read takes ~8 ms)."""
        if self.arcade is None or now_ms < self._arc_next:
            return self._arc_state
        self._arc_next = now_ms + max(every_ms, 80 if slow_pads(self.i2c) else 50)
        try:
            bits = self.arcade.digital_read_bulk((1 << ARC_B1) | (1 << ARC_B2))
            s = set()
            if not bits & (1 << ARC_B1):
                s.add("B1")
            if not bits & (1 << ARC_B2):
                s.add("B2")
            self._arc_state = s
        except OSError:
            pass
        return self._arc_state

    def set_led(self, n, level):
        """n = 0 (button 1) or 1 (button 2), level 0..1."""
        led = self.leds[n]
        if led is None:
            return
        v = int(65535 * (0 if level < 0 else (1 if level > 1 else level)))
        if v != self._led_val[n]:
            self._led_val[n] = v
            try:
                led.duty_cycle = v
            except OSError:
                pass

    # ---- tilt (LIS3DH, talked to directly: no library needed) ----
    def _reg_write(self, addr, reg, val):
        while not self.i2c.try_lock():
            pass
        try:
            self.i2c.writeto(addr, bytes((reg, val)))
        finally:
            self.i2c.unlock()

    def _setup_tilt(self):
        if not self.has_tilt:
            return
        try:
            self._reg_write(LIS3DH, 0x20, 0x47)   # CTRL_REG1: 50 Hz, x/y/z on
            self._reg_write(LIS3DH, 0x23, 0x88)   # CTRL_REG4: block update, high-res, +-2 g
        except OSError:
            self.has_tilt = False

    def read_accel(self, now_ms, every_ms=50):
        if not self.has_tilt or now_ms < self._accel_next:
            return self._accel
        self._accel_next = now_ms + every_ms
        buf = bytearray(6)
        while not self.i2c.try_lock():
            pass
        try:
            self.i2c.writeto_then_readfrom(LIS3DH, bytes((0x28 | 0x80,)), buf)
        except OSError:
            return self._accel
        finally:
            self.i2c.unlock()
        raw = []
        for k in (0, 2, 4):
            v = buf[k] | (buf[k + 1] << 8)
            if v >= 32768:
                v -= 65536
            raw.append(v / 16384)       # +-2 g range: 16384 counts per g
        self._accel = (raw[TILT_X] * TILT_SX, raw[TILT_Y] * TILT_SY, raw[2])
        return self._accel

    def read_pads(self, now_ms, every_ms=0, only=None):
        """Our pads need ~40 ms a read, so with two of them we take turns.
        only = 1 or 2: a one-player game, so that pad gets nearly every turn."""
        if slow_pads(self.i2c) and now_ms < self._pads_next:
            return [p.held if p is not None else set() for p in self.pads]
        self._pads_next = now_ms + every_ms
        a, b = self.pads
        self._turn = not self._turn
        if only and now_ms < self._other_next:
            self._turn = only == 2
        elif only:
            self._turn = only != 2
            self._other_next = now_ms + 500
        both = a is not None and b is not None and a.ok and b.ok
        out = []
        for n, pad in enumerate(self.pads):
            if pad is None:
                out.append(set())
            elif both and slow_pads(self.i2c) and n != self._turn:
                out.append(pad.held)
            else:
                out.append(pad.poll(now_ms))
        return out
