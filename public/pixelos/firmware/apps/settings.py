# settings.py - SETTINGS: brightness, night mode, alarm, volume, 12/24 hour, colour, your name.
#   UP/DOWN = pick a line    LEFT/RIGHT = change it    A on NAME = type your name
#   Everything is saved when you leave (B, or START+SELECT).
from pixelos.gfx import WHITE

COLORS = ((0x0060FF, "BLUE"), (0x00E436, "GREEN"), (0xFF2020, "RED"), (0xFFA300, "ORANGE"),
          (0xFF77A8, "PINK"), (0xFFFFFF, "WHITE"), (0x29ADFF, "SKY"), (0xFFEC27, "YELLOW"))
LETTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!-"
ROWS = ("BRIGHT", "NIGHT", "ALARM", "WAKE HR", "WAKE MIN", "VOLUME", "CLOCK", "COLOUR", "NAME")


class App:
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

    def stop(self, ctx):
        if self.changed:
            ctx.save_settings()

    def value(self, s, key):
        if key == "BRIGHT":
            return str(s.get("brightness", 5))
        if key == "NIGHT":
            return "ON" if s.get("night_mode", True) else "OFF"
        if key == "ALARM":
            return "ON" if s.get("alarm_on") else "OFF"
        if key == "WAKE HR":
            h = s.get("alarm_hour", 7)
            return "{} {}".format(h % 12 or 12, "AM" if h < 12 else "PM")
        if key == "WAKE MIN":
            return ":{:02d}".format(s.get("alarm_min", 0))
        if key == "VOLUME":
            return str(s.get("volume", 3))
        if key == "CLOCK":
            return "12H" if s.get("hour12", True) else "24H"
        if key == "COLOUR":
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
            s["brightness"] = max(1, min(5, s.get("brightness", 5) + d))
        elif key == "NIGHT":
            s["night_mode"] = not s.get("night_mode", True)
        elif key == "ALARM":
            s["alarm_on"] = not s.get("alarm_on")
        elif key == "WAKE HR":
            s["alarm_hour"] = (s.get("alarm_hour", 7) + d) % 24
        elif key == "WAKE MIN":
            s["alarm_min"] = (s.get("alarm_min", 0) + 5 * d) % 60
        elif key == "VOLUME":
            s["volume"] = max(0, min(5, s.get("volume", 3) + d))
            ctx.sound.volume = s["volume"]
        elif key == "CLOCK":
            s["hour12"] = not s.get("hour12", True)
        elif key == "COLOUR":
            cols = [c for c, _ in COLORS]
            c = s.get("digit_color", 0x0060FF)
            i = cols.index(c) if c in cols else 0
            s["digit_color"] = cols[(i + d) % len(cols)]
        self.changed = True
        ctx.sound.beep(600 + 60 * d, 30)

    def update(self, ctx, inp, dt):
        s = ctx.settings
        if self.editing:
            return self.edit_name(ctx, inp)
        if inp.rep("DOWN"):
            self.row = (self.row + 1) % len(ROWS)
        if inp.rep("UP"):
            self.row = (self.row - 1) % len(ROWS)
        key = ROWS[self.row]
        if inp.rep("RIGHT"):
            self.change(ctx, key, 1)
        elif inp.rep("LEFT"):
            self.change(ctx, key, -1)
        if inp.hit("A") and key == "NAME":
            self.editing = True
            self.name = list((s.get("name", "") + "          ")[:10])
            self.cur = 0
        elif inp.hit("B"):
            return "menu"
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
        if inp.hit("A") or inp.hit("B") or inp.hit("START"):
            ctx.settings["name"] = "".join(self.name).strip()
            self.editing = False
            self.changed = True
            ctx.sound.tune([(784, 60), (1047, 100)])
        return None

    def draw(self, ctx):
        g = ctx.gfx
        g.clear()
        s = ctx.settings
        g.text("SETTINGS", 32, 0, 0xC2C3C7, align="center")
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
            g.text("UP/DN=LETTER", 32, 44, 0x808080, align="center")
            g.text("A=DONE", 32, 51, 0x808080, align="center")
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
            vc = 0xFFEC27 if sel else 0xB0B0B0
            if key == "COLOUR":
                vc = s.get("digit_color", 0x0060FF)
            g.text(val[:10], 63, y, vc, align="right")
        if self.top > 0:
            g.text("^", 60, 0, 0x808080)
        if self.top + 6 < len(ROWS):
            g.text("MORE", 32, 58, 0x606060, align="center")
