# ui.py - little drawings that several apps share.
from pixelos.font import BIG, SMALL
from pixelos.gfx import BTN_COLORS, WHITE

BUTTONS = ("X", "Y", "A", "B")     # the answer buttons (same order as mathq)

HEART = ["88.88", "88888", ".888.", "..8.."]
FLAME = ["..9..", ".99a.", ".9aa9", "9aaa9", "9a7a9", ".999."]
# where each answer sits, copying the button diamond on the controller
SPOTS = {"X": (32, 0), "Y": (13, 8), "A": (51, 8), "B": (32, 16)}
# math signs for the big font, so a question can be read from across the room
BIG.src.update({"÷": "00000 00100 00000 11111 00000 00100 00000",
                "√": "00111 00100 00100 00100 10100 01100 00100",
                "_": "00000 00000 00000 00000 00000 00000 11111",
                "b": "10000 10000 11110 10001 10001 10001 11110"})


def big_text(q):
    """The question in a form that fits in big letters, or None."""
    t = q.text
    for s in (t, t.replace(" = ", "="), t.replace(" ", ""), t[:-2] if q.text2 == "NEXT?" else t):
        if BIG.width(s) <= 63:
            return s
    return None


def question(g, q, y=7):
    big = big_text(q)
    if big:
        g.text(big, 32, y - 1 if q.text2 else y + 2, WHITE, font=BIG, align="center")
    else:
        g.text(q.text, 32, y, WHITE, align="center")
    if q.text2:
        g.text(q.text2, 32, y + 7, 0x909090, align="center")


def options(g, q, y0, out=(), reveal=False, chosen=None):
    """The 4 answers in a diamond. out = buttons already ruled out (shown grey).
    reveal = True: right answer boxed in green, a wrong pick in red."""
    big = all([BIG.width(t) <= 18 for t in q.options])       # big letters if all four fit
    font, h = (BIG, 7) if big else (SMALL, 5)
    if big:
        y0 -= 1
    for i, b in enumerate(BUTTONS):
        cx, dy = SPOTS[b]
        text = q.options[i]
        col = BTN_COLORS[b]
        if b in out:
            col = 0x303030
        if reveal and i != q.correct and chosen != i:
            col = 0x303030
        w = g.text(text, cx, y0 + dy, col, font=font, align="center")
        if reveal and (i == q.correct or i == chosen):
            g.box(cx - w // 2 - 2, y0 + dy - 1, w + 4, h + 2, 0x00FF40 if i == q.correct else 0xFF2020)


def button_for(pad):
    """Which answer did this pad press this frame? -> 0..3 or None."""
    for i, b in enumerate(BUTTONS):
        if pad.hit(b):
            return i
    return None


def hint(g, left, right, y=58, color=0x909090):
    """Two button hints on one line: one at the left edge, one at the right."""
    g.text(left, 1, y, color)
    g.text(right, 63, y, color, align="right")


def bare(ctx, g, text, y=58):
    """No controller plugged in? Then the hint is about the big buttons. True = drawn."""
    if ctx.connected(1) or ctx.connected(2):
        return False
    g.text("HOLD 2=MENU" if ctx.now // 2000 % 2 else text, 32, y, 0x909090, align="center")
    return True


def hearts(g, n, x=1, y=0):
    for k in range(n):
        g.icon(HEART, x + k * 6, y)


def flames(g, n, x, y):
    for k in range(n):
        g.icon(FLAME, x + k * 6, y)


def timer_color(frac):
    if frac > 0.5:
        return 0x00D040
    if frac > 0.25:
        return 0xFFC000
    return 0xFF2020


# ---- who is playing? (each controller read is slow, so games listen to the right one) ----
def who(inp):
    """The controller that was just used: 1, 2, or None."""
    for n, pad in enumerate(inp.players):
        if pad.any_hit():
            return n + 1
    return None


def follow(app, inp):
    """One-player games: listen most to whatever the player is using right now."""
    n = who(inp)
    if n:
        app.one_pad, app.ARCADE = n, False
    elif inp.arcade.any_hit():
        app.one_pad, app.ARCADE = None, True


def listen_to_all(app):
    """Title and game-over screens: anybody can press."""
    app.one_pad, app.ARCADE = None, True


def missing_pad(ctx):
    """2-player games: the number of a controller that isn't plugged in, or None."""
    for n in (1, 2):
        if not ctx.connected(n):
            return n
    return None


COUNT_STEP = 0.6     # seconds for each of 3 - 2 - 1


def count_in(g, t, y=26):
    """The big 3-2-1. t = seconds since it started."""
    n = max(1, 3 - int(t / COUNT_STEP))
    g.rect(22, y - 3, 20, 20, 0)
    g.box(22, y - 3, 20, 20, 0xFFEC27)
    g.text(str(n), 32 + 1, y, 0xFFEC27, font=BIG, scale=2, align="center")
