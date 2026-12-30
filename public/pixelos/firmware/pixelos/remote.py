# remote.py - messages from Bohdi's website, while the clock keeps running.
#
# A small program on a computer at home (the BRIDGE, see docs/CLOUD.md) sends one line of text:
#     !{"id":7,"do":"say","text":"HELLO"}
# and we answer with one line:   !{"id":7,"ok":true}   or   !{"id":7,"err":"ringing"}
# It can ask: status, set (a setting), open (an app), say (a message), pair (show a code).
# It can NOT run code or write files. Nothing here may slow the picture down or hide the alarm:
# we read a little bit per frame, answer one line per frame, and do nothing when nobody writes.
# A lonely ~ still means "stop, new files are coming" (see computer_waiting in kernel.py).
# So a ~ inside a message must be written as \u007e.
import gc
import json
import sys
from pixelos.font import BIG, SMALL
from pixelos.gfx import WHITE

MAX_LINE = 400        # longest message we read
MAX_OUT = 360         # longest answer; a longer one is sent in parts
PER_FRAME = 96        # letters we read in one frame
STALE_MS = 3000       # half a message, and then silence: forget it
SAVE_MS = 1000        # settings are saved a moment later, so a slider doesn't save 20 times
NOT_WHILE_WAKING = ("alarm_on", "alarm_hour", "alarm_min")


# ---- what may be set, and to what (the same limits as the SETTINGS app) ----
def whole(low, high):
    return lambda v: type(v) is int and low <= v <= high


def yes_no(v):
    return v is True or v is False


def good_name(v):
    return isinstance(v, str) and len(v) <= 10 and all(c in " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" for c in v)


def good_color(v):
    """Any colour you can see on the panel."""
    return type(v) is int and 0 < v <= 0xFFFFFF and max(v >> 16, (v >> 8) & 255, v & 255) >= 0x60


RULES = {"brightness": whole(1, 5), "night_mode": yes_no, "alarm_on": yes_no, "alarm_hour": whole(0, 23),
         "alarm_min": whole(0, 59), "volume": whole(0, 5), "hour12": yes_no, "name": good_name,
         "digit_color": good_color, "name_color": good_color}


def plain(s, most):
    """Only simple letters: safe to print, and the font can draw nearly all of them."""
    return "".join([c if " " <= c < "~" else "?" for c in str(s)[:most]])


def wrap_px(text, font, width):
    """Split text into lines of at most `width` pixels."""
    out, line = [], ""
    for word in text.split(" "):
        while word:
            more = line + " " + word if line else word
            if font.width(more) <= width:
                line, word = more, ""
            elif line:
                out.append(line)
                line = ""
            else:                          # one very long word: cut it
                n = len(word)
                while n > 1 and font.width(word[:n]) > width:
                    n -= 1
                out.append(word[:n])
                word = word[n:]
    if line:
        out.append(line)
    return out


class Card:
    """A message on the screen. It works like the pause panel: the game waits under it, any
    button closes it, and the alarm throws it away."""
    IGNORE_MS = 600       # somebody was mashing buttons: let them see it first

    def __init__(self, now, secs, code=None, text=""):
        self.code = code
        self.from_, self.until = now + self.IGNORE_MS, now + secs * 1000
        self.under = None          # the pause panel that was open before
        self.drawn = False
        self.lines, self.font, self.gap = (), BIG, 9
        if code is None:
            self.lines = wrap_px(text, BIG, 62)
            if len(self.lines) > 5:
                self.lines, self.font, self.gap = wrap_px(text, SMALL, 62)[:7], SMALL, 7

    def update(self, ctx, inp):
        if inp.now >= self.until or (inp.any_hit() and inp.now >= self.from_):
            return "resume"

    def draw(self, ctx):
        if self.drawn:             # nothing moves: a quiet board keeps the picture steady
            return
        self.drawn = True
        g = ctx.gfx
        g.clear()
        if self.code is not None:
            g.text("PAIR", 32, 1, 0xFFEC27, align="center")
            for n in (0, 1):
                part = self.code[3 * n:3 * n + 3]
                g.text(part, 32 - g.text_width(part, BIG, 3) // 2, 9 + 25 * n, WHITE, font=BIG, scale=3)
        else:
            y = max(1, 28 - self.gap * len(self.lines) // 2)
            for n, line in enumerate(self.lines):
                g.text(line, 32, y + n * self.gap, WHITE, font=self.font, align="center")
        g.text("ANY BUTTON=OK", 32, 59, 0x909090, align="center")


class Remote:
    def __init__(self, os_):
        self.os = os_
        self.buf = ""
        self.at = 0             # when the last letter came
        self.skip = False       # in the middle of a line that is too long
        self.todo = []          # whole lines, waiting for their turn
        self.out = None         # the rest of a long answer
        self.save_at = 0
        self.runtime = self.stdin = None
        try:
            import supervisor
            supervisor.runtime.serial_bytes_available
            self.runtime = supervisor.runtime
            self.stdin = getattr(sys.stdin, "buffer", sys.stdin)
        except (ImportError, AttributeError):
            pass                # the simulator
        try:
            with open("pixelos/version.txt") as f:
                self.version = plain(f.read().strip(), 20)
        except OSError:
            self.version = "?"

    # ---- once per frame ----
    def poll(self, now):
        """True = the computer sent a ~ : it wants to save files."""
        if self.save_at and now >= self.save_at:
            self.flush()
        if self.runtime is None:
            return False
        n = self.runtime.serial_bytes_available
        if n:
            if self.read(n, now):
                self.flush()
                return True
        elif self.buf and now - self.at > STALE_MS:
            self.buf, self.skip = "", False
        if self.out is not None:
            self.send()
        elif self.todo:
            self.handle(self.todo.pop(0), now)
        return False

    def flush(self):
        """Save settings that were just changed."""
        if self.save_at:
            self.save_at = 0
            self.os.ctx.save_settings()

    def read(self, n, now):
        got, left = "", PER_FRAME
        while n and left > 0:           # only what is there already: this never waits
            n = min(int(n), left)
            left -= n
            d = self.stdin.read(n)
            try:
                got += d if isinstance(d, str) else d.decode()
            except (UnicodeError, ValueError):         # not a letter (or half of one)
                got += "".join([chr(c) if c < 128 else "?" for c in d])
            n = self.runtime.serial_bytes_available
        if "~" in got:
            self.buf, self.todo, self.out, self.skip = "", [], None, False
            return True
        self.at = now
        self.buf += got.replace("\r", "\n")
        while "\n" in self.buf:
            line, self.buf = self.buf.split("\n", 1)
            k = line.find("!{")
            if self.skip:
                self.skip = False
            elif k >= 0 and len(line) - k > MAX_LINE:
                self.answer(None, "too long")
            elif k >= 0 and len(self.todo) < 4:
                self.todo.append(line[k + 1:])
        k = self.buf.find("!")
        self.buf = self.buf[k:] if k >= 0 else ""      # typing that isn't a message
        if len(self.buf) > MAX_LINE:
            self.buf, self.skip = "", True
            self.answer(None, "too long")
        return False

    def answer(self, id_, err=None):
        if err is None:
            print('!{"id":' + json.dumps(id_) + ',"ok":true}')
        else:
            print('!{"id":' + json.dumps(id_) + ',"err":' + json.dumps(err) + "}")

    def handle(self, line, now):
        id_ = None
        try:
            try:
                m = json.loads(line)
            except ValueError:
                m = None
            if not isinstance(m, dict):
                self.answer(None, "bad line")
                return
            if type(m.get("id")) is int:
                id_ = m["id"]
            do = m.get("do")
            if do == "status":
                self.out = self.lines(id_)
                self.send()
                return
            fn = {"set": self.do_set, "open": self.do_open, "say": self.do_say, "pair": self.do_pair}.get(do)
            self.answer(id_, fn(m, now) if fn else "unknown")
        except Exception as e:             # a message can never stop the clock
            print("remote:", repr(e))
            self.answer(id_, "oops")

    # ---- status: one line per frame ----
    def send(self):
        try:
            print("!" + next(self.out))
        except StopIteration:
            self.out = None
        except Exception as e:
            self.out = None
            print("remote:", repr(e))

    def state(self):
        o = self.os
        if o.alarm.ringing:
            return "ringing"
        if getattr(o.app, "setting", False):
            return "setting"
        if o.panel is not None:
            return "paused"
        s = getattr(o.app, "state", "")
        return plain(s, 16) if isinstance(s, str) else ""

    def pieces(self):
        """The status in small bits, so it can be cut anywhere."""
        o = self.os
        t = o.ctx.t
        yield "v", self.version
        yield "app", o.cur or ""
        yield "state", self.state()
        yield "busy", bool(self.busy())
        yield "ringing", bool(o.alarm.ringing)
        yield "snoozing", o.alarm.snooze_until is not None
        yield "pads", [1 if o.ctx.connected(n) else 0 for n in (1, 2)]
        yield "up", o.inputs.now // 1000
        yield "mem", gc.mem_free() if hasattr(gc, "mem_free") else 0
        yield "time", [t.tm_hour, t.tm_min] if t is not None else [0, 0]
        yield "safe", bool(o.safe)
        for a in list(o.apps):
            yield "apps", [[a[0], plain(a[1], 24)]]
        for k in RULES:
            v = o.settings.get(k)
            if v is not None:
                yield "set", {k: plain(v, 10) if isinstance(v, str) else v}
        hi = o.store.data.get("hi")
        for k in list(hi) if isinstance(hi, dict) else ():
            v = hi.get(k)
            app, _, key = k.partition(".")
            if type(v) in (int, float) and len(k) < 60:
                yield "high", {plain(app, 24): {plain(key, 30): v}}

    def lines(self, id_):
        """JSON lines. Long? Then {"part":1,"more":true,..}, {"part":2,..}: lists and tables go on."""
        d, size, part = {"id": id_}, 40, 1
        for k, v in self.pieces():
            n = len(json.dumps(v)) + len(k) + 6
            if size + n > MAX_OUT:
                d["part"], d["more"] = part, True
                yield json.dumps(d)
                d, size, part = {"id": id_}, 40, part + 1
            size += n
            if k == "apps":
                d.setdefault(k, []).extend(v)
            elif k == "set":
                d.setdefault(k, {}).update(v)
            elif k == "high":
                for app in v:
                    d.setdefault(k, {}).setdefault(app, {}).update(v[app])
            else:
                d[k] = v
        if part > 1:
            d["part"] = part
        yield json.dumps(d)

    # ---- the wishes: each returns None (done) or a short reason why not ----
    def waking(self):
        return self.os.alarm.ringing or self.os.alarm.snooze_until is not None

    def setting(self):
        return getattr(self.os.app, "setting", False)

    def do_set(self, m, now):
        o, new = self.os, m.get("set")
        if not isinstance(new, dict) or not new:
            return "nothing to set"
        for k in new:                       # all of it is fine, or nothing changes
            if k not in RULES or not RULES[k](new[k]):
                return "bad " + plain(k, 16)
            if k in NOT_WHILE_WAKING and self.waking():
                return "ringing" if o.alarm.ringing else "snoozing"
            if k[:5] == "alarm" and self.setting():
                return "setting"
        for k in new:
            v = new[k]
            o.settings[k] = v.strip() if k == "name" else v
        if new.get("alarm_on") is False:
            o.alarm.off()
        if "volume" in new:
            o.sound.volume = new["volume"]
        self.save_at = now + SAVE_MS

    def busy(self):
        """Somebody is in the middle of a game (or a drawing)."""
        o = self.os
        if o.own_buttons():
            return getattr(o.app, "editing", False)
        from pixelos.kernel import NOT_PLAYING
        return getattr(o.app, "state", None) not in NOT_PLAYING

    def do_open(self, m, now):
        o, name = self.os, m.get("app")
        if self.waking():
            return "ringing" if o.alarm.ringing else "snoozing"
        if self.setting():
            return "setting"
        if name != "menu" and name not in [a[0] for a in o.apps if "(BROKEN)" not in a[1]]:
            return "no app"
        if name == o.cur and o.panel is None:
            return None
        if self.busy() and m.get("force") is not True:
            return "busy"
        o.switch(name)

    def card(self, card):
        o = self.os
        if o.alarm.ringing:
            return "ringing"
        if self.setting():
            return "setting"
        o.open_card(card)

    def do_say(self, m, now):
        text, secs = m.get("text"), m.get("secs", 10)
        if not isinstance(text, str) or not text.strip() or len(text) > 60:
            return "bad text"
        if type(secs) not in (int, float):
            return "bad secs"
        no = self.card(Card(now, max(2, min(60, secs)), text=plain(text, 60).upper()))
        if no is None and not self.os.is_night(self.os.ctx.t):
            self.os.sound.ui("save")
        return no

    def do_pair(self, m, now):
        code = m.get("code")
        if not isinstance(code, str) or len(code) != 6 or not all(c in "0123456789" for c in code):
            return "bad code"
        return self.card(Card(now, 120, code=code))
