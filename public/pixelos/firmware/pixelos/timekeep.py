# timekeep.py - the time: DS3231 clock chip, synced from the internet (NTP), US Pacific.
import os
import time

_mono = getattr(time, "monotonic", None) or time.time


def pacific_offset(utc):
    """-7 from the 2nd Sunday in March 2am to the 1st Sunday in November 2am, else -8."""
    y = utc.tm_year

    def nth_sunday(month, n):
        first = time.struct_time((y, month, 1, 0, 0, 0, 0, -1, -1))
        wd = time.localtime(time.mktime(first)).tm_wday  # Monday = 0
        return 1 + (6 - wd) % 7 + 7 * (n - 1)

    start = time.mktime(time.struct_time((y, 3, nth_sunday(3, 2), 10, 0, 0, 0, -1, -1)))  # 2am PST = 10:00 UTC
    end = time.mktime(time.struct_time((y, 11, nth_sunday(11, 1), 9, 0, 0, 0, -1, -1)))   # 2am PDT = 09:00 UTC
    t = time.mktime(utc)
    return -7 if start <= t < end else -8


class Timekeeper:
    SYNC_EVERY = 6 * 60 * 60   # seconds between internet syncs once one worked
    RETRY = 60                 # seconds between tries until the first one works

    def __init__(self, rtc_chip=None):
        self.rtc_chip = rtc_chip
        self.synced = False
        self.last_sync = _mono()
        self._t = None
        self._t_ms = -1

    def now(self, now_ms=None):
        """Local time as a struct_time. Reads the clock chip at most 4 times a second."""
        if now_ms is None or self._t is None or now_ms - self._t_ms >= 250 or now_ms < self._t_ms:
            self._t = self.rtc_chip.datetime if self.rtc_chip else time.localtime()
            self._t_ms = now_ms if now_ms is not None else -1
        return self._t

    def sync(self):
        try:
            import wifi
            import socketpool
            import adafruit_ntp
            if not wifi.radio.connected:
                ssid = os.getenv("CIRCUITPY_WIFI_SSID")
                if not ssid:
                    print("no Wi-Fi settings")
                    return False
                wifi.radio.connect(ssid, os.getenv("CIRCUITPY_WIFI_PASSWORD"))
            pool = socketpool.SocketPool(wifi.radio)
            utc = adafruit_ntp.NTP(pool, tz_offset=0).datetime
            local = time.localtime(time.mktime(utc) + pacific_offset(utc) * 3600)
            if self.rtc_chip:
                self.rtc_chip.datetime = local
            import rtc
            rtc.RTC().datetime = local
            print("time synced:", local)
            self.synced = True
            self._t = None
            return True
        except Exception as e:
            print("sync failed:", e)
            return False

    def maybe_sync(self):
        """Call often; syncs every 6 hours, or every minute until the first success."""
        if _mono() - self.last_sync > (self.SYNC_EVERY if self.synced else self.RETRY):
            self.sync()
            self.last_sync = _mono()
