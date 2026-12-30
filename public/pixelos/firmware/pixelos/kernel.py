# kernel.py - the heart of PixelOS: runs one app at a time, ~30 times a second.
#
# Every frame:  read buttons -> check the alarm -> START / SELECT (pause panel, see pause.py)
#               -> app.update() -> app.draw() -> sound -> show the frame -> wait.
# Apps are only loaded (imported) when you launch them, and thrown away (plus
# gc.collect()) when you leave, so only one app uses memory at a time.
import gc
import os
import sys
import time

FPS = 30
FIRST = ("clock", "math_climb", "math_race", "snake", "penalty", "paint", "synth", "settings")
BRIGHT_LEVELS = (0.13, 0.19, 0.25, 0.30, 0.35)   # each one is one step of the panel (gfx.STEP); brightness 1..5 (0.35 keeps the 3 A supply happy)
NIGHT_LEVEL = 0.25     # 0.10 has too few brightness steps: the picture shakes
NOT_PLAYING = ("title", "setup", "over", "end", "won")   # self.state: START belongs to the app
CORE_MODULES = ("apps", "pixelos", "pixelos.gfx", "pixelos.font", "pixelos.kernel", "pixelos.menu",
                "pixelos.inputs", "pixelos.sound", "pixelos.store", "pixelos.alarm", "pixelos.timekeep",
                "pixelos.pause", "pixelos.hw", "pixelos.wiipad", "pixelos.startup", "pixelos.remote")


if hasattr(time, "monotonic_ns"):
    def ms():
        return time.monotonic_ns() // 1000000
else:                       # plain MicroPython (used for the memory check on the Mac)
    def ms():
        return time.ticks_ms()


def after_a_freeze():
    """True if the watchdog had to restart the chip. (Not after a normal restart.)"""
    try:
        import microcontroller
        import supervisor
        return microcontroller.cpu.reset_reason == microcontroller.ResetReason.WATCHDOG \
            and supervisor.runtime.run_reason == supervisor.RunReason.STARTUP
    except (ImportError, AttributeError):
        return False


def tidy(name, icon, color):
    name = str(name)[:24] or "?"
    if type(color) is not int or not 0 <= color <= 0xFFFFFF:
        color = 0xFFFFFF
    try:
        ok = len(icon) <= 16 and all(len(r) <= 16 and all(c in "0123456789ABCDEFabcdef. " for c in r) for r in icon)
    except TypeError:
        ok = False
    return name, icon if ok else None, color


class Ctx:
    """Everything an app can use. Passed to start(), update() and draw()."""

    def __init__(self, os_):
        self.os = os_
        self.gfx = os_.gfx
        self.sound = os_.sound
        self.store = os_.store
        self.settings = os_.settings
        self.time = os_.timekeeper
        self.alarm = os_.alarm
        self.hw = os_.hw
        self.inputs = os_.inputs
        self.t = None          # local time (struct_time), updated every frame
        self.now = 0           # milliseconds since power-on
        self.frame = 0

    def led(self, n, level):
        if self.hw is not None:
            self.hw.set_led(n, level)

    def save_settings(self):
        self.store.data["settings"] = dict(self.settings)
        self.store.save()

    def high(self, app, key="score"):
        return self.store.high(app, key)

    def set_high(self, app, value, key="score"):
        return self.store.set_high(app, value, key)

    def connected(self, player):
        """Is controller 1 or 2 plugged in?"""
        if self.hw is None:
            return True
        pad = self.hw.pads[player - 1]
        return pad is not None and pad.ok


class ErrorApp:
    """Shown when an app crashes: the error message, so you can fix it."""
    NAME = "OOPS"

    def __init__(self, name, err):
        from pixelos.gfx import wrap
        self.lines = wrap((name + ": " + repr(err)).upper(), 16)[:8]

    def start(self, ctx):
        ctx.sound.ui("error")

    def update(self, ctx, inp, dt):
        if inp.any_hit():
            return "menu"

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        g.text("APP CRASHED", 32, 1, 0xFF3030, align="center")
        for n, line in enumerate(self.lines):
            g.text(line, 0, 9 + n * 6, 0xFFFFFF)


class OS:
    def __init__(self, hw, gfx, sound, store, timekeeper, alarm, inputs, settings):
        self.hw, self.gfx, self.sound, self.store = hw, gfx, sound, store
        self.timekeeper, self.alarm, self.inputs, self.settings = timekeeper, alarm, inputs, settings
        self.ctx = Ctx(self)
        self.app = None
        self.cur = None
        self.apps = []          # [(name, NAME, ICON, COLOR)] for the menu
        self.frame = 0
        self.switches = []      # history, for tests
        self.safe = after_a_freeze()
        self.watch(90)          # from here on: apps are loaded, and one of them may never end
        self.discover()
        from pixelos.menu import Menu
        from pixelos import pause
        self.pause = pause
        self.panel = None       # the pause panel / help card, while it is open
        self.lost_ms = 0        # time spent paused: games never notice it
        self.set_alarm = False  # SETTINGS asked the clock for the SET ALARM screen
        self.menu = Menu()
        from pixelos.remote import Remote
        self.remote = Remote(self)     # messages from the website

    # ---- finding and loading apps ----
    def discover(self):
        try:
            files = os.listdir("apps")
        except OSError:
            files = []
        # skip _private files and the "._name.py" junk a Mac leaves on the drive
        names = [f[:-3] for f in files if f.endswith(".py") and f[0] not in "_."]
        order = [n for n in FIRST if n in names] + sorted(n for n in names if n not in FIRST)
        if self.safe:           # the clock froze: this once, leave out the apps from the website
            order = [n for n in order if n[:3] != "my_"]
        self.apps = []
        for n in order:
            try:
                mod = self._import(n)
                cls = mod.App
                name, icon, color = getattr(cls, "NAME", n.upper()), getattr(cls, "ICON", None), getattr(cls, "COLOR", 0xFFFFFF)
                if n[:3] == "my_":     # a wrong picture in one app must not break the whole menu
                    name, icon, color = tidy(name, icon, color)
                self.apps.append((n, name, icon, color))
            except Exception as e:
                print("app", n, "won't load:", e)
                self.apps.append((n, n.upper() + " (BROKEN)", None, 0xFF3030))
            self._unload(n)
        gc.collect()

    def _import(self, name):
        full = "apps." + name
        self._before = set(sys.modules.keys())
        __import__(full)
        return sys.modules[full]

    def _unload(self, name):
        """Forget the app's module, and any helper modules only it brought in
        (like pixelos.mathq), so gc.collect() can free all of it."""
        full = "apps." + name
        extra = [m for m in sys.modules if m not in getattr(self, "_before", sys.modules)
                 and m not in CORE_MODULES]
        for m in extra + [full]:
            if m in sys.modules:
                del sys.modules[m]
            k = m.rfind(".")
            pkg = sys.modules.get(m[:k]) if k > 0 else None
            attr = m[k + 1:]
            if pkg is not None and hasattr(pkg, attr):
                try:
                    delattr(pkg, attr)
                except (AttributeError, TypeError):
                    pass
        self._before = set(sys.modules.keys())

    def stop_app(self):
        """The app may want to save something (Pixel Paint saves your picture)."""
        stop = getattr(self.app, "stop", None)
        if stop is not None:
            try:
                stop(self.ctx)
            except Exception as e:
                print("stop:", e)

    # ---- pause panel ----
    def own_buttons(self):
        """The clock, the menu, settings and error screens use START and SELECT themselves."""
        return self.cur in ("clock", "menu", "error") or getattr(self.app, "OWN_BUTTONS", False)

    def open_panel(self, quit=False, help_=False):
        self.panel = self.pause.Panel(self.app, self.own_buttons(), quit, help_)
        self.panel.open(self.ctx)
        self.paused_at = self.ctx.now
        self.inputs.consume_all()
        hook = getattr(self.app, "paused", None)
        if hook:
            hook(self.ctx)
        self.sound.ui("pause")         # after the hook: SYNTH gives the speaker back there

    def open_card(self, card):
        """A message from the website (remote.py). It waits like the pause panel does."""
        if self.panel is None:
            self.paused_at = self.ctx.now
            hook = getattr(self.app, "paused", None)
            if hook:
                try:
                    hook(self.ctx)
                except Exception as e:
                    self._crash(e)
        else:                          # on top of the pause panel (not on top of another card)
            card.under = getattr(self.panel, "under", self.panel)
        self.panel = card
        self.inputs.consume_all()

    def close_panel(self):
        self.panel = None
        self.inputs.consume_all()
        hook = getattr(self.app, "resumed", None)
        if hook:
            hook(self.ctx)

    def step_panel(self, now):
        r = self.panel.update(self.ctx, self.inputs)
        if r is None:
            return
        if getattr(self.panel, "under", None) is not None:
            self.panel = self.panel.under      # a card is gone: the pause panel is back
            self.inputs.consume_all()
            return
        if r == "quit":
            self.switch("menu")
            return
        app = self.app
        self.close_panel()
        if not self.own_buttons():
            self.lost_ms = now - self.paused_at
        if r != "resume":
            r = app.pause_pick(self.ctx, r)
            if r:
                self.switch(r)

    def panel_button(self):
        """START, SELECT and X, the same in every app. True = a panel opened."""
        inp = self.inputs
        if self.own_buttons():
            return False
        if getattr(self.app, "state", None) in NOT_PLAYING:
            if inp.hit("SELECT"):
                self.switch("menu")
                return True
            if inp.hit("X") and getattr(self.app, "HELP", None):
                self.open_panel(help_=True)
                return True
            return False
        if inp.hit("START") or inp.hit("SELECT"):
            self.open_panel(quit=inp.hit("SELECT"))
            return True
        return False

    def switch(self, name):
        old = self.cur
        self.panel = None
        self.stop_app()
        self.app = None
        self.lost_ms = 0
        if old not in (None, "menu"):
            self._unload(old)
        gc.collect()
        self.inputs.consume_all()
        if not self.alarm.ringing:
            self.sound.stop()
        self.gfx.clear()
        self.gfx.reset_colors()
        self.hw_leds_off()
        self.switches.append(name)
        if name == "menu":
            app = self.menu
        else:
            try:
                app = self._import(name).App()
            except Exception as e:
                print("can't start", name, e)
                app = ErrorApp(name, e)
        self.cur = name
        self.app = app
        try:
            app.start(self.ctx)
        except Exception as e:
            self._crash(e)
        # last, because loading an app cuts off any sound. An app that made its own sound keeps it.
        if old is not None and not self.alarm.ringing and self.sound.until == 0:
            self.sound.ui("back" if name in ("menu", "clock") else "start")
        print("app:", name, "free RAM:", gc.mem_free() if hasattr(gc, "mem_free") else "?")

    def _crash(self, e):
        try:
            import traceback
            traceback.print_exception(e)
        except Exception:
            print("crash:", e)
        self.app = ErrorApp(self.cur or "?", e)
        self.cur = "error"
        self.gfx.clear()
        self.app.start(self.ctx)

    def hw_leds_off(self):
        if self.hw is not None:
            self.hw.set_led(0, 0)
            self.hw.set_led(1, 0)

    # ---- the frame loop ----
    def is_night(self, t):
        a, b = self.settings.get("night_start", 20), self.settings.get("night_end", 7)
        return (t.tm_hour >= a or t.tm_hour < b) if a > b else (a <= t.tm_hour < b)

    def brightness(self, t):
        s = self.settings
        level = BRIGHT_LEVELS[max(1, min(5, s.get("brightness", 5))) - 1]
        if s.get("night_mode", True) and self.is_night(t):
            level = min(level, NIGHT_LEVEL)
        return level

    def alarm_busy(self):
        """Ringing, or being set: buttons come first."""
        return self.alarm.ringing or getattr(self.app, "setting", False)

    def step(self, now, dt):
        ctx = self.ctx
        hw = self.hw
        if hw is not None:
            # the clock face doesn't need fast controllers: a calmer bus = a calmer picture
            # (controllers are read last, right before they are used)
            playing = self.panel is None
            arc = hw.read_arcade(now, 0 if getattr(self.app, "ARCADE", True) or not playing else 500)
            acc = hw.read_accel(now, 50 if getattr(self.app, "TILT", False) and playing else 1000)
            p1, p2 = hw.read_pads(now, 50 if self.cur == "clock" and not self.alarm_busy() else 0,
                                  getattr(self.app, "one_pad", None) if playing else None)
            self.inputs.feed(now, p1, p2, arc, acc)
        else:
            self.inputs.feed(now)
        t = self.timekeeper.now(now)
        ctx.t, ctx.frame = t, self.frame
        ctx.now = now - self.lost_ms if self.panel is None or self.own_buttons() else self.paused_at
        self.sound.update(now)

        if self.alarm.check(t, now):
            self.panel = None
            try:
                if self.cur != "clock":
                    self.switch("clock")   # first: loading an app would make the song stutter
            finally:                       # whatever went wrong: the alarm rings
                self.sound.play_song(self.settings.get("alarm_song", "/sounds/alarm.mp3"))
            ctx.now = now
        if self.cur != "menu" and not self.alarm.ringing and not getattr(self.app, "setting", False) and self.inputs.exit_chord():
            self.switch("menu")

        app = self.app
        try:
            if self.panel is not None:
                self.step_panel(now)
                ctx.now = now - self.lost_ms if self.panel is None else ctx.now
            elif not self.panel_button():
                r = app.update(ctx, self.inputs, dt)
                if r == "help" or r == "pause":
                    self.open_panel(help_=r == "help")
                elif r:
                    self.switch(r)
            if self.panel is not None:
                self.panel.draw(ctx)
            elif getattr(self.app, "dirty", True):     # an app can say "nothing moved": dirty = False
                self.app.draw(ctx)
        except Exception as e:
            self._crash(e)
        self.gfx.set_level(self.brightness(t))
        self.gfx.show()
        if self.cur in ("clock", "menu") and not self.alarm_busy() and self.alarm.snooze_until is None:
            self.timekeeper.maybe_sync()   # can take a few seconds: never mid-game
        self.frame += 1

    def computer_waiting(self):
        """The computer sends ~ before it saves new files: stop tidily, between two reads.
        (Saving while a game was running jammed the boards.)
        Messages from the website come in here too: remote.py answers them."""
        if not self.remote.poll(self.inputs.now):
            return False
        self.stop_app()
        self.sound.stop()
        g = self.gfx
        g.clear()
        g.text("NEW STUFF", 32, 22, 0xFFEC27, align="center")
        g.text("LOADING...", 32, 32, 0xFFFFFF, align="center")
        g.show()
        self.watch(330)      # loading got stuck? the chip starts again by itself
        print("READY FOR FILES")
        return True

    def wait_for_files(self):
        """Do nothing while the computer saves files, then it restarts us (Ctrl-C, Ctrl-D).
        If it never does, restart by ourselves after 5 minutes."""
        for _ in range(3000):
            time.sleep(0.1)
        try:
            import microcontroller
            microcontroller.reset()
        except (ImportError, AttributeError):
            pass

    def watch(self, seconds):
        """The watchdog: if the clock ever freezes, the chip restarts itself after this long.
        (The lid is closed: nobody can press the reset button.)"""
        try:
            from microcontroller import watchdog
            from watchdog import WatchDogMode
            watchdog.mode = None
            watchdog.timeout = seconds
            watchdog.mode = WatchDogMode.RESET
            self.feed = watchdog.feed
        except Exception as e:
            print("no watchdog:", e)
            self.feed = lambda: None

    def run(self, first="clock"):
        self.watch(90)
        self.switch(first)
        frame_ms = 1000 // FPS
        last = ms()
        while True:
            now = ms()
            self.feed()
            dt = (now - last) / 1000
            if dt > 0.1:
                dt = 0.1
            last = now
            self.step(now, dt)
            if self.computer_waiting():
                self.wait_for_files()
                return
            spent = ms() - now
            time.sleep(max(0, frame_ms - spent) / 1000)
