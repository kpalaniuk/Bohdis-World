# settings.py - SETTINGS: brightness, night mode, alarm, volume, 12/24 hour, colour, your name.
#   UP/DOWN = pick a line    LEFT/RIGHT or A = change it    B = open (WAKE UP, NAME)
#   Y / START / SELECT = save and go back.  Big buttons: 1 = change, 2 = next line.
from pixelos import ui
from pixelos.gfx import WHITE
from pixelos.kernel import BRIGHT_LEVELS

COLORS = ((0x0060FF, "BLUE"), (0x00E436, "GREEN"), (0xFF2020, "RED"), (0xFFA300, "ORANGE"),
          (0xFF77A8, "PINK"), (0xFFFFFF, "WHITE"), (0x29ADFF, "SKY"), (0xFFEC27, "YELLOW"))
LETTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!-"
ROWS = ("BRIGHT", "NIGHT", "ALARM", "WAKE UP", "VOLUME", "CLOCK", "COLOR", "NAME")


class App:
    OWN_BUTTONS = True
    HELP = (("UP DOWN", "PICK"), ("LEFT RIGHT", "SET"), ("A", "CHANGE"), ("B", "OPEN"),
            ("L R", "TOP/BOTTOM"), ("Y", "SAVE + BACK"), ("START", "SAVE"),
            ("TOP 1", "CHANGE"), ("TOP 2", "NEXT"), ("HOLD TOP 2", "BACK"))
    NAME = "SETTINGS"
    COLOR = 0xC2C3C7
    ICON = [
        "................",
        "......6666......",
        "...66.6666.66...",
        "...6666666666...",
        "....66666666....",
        "..66666..66666..",
        "..6666....6666..",
        "..666......666..",
        "..666......666..",
        "..6666....6666..",
        "..66666..66666..",
        "....66666666....",
        "...6666666666...",
        "...66.6666.66...",
        "......6666......",
        "................",
    ]

    def start(self, ctx):
        self.row = 0
        self.top = 0
        self.editing = False
        self.cur = 0
        self.changed = False
        self.idle = 0

    def stop(self, ctx):
        if self.editing:                   # left in the middle of typing: keep it
            ctx.settings["name"] = "".join(self.name).strip()
            self.editing, self.changed = False, True
        if self.changed:
            ctx.save_settings()
            self.changed = False

    def value(self, s, key):
        if key == "BRIGHT":
            return str(s.get("brightness", 5))
        if key == "NIGHT":
            return "ON" if s.get("night_mode", True) else "OFF"
        if key == "ALARM":
            return "ON" if s.get("alarm_on") else "OFF"
        if key == "WAKE UP":
            h = s.get("alarm_hour", 7)
            return "{}:{:02d} {}".format(h % 12 or 12, s.get("alarm_min", 0), "AM" if h < 12 else "PM")
        if key == "VOLUME":
            return str(s.get("volume", 3))
        if key == "CLOCK":
            return "12H" if s.get("hour12", True) else "24H"
        if key == "COLOR":
            c = s.get("digit_color", 0x0060FF)
            for col, name in COLORS:
                if col == c:
                    return name
            return "#{:06X}".format(c)
        if key == "NAME":
            return s.get("name", "")
        return ""

    def change(self, ctx, key, d):
        s = ctx.settings
        if key == "BRIGHT":
            s["brightness"] = max(1, min(5, s.get("brightness", 5) + d)) if d else s.get("brightness", 5) % 5 + 1
        elif key == "NIGHT":
            s["night_mode"] = not s.get("night_mode", True)
        elif key == "ALARM":
            s["alarm_on"] = not s.get("alarm_on")
            if not s["alarm_on"]:
                ctx.alarm.off()        # forget a snooze too
        elif key == "VOLUME":
            s["volume"] = max(0, min(5, s.get("volume", 3) + d)) if d else (s.get("volume", 3) + 1) % 6
            ctx.sound.volume = s["volume"]
            ctx.sound.ui("select")
            self.changed, self.idle = True, 0
            return
        elif key == "CLOCK":
            s["hour12"] = not s.get("hour12", True)
        elif key == "COLOR":
            cols = [c for c, _ in COLORS]
            c = s.get("digit_color", 0x0060FF)
            i = cols.index(c) if c in cols else 0
            s["digit_color"] = cols[(i + (d or 1)) % len(cols)]
        self.changed, self.idle = True, 0
        ctx.sound.ui("change", 2 * d)

    def update(self, ctx, inp, dt):
        s, arc = ctx.settings, inp.arcade
        self.idle += dt
        if self.changed and self.idle > 2 and not self.editing:
            self.stop(ctx)                 # saved, even if the plug gets pulled
        if self.editing:
            return self.edit_name(ctx, inp)
        if inp.rep("DOWN") or arc.hit("B2"):
            self.row = (self.row + 1) % len(ROWS)
        if inp.rep("UP"):
            self.row = (self.row - 1) % len(ROWS)
        if inp.hit("L"):
            self.row = 0
        if inp.hit("R"):
            self.row = len(ROWS) - 1
        key = ROWS[self.row]
        if inp.rep("RIGHT"):
            go = 1
        elif inp.rep("LEFT"):
            go = -1
        elif inp.hit("A") or inp.hit("B") or arc.hit("B1"):
            go = 0                         # 0 = the next one, round and round
        else:
            go = None
        if inp.hit("Y") or inp.hit("START") or inp.hit("SELECT"):
            return "menu"
        if inp.hit("X"):
            return "help"
        if go is not None and key == "WAKE UP":
            ctx.os.set_alarm = True        # the same SET ALARM screen as on the clock
            return "clock"
        if go is not None and key == "NAME":
            self.editing = True
            self.name = list((s.get("name", "") + "          ")[:10])
            self.cur = 0
        elif go is not None:
            self.change(ctx, key, go)
        # keep the chosen line on screen (6 lines fit)
        if self.row < self.top:
            self.top = self.row
        if self.row >= self.top + 6:
            self.top = self.row - 5
        return None

    def edit_name(self, ctx, inp):
        ch = self.name[self.cur]
        i = LETTERS.index(ch) if ch in LETTERS else 0
        if inp.rep("UP"):
            self.name[self.cur] = LETTERS[(i + 1) % len(LETTERS)]
        if inp.rep("DOWN"):
            self.name[self.cur] = LETTERS[(i - 1) % len(LETTERS)]
        if inp.rep("RIGHT"):
            self.cur = min(9, self.cur + 1)
        if inp.rep("LEFT"):
            self.cur = max(0, self.cur - 1)
        if inp.rep("L") or inp.rep("R"):       # jump 5 letters
            self.name[self.cur] = LETTERS[(i + (5 if inp.rep("R") else -5)) % len(LETTERS)]
        if inp.rep("A"):
            self.cur = min(9, self.cur + 1)
        if inp.rep("X"):                       # rub out
            self.name[self.cur] = " "
            self.cur = max(0, self.cur - 1)
        if inp.hit("Y") or inp.hit("SELECT"):
            self.editing = False
            ctx.sound.ui("back")
        elif inp.hit("B") or inp.hit("START"):
            ctx.settings["name"] = "".join(self.name).strip()
            self.editing = False
            self.changed, self.idle = True, 0
            ctx.sound.ui("save")
        return None

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        s = ctx.settings
        g.text("SETTINGS", 1, 0, 0xC2C3C7)
        g.rect(0, 6, 64, 1, 0x303030)
        if self.editing:
            g.text("YOUR NAME", 32, 14, WHITE, align="center")
            x0 = 2
            for k, ch in enumerate(self.name):
                x = x0 + k * 6
                col = 0xFFEC27 if k == self.cur else 0xFF8000
                g.text(ch if ch != " " else "_" if k == self.cur else " ", x, 28, col)
                if k == self.cur:
                    g.text("^", x, 22, 0x808080)
                    g.rect(x, 35, 3, 1, 0xFFEC27)
            g.text("UP DOWN=LETTER", 32, 40, 0x909090, align="center")
            g.text("A=NEXT", 1, 48, 0x909090)
            g.text("X=ERASE", 63, 48, 0x909090, align="right")
            g.text("B=SAVE", 1, 56, 0x909090)
            g.text("Y=CANCEL", 63, 56, 0x909090, align="right")
            return
        for n in range(6):
            i = self.top + n
            if i >= len(ROWS):
                break
            y = 9 + n * 8
            key = ROWS[i]
            sel = i == self.row
            if sel:
                g.rect(0, y - 1, 64, 7, 0x002050)
            g.text(key, 1, y, WHITE if sel else 0x909090)
            val = self.value(s, key)
            if key == "BRIGHT" and ctx.gfx.level < BRIGHT_LEVELS[max(1, min(5, int(val))) - 1]:
                val = "(NIGHT) " + val       # why it doesn't get any brighter now
            vc = 0xFFEC27 if sel else 0xB0B0B0
            if key == "COLOR":
                vc = s.get("digit_color", 0x0060FF)
            room = 58 - g.text_width(key)
            while g.text_width(val) > room:      # a long name with wide letters
                val = val[:-1]
            g.text(val, 63, y, vc, align="right")
        if self.top > 0:
            g.text("^", 38, 1, 0x808080)
        if self.top + 6 < len(ROWS):
            g.text("MORE", 63, 0, 0x606060, align="right")
        if not ui.bare(ctx, g, "1=CHANGE 2=NEXT"):
            ui.hint(g, "A=CHANGE", "Y=BACK")
