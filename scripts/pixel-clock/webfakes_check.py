"""Checks the browser port of the PixelOS fakes with plain Python (no browser needed).

    python3 scripts/pixel-clock/webfakes_check.py

Boots the real firmware from public/pixelos/firmware through public/pixelos/webfakes.py,
opens every app, presses buttons and checks the 64x64 picture changes and nothing crashes.
Exit code 0 = all good. Used by src/lib/pixelClock/webfakes.test.ts.
"""
import array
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
sys.dont_write_bytecode = True       # no __pycache__ in public/
import webfakes  # noqa: E402

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))


UTC = calendar.timegm((2026, 12, 25, 18, 30, 0, 0, 0, 0))   # 10:30 am Pacific
clock = [UTC]
saves = []
pictures = []
heard = []


def frames(n, p1=(), p2=(), arcade=(), pad2=True):
    out = None
    for _ in range(n):
        clock[0] += 1 / 30
        out = webfakes.tick(clock[0], p1=p1, p2=p2, arcade=arcade, pad2=pad2)
        heard.extend(out[3])
        if out[6] is not None:
            pictures.append(dict(out[6]))
        if out[4] is not None:
            saves.append(out[4])
    return out


def tap(button, pad=1):
    frames(3, p1=(button,) if pad == 1 else (), p2=(button,) if pad == 2 else ())
    return frames(4)


o = webfakes.boot(firmware, utc=UTC, tz_offset_s=-8 * 3600)
check("boots into the clock", o.cur == "clock", o.cur)
pixels, palette, leds, audio, nvm, cur, _ = frames(5)
check("clock draws something", any(pixels), "")
check("clock shows real time (10:30)", o.ctx.t.tm_hour == 10 and o.ctx.t.tm_min == 30, str(o.ctx.t[:6]))
names = [a[0] for a in webfakes.apps()]
for app in ("clock", "math_climb", "math_race", "snake", "penalty", "paint", "synth", "settings"):
    check("menu lists " + app, app in names, ",".join(names))

before = frames(1)[0]
tap("B")
check("B opens the menu", o.cur == "menu", o.cur)
tap("Y")
check("Y goes back to the clock", o.cur == "clock", o.cur)
frames(3, arcade=("B2",))
frames(20)
check("big button 2 opens the menu", o.cur == "menu", o.cur)
tap("RIGHT")
after = frames(1)[0]
check("RIGHT changes the menu picture", before != after)

for app, presses in (
    ("math_climb", ["B", "X", "Y", "B"]),
    ("math_race", ["DOWN", "START", "X", "Y"]),
    ("snake", ["B", "UP", "LEFT", "DOWN"]),
    ("penalty", ["B", "B", "LEFT", "B"]),
    ("paint", ["RIGHT", "A", "DOWN", "A", "R", "B", "Y", "X"]),
    ("synth", ["Y", "B", "A", "X", "RIGHT"]),
    ("settings", ["DOWN", "A", "UP"]),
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
check("P2 pad is wired", o.ctx.connected(2))
frames(60, pad2=False)
check("1 PLAYER unplugs pad 2", not o.ctx.connected(2) and o.ctx.connected(1))
frames(90)
check("2 PLAYERS plugs it in again", o.ctx.connected(2))

# START pauses, SELECT twice leaves.
tap("B")
frames(30)
tap("START")
check("START pauses", o.cur == "snake" and o.panel is not None, o.cur)
tap("START")
check("START again plays on", o.panel is None)
tap("SELECT")
tap("SELECT")
check("SELECT twice = menu", o.cur == "menu", o.cur)

# Sound: menu moves beep through the fake speaker.
webfakes.launch("menu")
frames(2)
webfakes.W.audio_cmds[:] = []
frames(3, p1=("RIGHT",))
del heard[:]
for _ in range(6):
    frames(1, p1=("LEFT",))
    frames(2)


def voices(cmds):
    """[(Hz, gain)] of every voice in the "synth" commands."""
    out = []
    for cmd in cmds:
        if cmd[0] == "synth":
            nums, i = array.array("f", cmd[2]), 0
            while i < len(nums):
                n = int(nums[i])
                out += [(nums[i + 1 + 11 * v + 5], nums[i + 1 + 11 * v + 6]) for v in range(n)]
                i += 1 + 11 * n
    return out


check("menu sounds (synth steps for the page)", any(hz > 50 and gain > 0.05 for hz, gain in voices(heard)), repr(heard[:2])[:200])

# SYNTH plays notes: hold Y = middle C.
webfakes.launch("synth")
frames(5)
del heard[:]
frames(10, p1=("Y",))
check("synth: Y plays C4", any(abs(hz - 261.6) < 8 and gain > 0.05 for hz, gain in voices(heard)), repr(voices(heard)[:3]))
held_steps = sum(1 for hz, gain in voices(heard) if abs(hz - 261.6) < 8 and gain > 0.01)      # (172 steps make a second)
check("synth: about 0.33 s of sound for 10 frames", 50 < held_steps < 75, str(held_steps))

# Paint: the picture file goes to the page, and comes back after a reload.
webfakes.launch("paint")
frames(2)
del pictures[:]
for b in ("A", "RIGHT", "A"):
    tap(b)
tap("SELECT")
tap("SELECT")
frames(30)
check("paint hands its picture to the page", pictures and "/paint/1.bin" in pictures[-1] and pictures[-1]["/paint/1.bin"][:4] == b"PXP1",
      repr([list(p) for p in pictures]))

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
frames(30)
tap("A")
check("any button leaves the error screen", o.cur == "menu", o.cur)

# Editing again picks up the new code (no stale module or .pyc).
webfakes.install_app("my_app", template.replace('NAME = "MY APP"', 'NAME = "STAR 2"'))
check("edited app name shows in the menu", ["my_app", "STAR 2"] in webfakes.apps(), repr(webfakes.apps()[-2:]))

# Settings and high scores survive a reboot through the nvm bytes.
nvm = bytes(webfakes.W.nvm)
o = webfakes.boot(firmware, utc=UTC, tz_offset_s=-8 * 3600, nvm=nvm,
                  files=pictures[-1] if pictures else None)
check("store survives reboot", o.store.where == "nvm", o.store.where)

from pixelos import paintbg  # noqa: E402
px = paintbg.load(o.store, 1)
check("the picture survives a reload", px is not None and any(px))

shutil.rmtree(work, ignore_errors=True)
failed = [r for r in results if not r[1]]
print(json.dumps({"passed": len(results) - len(failed), "failed": [(n, d) for n, _, d in failed]}))
sys.exit(1 if failed else 0)
