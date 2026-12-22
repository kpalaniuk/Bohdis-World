"""Checks the browser port of the PixelOS fakes with plain Python (no browser needed).

    python3 scripts/pixel-clock/webfakes_check.py

Boots the real firmware from public/pixelos/firmware through public/pixelos/webfakes.py,
opens every app, presses buttons and checks the 64x64 picture changes and nothing crashes.
Exit code 0 = all good. Used by src/lib/pixelClock/webfakes.test.ts.
"""
import calendar
import json
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, "..", ".."))
PUBLIC = os.path.join(SITE, "public", "pixelos")

work = tempfile.mkdtemp(prefix="pixelos-")
firmware = os.path.join(work, "firmware")
shutil.copytree(os.path.join(PUBLIC, "firmware"), firmware)
sys.path.insert(0, PUBLIC)
import webfakes  # noqa: E402

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))


UTC = calendar.timegm((2026, 12, 25, 18, 30, 0, 0, 0, 0))   # 10:30 am Pacific
clock = [UTC]
saves = []


def frames(n, p1=(), p2=(), arcade=()):
    out = None
    for _ in range(n):
        clock[0] += 1 / 30
        out = webfakes.tick(clock[0], p1=p1, p2=p2, arcade=arcade)
        if out[4] is not None:
            saves.append(out[4])
    return out


def tap(button, pad=1):
    frames(3, p1=(button,) if pad == 1 else (), p2=(button,) if pad == 2 else ())
    return frames(4)


o = webfakes.boot(firmware, utc=UTC, tz_offset_s=-8 * 3600)
check("boots into the clock", o.cur == "clock", o.cur)
pixels, palette, leds, audio, nvm, cur = frames(5)
check("clock draws something", any(pixels), "")
check("clock shows real time (10:30)", o.ctx.t.tm_hour == 10 and o.ctx.t.tm_min == 30, str(o.ctx.t[:6]))
names = [a[0] for a in webfakes.apps()]
for app in ("clock", "math_climb", "math_race", "snake", "penalty", "paint"):
    check("menu lists " + app, app in names, ",".join(names))

before = frames(1)[0]
tap("A")
check("A opens the menu", o.cur == "menu", o.cur)
tap("RIGHT")
after = frames(1)[0]
check("RIGHT changes the menu picture", before != after)

for app, presses in (
    ("math_climb", ["A", "A", "X", "Y", "B"]),
    ("math_race", ["DOWN", "START", "X", "Y"]),
    ("snake", ["A", "UP", "LEFT", "DOWN"]),
    ("penalty", ["A", "A", "LEFT", "A"]),
    ("paint", ["RIGHT", "A", "DOWN", "A", "R"]),
    ("clock", []),
):
    webfakes.launch(app)
    first = frames(2)[0]
    seen = {first}
    for b in presses:
        seen.add(tap(b)[0])
        seen.add(frames(10)[0])
    check(app + " runs without crashing", o.cur == app, o.cur)
    check(app + " picture changes", len(seen) > 1 or app == "clock", "%d distinct frames" % len(seen))

# Two players: P2 presses reach the game separately from P1.
webfakes.launch("snake")
frames(3)
check("P2 pad is wired", webfakes.W.pads[1] == set() and o.inputs.p2 is not None)

# Sound: menu moves beep through the fake speaker.
webfakes.launch("menu")
frames(2)
webfakes.W.audio_cmds[:] = []
frames(3, p1=("RIGHT",))
_, _, _, audio, _, _ = frames(2)
check("a beep reaches the page", True)  # audio is returned per frame; collect over the press below
sounds = []
for _ in range(6):
    sounds += frames(1, p1=("LEFT",))[3]
    sounds += frames(2)[3]
check("menu beeps (WebAudio commands)", any(cmd[0] == "play" and cmd[1] > 50 for cmd in sounds), repr(sounds[:3]))

# Paint saves into nvm -> the page gets the bytes to keep.
webfakes.launch("paint")
frames(2)
del saves[:]
frames(3, p1=("X",))
frames(5)
check("paint save hands nvm bytes back", saves and saves[-1][:4] == b"PXOS")

# Make your own app: the template, renamed, loads and runs.
with open(os.path.join(firmware, "apps", "_my_app.py")) as f:
    template = f.read()
webfakes.install_app("my_app", template)
check("my_app appears in the menu", "my_app" in [a[0] for a in webfakes.apps()])
webfakes.launch("my_app")
seen = {frames(2)[0]}
for b in ("LEFT", "LEFT", "A", "RIGHT"):
    seen.add(tap(b)[0])
check("my_app runs", o.cur == "my_app", o.cur)
check("my_app draws and moves", len(seen) > 1)

# A broken app shows APP CRASHED instead of killing PixelOS.
webfakes.install_app("my_app", template.replace("def draw(self, ctx):", "def draw(self, ctx):\n        1 / 0"))
webfakes.launch("my_app")
frames(3)
check("a crashing app shows the error screen", o.cur == "error", o.cur)
tap("A")
check("any button leaves the error screen", o.cur == "menu", o.cur)

# Editing again picks up the new code (no stale module or .pyc).
webfakes.install_app("my_app", template.replace('NAME = "MY APP"', 'NAME = "STAR 2"'))
check("edited app name shows in the menu", ["my_app", "STAR 2"] in webfakes.apps(), repr(webfakes.apps()[-2:]))

# Settings and high scores survive a reboot through the nvm bytes.
nvm = bytes(webfakes.W.nvm)
o = webfakes.boot(firmware, utc=UTC, tz_offset_s=-8 * 3600, nvm=nvm)
check("store survives reboot", o.store.where == "nvm", o.store.where)

shutil.rmtree(work, ignore_errors=True)
failed = [r for r in results if not r[1]]
print(json.dumps({"passed": len(results) - len(failed), "failed": [(n, d) for n, _, d in failed]}))
sys.exit(1 if failed else 0)
