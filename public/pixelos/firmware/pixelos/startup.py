# startup.py - start everything, show the PARTS CHECK, then run the OS.
import time
import gc

OS_INSTANCE = None     # the simulator and tests peek at this
CHECK_LINES = []


def parts_check(gfx, hw, sound, seconds=5):
    """The PARTS CHECK screen from the build book (steps 6 and 13): TOP arrow, then
    OK / -- for every part, and a beep. Any button skips it after 1 second."""
    from pixelos.font import BIG
    GOOD, BAD, WHITE = 0x00FF00, 0xFF0000, 0xFFFFFF

    def ok(flag):
        return "OK" if flag else "--"

    lines = [
        ("^  TOP  ^", WHITE),
        ("CLOCK  " + ok(hw.has_clock), GOOD if hw.has_clock else BAD),
        ("BUTTON " + ok(hw.has_buttons), GOOD if hw.has_buttons else BAD),
        ("SPLIT  " + ok(hw.has_split), GOOD if hw.has_split else BAD),
        ("P1 " + ok(hw.p1) + " P2" + ok(hw.p2), GOOD if (hw.p1 and hw.p2) else BAD),
        ("TILT   " + ok(hw.has_tilt), GOOD if hw.has_tilt else BAD),
    ]
    global CHECK_LINES
    CHECK_LINES = lines
    gfx.clear()
    for n, (text, color) in enumerate(lines):
        gfx.text(text, 1, 1 + n * 10, color, font=BIG)
    gfx.set_level(0.35)
    gfx.show()
    sound.update(time.monotonic_ns() // 1000000)   # tell it the time first, or the beep ends at once
    sound.ui("start")
    start = time.monotonic()
    while time.monotonic() - start < seconds:
        sound.update(time.monotonic_ns() // 1000000)
        if time.monotonic() - start > 1:
            pads = hw.read_pads(time.monotonic_ns() // 1000000)
            if pads[0] or pads[1] or hw.read_arcade(0):
                break
        gfx.show()
        time.sleep(0.1)
    sound.stop()
    return lines


def start(defaults, rotation=0, check_seconds=5):
    global OS_INSTANCE
    from pixelos.hw import Hardware
    from pixelos.gfx import Gfx
    from pixelos.sound import Sound
    from pixelos.store import Store
    from pixelos.timekeep import Timekeeper
    from pixelos.alarm import Alarm
    from pixelos.inputs import Inputs
    from pixelos.kernel import OS

    try:
        import supervisor
        supervisor.runtime.autoreload = False    # saving a file must not stop a game halfway
    except (ImportError, AttributeError):
        pass
    hw = Hardware(rotation)
    gfx = Gfx(hw.display)
    try:
        import microcontroller
        nvm = microcontroller.nvm
    except (ImportError, AttributeError):
        nvm = None
    store = Store("/pixelos.json", nvm)
    settings = dict(defaults)
    settings.update(store.section("settings"))
    sound = Sound(hw.audio, settings.get("volume", 3))
    parts_check(gfx, hw, sound, check_seconds)

    timekeeper = Timekeeper(hw.rtc_chip)
    gfx.clear()
    gfx.text("SETTING", 32, 22, 0x0060FF, align="center")
    gfx.text("THE TIME...", 32, 30, 0x0060FF, align="center")
    gfx.show()
    timekeeper.sync()
    timekeeper.last_sync = time.monotonic()

    alarm = Alarm(settings)
    gc.collect()
    OS_INSTANCE = OS(hw, gfx, sound, store, timekeeper, alarm, Inputs(), settings)
    OS_INSTANCE.run("clock")
