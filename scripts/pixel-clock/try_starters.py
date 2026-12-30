"""Runs every starter app (public/pixelos/starters) in the real PixelOS with plain Python, like webfakes_check.py.

    python3 scripts/pixel-clock/try_starters.py

Each one starts, gets 60 seconds of random buttons, pause, help and quit. No crash allowed.
"""
import json
import os
import random
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.abspath(os.path.join(HERE, "..", "..", "public", "pixelos"))
work = tempfile.mkdtemp(prefix="starters-")
firmware = os.path.join(work, "firmware")
shutil.copytree(os.path.join(PUBLIC, "firmware"), firmware)
sys.path.insert(0, PUBLIC)
sys.dont_write_bytecode = True
import webfakes  # noqa: E402

now = [1766687400.0]
o = webfakes.boot(firmware, utc=now[0], tz_offset_s=0)


def frames(n, p1=()):
    for _ in range(n):
        now[0] += 1 / 30
        out = webfakes.tick(now[0], p1=p1, pad2=False)
    return out


def tap(button):
    frames(2, (button,))
    return frames(2)


failed = []
names = sorted(f[:-3] for f in os.listdir(os.path.join(PUBLIC, "starters")) if f.endswith(".py"))
for name in names:
    random.seed(4)
    app = "my_" + name
    with open(os.path.join(PUBLIC, "starters", name + ".py")) as f:
        webfakes.install_app(app, f.read().replace('"my_app"', '"%s"' % app))
    webfakes.launch(app)
    seen = {bytes(frames(2)[0])}
    for _ in range(450):
        seen.add(bytes(tap(random.choice(("UP", "DOWN", "LEFT", "RIGHT", "A", "B")))[0]))
        if o.cur != app:
            break
    if o.cur != app or len(seen) < 5:
        failed.append([name, o.cur, len(seen), getattr(o.app, "lines", None)])
        continue
    o.app.start(o.ctx)
    frames(2)
    tap("START")
    if o.panel is None:
        failed.append([name, "START does not pause"])
    tap("START")
    tap("SELECT")
    tap("SELECT")
    if o.cur != "menu":
        failed.append([name, "SELECT twice does not quit", o.cur])
shutil.rmtree(work, ignore_errors=True)
print(json.dumps({"tried": names, "failed": failed}))
sys.exit(1 if failed else 0)
