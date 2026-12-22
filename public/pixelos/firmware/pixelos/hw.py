# hw.py - wake up every part, and keep going if one is missing.
#
#   I2C addresses: 0x19 tilt sensor (LIS3DH, on the Portal)   0x3A arcade buttons (seesaw)
#                  0x68 clock chip (DS3231)                    0x70 splitter (PCA9546 mux)
#                  0x52 controller adapters, mux channels 0 (P1) and 1 (P2)
import time
import board

ARC_B1, ARC_B2 = 18, 19      # LED Arcade 1x4 switch pins (SWITCH1, SWITCH2)
ARC_LED1, ARC_LED2 = 12, 13  # and their lights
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


class Hardware:
    def __init__(self, rotation=0):
        from adafruit_matrixportal.matrix import Matrix
        self.matrix = Matrix(width=64, height=64, bit_depth=5)  # 5 keeps dim night colours
        self.display = self.matrix.display
        self.display.rotation = rotation
        try:
            self.display.auto_refresh = False   # we refresh once per frame: no tearing
        except AttributeError:
            pass
        self.i2c = board.I2C()
        self.found = scan(self.i2c)
        print("I2C found:", [hex(a) for a in self.found])
        self.has_clock = 0x68 in self.found
        self.has_buttons = 0x3A in self.found
        self.has_split = 0x70 in self.found
        self.has_tilt = LIS3DH in self.found
        self.pads = [None, None]
        self.p1 = self.p2 = False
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
        import adafruit_tca9548a
        from pixelos.wiipad import ClassicController
        self.mux = adafruit_tca9548a.PCA9546A(self.i2c)
        for n in (0, 1):
            ch = self.mux[n]
            here = 0x52 in scan(ch)
            if n == 0:
                self.p1 = here
            else:
                self.p2 = here
            pad = ClassicController(ch)
            if here:
                pad.begin()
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

    def read_arcade(self, now_ms):
        """{'B1', 'B2'} held. Read 20x a second (each seesaw read takes ~8 ms)."""
        if self.arcade is None or now_ms < self._arc_next:
            return self._arc_state
        self._arc_next = now_ms + 50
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

    def read_accel(self, now_ms):
        if not self.has_tilt or now_ms < self._accel_next:
            return self._accel
        self._accel_next = now_ms + 50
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

    def read_pads(self, now_ms):
        out = []
        for pad in self.pads:
            out.append(pad.poll(now_ms) if pad is not None else set())
        return out
