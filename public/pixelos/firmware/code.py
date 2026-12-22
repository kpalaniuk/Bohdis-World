# code.py - PixelOS for Bohdi's Pixel Clock (CircuitPython 9 on the Adafruit Matrix Portal S3)
#
# This file is small on purpose. It holds the settings you start with, then hands
# over to PixelOS (the pixelos/ folder), which:
#   1. shows the PARTS CHECK screen for 5 seconds (TOP arrow, OK/-- for each part, a beep)
#   2. gets the time from the internet into the clock chip
#   3. opens the CLOCK app. Press any controller button for the menu of apps.
#
# Apps live in apps/<name>.py. Make your own: copy apps/_my_app.py to apps/my_app.py.
# Back to the menu from any app: hold START+SELECT for 1 second,
#                                or hold arcade button 2 for 2 seconds.
#
# Libraries (install with  circup install -r requirements.txt  while CIRCUITPY is plugged in):
#   adafruit_matrixportal, adafruit_ds3231, adafruit_register, adafruit_tca9548a,
#   adafruit_seesaw, adafruit_ntp
# Hardware prep: the Portal's address-E jumper must be soldered to pin 8 for a 64x64 screen.
# Wi-Fi: put CIRCUITPY_WIFI_SSID and CIRCUITPY_WIFI_PASSWORD in settings.toml.
# Alarm song: copy a short mono MP3 to CIRCUITPY/sounds/alarm.mp3.

# ===================== BOHDI'S SETTINGS - change these! =====================
# (The SETTINGS app changes most of them too, and remembers what you pick.)
SETTINGS = {
    "name": "BOHDI",           # your name under the clock (up to 10 letters)
    "digit_color": 0x0060FF,   # colour of the numbers (try 0xFF0000 red, 0x00FF00 green)
    "name_color": 0xFF8000,    # colour of your name
    "hour12": True,            # True = 7:00, False = 19:00
    "colon_blink": True,       # blink the colon every second
    "brightness": 5,           # 1 (dim) to 5 (bright)
    "night_mode": True,        # dim the screen at night
    "night_start": 20,         # 20 = 8 pm
    "night_end": 7,            # 7 = 7 am
    "alarm_on": False,         # True = alarm is on
    "alarm_hour": 7,           # 7 = 7 am (24-hour time: 19 = 7 pm)
    "alarm_min": 0,
    "snooze_min": 9,
    "alarm_song": "/sounds/alarm.mp3",
    "volume": 3,               # 0 (silent) to 5 (loud)
}
# ============================================================================

# ---- Dad's settings ----
ROTATION = 0                   # 0, 90, 180 or 270: turn the picture so TOP is at the top

from pixelos import startup
startup.start(SETTINGS, ROTATION)
