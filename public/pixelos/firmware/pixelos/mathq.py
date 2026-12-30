# mathq.py - makes math questions with 4 answer choices, for MATH CLIMB and MATH RACE.
#
#   q = make("times", d=3)       d = difficulty 0 (easy) .. 9 (hard)
#   q.text, q.text2              the question (one or two lines, each <= 16 letters)
#   q.options                    4 answers as text, in button order X, Y, A, B
#   q.correct                    which one is right (0-3)
# Wrong answers are "good mistakes": off by one, digits swapped, wrong operation,
# doing the sum left-to-right instead of times first, flipping one binary bit...
# They are never silly (12 - 9 is not 21), and often end in the same digit as the right
# answer, so looking at the last digit only is not enough.
import random

KINDS = ("add", "sub", "add2", "sub2", "times", "div", "missing",
         "powers", "order", "pattern", "hexbin")
BUTTONS = ("X", "Y", "A", "B")   # option 0 = top (X), 1 = left (Y), 2 = right (A), 3 = bottom (B)
TITLES = {"add": "ADDING", "sub": "TAKE AWAY", "add2": "BIG ADDING", "sub2": "BIG TAKE AWAY",
          "times": "TIMES TABLES", "div": "DIVIDING", "missing": "MISSING NUMBER",
          "powers": "SQUARES+POWERS", "order": "ORDER OF OPS", "pattern": "PATTERNS",
          "hexbin": "HEX + BINARY", "mixed": "MIXED!"}


class Q:
    def __init__(self, kind, text, answer, wrong, rng, text2=""):
        self.kind = kind
        self.text = text
        self.text2 = text2
        self.answer = answer
        opts = [answer] + list(wrong[:3])
        shuffle(opts, rng)
        self.options = opts
        self.correct = opts.index(answer)

    def full(self):
        """The whole sum with the answer in it, to learn from: "7 x 8 = 56"."""
        t, a = self.text, self.answer
        if self.kind == "pattern":
            t = t[:-1] + a
            return t if len(t) <= 14 else "NEXT: " + a
        if "__" in t:
            t = t.replace("__", a)
        elif " IN " in t:
            t = "{} = {}{}".format(t.split(" ")[0], self.text2[:2], a)
        elif "?" in t:
            t = t.replace("?", a)
        else:
            t = t + " = " + a
        return t if len(t) <= 15 else t.replace(" ", "")

    def __repr__(self):
        return "Q({!r} {!r} -> {!r} {})".format(self.text, self.text2, self.answer, self.options)


def shuffle(a, rng):
    """CircuitPython's random has no shuffle(), so: Fisher-Yates."""
    for i in range(len(a) - 1, 0, -1):
        j = rng.randint(0, i)
        a[i], a[j] = a[j], a[i]


def swap_digits(n):
    s = str(n)
    if len(s) < 2:
        return None
    return int(s[-1] + s[1:-1] + s[0]) if len(s) > 2 else int(s[1] + s[0])


def pick_wrong(answer, specific, rng, lo=1, fmt=str, maxlen=6, wide=False):
    """3 different wrong answers (as text): the 'good mistakes' in `specific` first,
    then off-by-one / swapped digits, then numbers nearby.
    wide = True: a good mistake may be far away (2^7 is not 14)."""
    ans_s = fmt(answer)
    out = []

    def add(v, far=False):
        if v is None or v < lo or len(out) >= 3:
            return
        if not far and not answer / 3 - 3 <= v <= answer * 2 + 10:
            return                # nobody would believe that one
        s = fmt(v)
        if s != ans_s and s not in out and len(s) <= maxlen:
            out.append(s)

    spec = list(specific)
    shuffle(spec, rng)
    if fmt is str and answer > 12 and rng.randint(1, 5) <= 3:
        add(answer + (10 if answer < 20 or rng.randint(0, 1) else -10))     # same last digit
    for v in spec[:2]:
        add(v, wide)
    generic = [answer + 1, answer - 1, swap_digits(answer), answer + 10, answer - 10, answer + 2, answer - 2]
    shuffle(generic, rng)
    for v in spec[2:]:
        add(v, wide)
    for v in generic:
        add(v)
    k = 3
    while len(out) < 3:
        add(answer + rng.randint(-k, k))
        k += 1
    return out


# ---------------------------------------------------------------- the kinds
def q_add(d, rng):
    top = 9 + 2 * d
    a, b = rng.randint(2, top), rng.randint(2, top)
    ans = a + b
    return Q("add", "{} + {} = ?".format(a, b), str(ans),
             pick_wrong(ans, [a * b, abs(a - b), ans + 1, ans - 1], rng), rng)


def q_sub(d, rng):
    a = rng.randint(5, 12 + 2 * d)
    b = rng.randint(2, a - 1)
    ans = a - b
    return Q("sub", "{} - {} = ?".format(a, b), str(ans),
             pick_wrong(ans, [a + b, ans + 1, ans - 1, b], rng), rng)


def q_add2(d, rng):
    hi = min(99, 40 + 8 * d)
    a, b = rng.randint(11, hi), rng.randint(11, hi)
    ans = a + b
    no_carry = (a // 10 + b // 10) * 10 + (a + b) % 10     # forgot to carry the 1
    return Q("add2", "{} + {} = ?".format(a, b), str(ans),
             pick_wrong(ans, [no_carry, ans + 10, ans - 10, swap_digits(ans)], rng), rng)


def q_sub2(d, rng):
    a = rng.randint(30, min(199, 60 + 15 * d))
    b = rng.randint(11, a - 5)
    ans = a - b
    # classic slip: subtract the smaller digit from the bigger one in each column
    slip = abs(a // 10 - b // 10) * 10 + abs(a % 10 - b % 10) if a < 100 else None
    return Q("sub2", "{} - {} = ?".format(a, b), str(ans),
             pick_wrong(ans, [slip, ans + 10, ans - 10, swap_digits(ans)], rng), rng)


def q_times(d, rng):
    a = rng.randint(2, min(12, 5 + d))
    b = rng.randint(2, 12)
    ans = a * b
    return Q("times", "{} x {} = ?".format(a, b), str(ans),
             pick_wrong(ans, [a + b, a * (b + 1), a * (b - 1), (a + 1) * b, swap_digits(ans)], rng), rng)


def q_div(d, rng):
    b = rng.randint(2, min(12, 5 + d))
    q = rng.randint(2, 12)
    a = b * q
    return Q("div", "{} ÷ {} = ?".format(a, b), str(q),
             pick_wrong(q, [q + 1, q - 1, a - b, b], rng), rng)


def q_missing(d, rng):
    form = rng.randint(0, 3 if d < 3 else 5)
    if form <= 1:                      # __ + b = s  /  a - __ = r
        a, b = rng.randint(2, 20 + 3 * d), rng.randint(2, 20 + 3 * d)
        if form == 0:
            t, ans = "__ + {} = {}".format(b, a + b), a
            spec = [a + 2 * b, b, a + 1]
        else:
            big = a + b
            t, ans = "{} - __ = {}".format(big, a), b
            spec = [big + a, a, b + 1]
    elif form <= 3:                    # __ x b = p  /  a x __ = p
        a, b = rng.randint(2, min(12, 5 + d)), rng.randint(2, 12)
        p = a * b
        if form == 2:
            t, ans = "__ x {} = {}".format(b, p), a
            spec = [p - b, p + b, a + 1, a - 1]
        else:
            t, ans = "{} x __ = {}".format(a, p), b
            spec = [p - a, b + 1, b - 1]
    else:                              # __ ÷ b = q  /  a ÷ __ = q
        b, q = rng.randint(2, 12), rng.randint(2, 12)
        a = b * q
        if form == 4:
            t, ans = "__ ÷ {} = {}".format(b, q), a
            spec = [b + q, a + b, a - b]
        else:
            t, ans = "{} ÷ __ = {}".format(a, q), b
            spec = [a - q, b + 1, b - 1]
    return Q("missing", t, str(ans), pick_wrong(ans, spec, rng), rng)


def q_powers(d, rng):
    form = rng.randint(0, 3)
    if form == 0:
        n = rng.randint(2, min(20, 9 + d))
        ans = n * n
        t, spec = "{}^2 = ?".format(n), [2 * n, n * n + n, (n - 1) * (n - 1), (n + 1) * (n + 1)]
    elif form == 1:
        k = rng.randint(0, min(12, 5 + d))
        ans = 2 ** k
        t, spec = "2^{} = ?".format(k), [2 * k, 2 ** (k + 1), 2 ** (k - 1) if k else 3, k * k]
    elif form == 2:
        n = rng.randint(2, min(15, 8 + d))
        ans = n
        t, spec = "√{} = ?".format(n * n), [n + 1, n - 1, 2 * n]
    else:
        k = rng.randint(1, min(12, 5 + d))
        ans = k
        t, spec = "2^? = {}".format(2 ** k), [k + 1, k - 1, 2 ** k // 2 if k < 6 else k + 2, 2 * k]
    return Q("powers", t, str(ans), pick_wrong(ans, spec, rng, wide=True), rng)


def q_order(d, rng):
    """Order of operations. The main trap: working left-to-right."""
    form = rng.randint(0, 3 if d < 4 else 4)
    if form == 0:                       # a + b x c
        a, b, c = rng.randint(1, 9 + d), rng.randint(2, 9), rng.randint(2, 9)
        t, ans, trap = "{} + {} x {}".format(a, b, c), a + b * c, (a + b) * c
    elif form == 1:                     # a x b - c
        a, b = rng.randint(2, 9), rng.randint(2, 9)
        c = rng.randint(1, a * b - 1)
        t, ans, trap = "{} x {} - {}".format(a, b, c), a * b - c, (a * (b - c)) if b > c else a * b + c
    elif form == 2:                     # (a + b) x c
        a, b, c = rng.randint(1, 9), rng.randint(1, 9), rng.randint(2, 9)
        t, ans, trap = "({} + {}) x {}".format(a, b, c), (a + b) * c, a + b * c
    elif form == 3:                     # a + b ÷ c
        c = rng.randint(2, 9)
        b = c * rng.randint(2, 9)
        a = rng.randint(1, 20)
        t, ans = "{} + {} ÷ {}".format(a, b, c), a + b // c
        trap = (a + b) // c if (a + b) % c == 0 else a + b - c
    else:                               # a x b + c x e
        a, b, c, e = rng.randint(2, 9), rng.randint(2, 9), rng.randint(2, 9), rng.randint(2, 9)
        t, ans, trap = "{}x{} + {}x{}".format(a, b, c, e), a * b + c * e, (a * b + c) * e
    return Q("order", t, str(ans), pick_wrong(ans, [trap, ans + 1, ans - 1], rng, wide=True), rng, text2="= ?")


PRIMES = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47)


def _other_rules(t):
    """What other simple rules would say comes next. A fair puzzle has only one answer,
    so a sequence is thrown away if another rule fits it but gives a different number."""
    d = [t[1] - t[0], t[2] - t[1], t[3] - t[2]]
    out = []
    if d[0] == d[2]:                              # +a +b +a -> +b  (covers +a +a +a)
        out.append(t[3] + d[1])
    if d[1] - d[0] == d[2] - d[1]:                # steps grow by the same amount
        out.append(t[3] + d[2] + (d[2] - d[1]))
    if t[0] > 0 and t[1] % t[0] == 0:             # x r each time
        r = t[1] // t[0]
        if r > 1 and t[2] == t[1] * r and t[3] == t[2] * r:
            out.append(t[3] * r)
    if t[2] == t[0] + t[1] and t[3] == t[1] + t[2]:   # add the last two
        out.append(t[2] + t[3])
    return out


def q_pattern(d, rng):
    """Number patterns: what comes next?"""
    while True:
        fam = rng.randint(0, 4 if d < 3 else 7)
        if fam == 0:                    # add the same each time
            s, k = rng.randint(1, 20), rng.randint(2, 4 + d)
            terms = [s + k * i for i in range(5)]
            spec = [terms[3] + k + 1, terms[3] + k - 1, terms[3] + 2 * k]
        elif fam == 1:                  # take away the same each time
            k = rng.randint(2, 4 + d)
            s = 4 * k + rng.randint(1, 30)
            terms = [s - k * i for i in range(5)]
            spec = [terms[3] - k + 1, terms[3] + k, terms[3] - 2 * k]
        elif fam == 2:                  # double / triple
            s, r = rng.randint(1, 5), rng.randint(2, 3)
            terms = [s * r ** i for i in range(5)]
            spec = [terms[3] + (terms[3] - terms[2]), terms[3] * r + 1, terms[3] * 2 if r == 3 else terms[3] * 3]
        elif fam == 3:                  # square numbers
            s = rng.randint(1, 6)
            terms = [(s + i) ** 2 for i in range(5)]
            spec = [terms[3] + (terms[3] - terms[2]), terms[4] + 1, (s + 5) ** 2]
        elif fam == 4:                  # +a, +b, +a, +b
            s, a, b = rng.randint(1, 10), rng.randint(1, 5), rng.randint(6, 10)
            terms = [s]
            for i in range(4):
                terms.append(terms[-1] + (a if i % 2 == 0 else b))
            spec = [terms[3] + b, terms[3] + a + b, terms[4] + 1]
        elif fam == 5:                  # Fibonacci-style: add the last two
            a, b = rng.randint(1, 4), rng.randint(1, 5)
            terms = [a, b]
            while len(terms) < 6:
                terms.append(terms[-1] + terms[-2])
            terms = terms[1:]
            spec = [terms[3] + (terms[3] - terms[2]), terms[3] * 2, terms[4] + 1]
        elif fam == 6:                  # triangle numbers: +1, +2, +3...
            s = rng.randint(1, 5)
            terms = [(s + i) * (s + i + 1) // 2 for i in range(5)]
            spec = [terms[3] + (terms[3] - terms[2]), terms[4] + 1, terms[4] - 1]
        else:                           # prime numbers
            s = rng.randint(0, len(PRIMES) - 5)
            terms = list(PRIMES[s:s + 5])
            spec = [terms[3] + 2, terms[4] + 2 if terms[4] + 2 not in PRIMES else terms[4] + 4, terms[4] - 1]
        ans = terms[4]
        text = ",".join(str(v) for v in terms[:4]) + ",?"
        if len(text) <= 16 and ans >= 0 and all(g == ans for g in _other_rules(terms[:4])):
            return Q("pattern", text, str(ans), pick_wrong(ans, spec, rng), rng, text2="NEXT?")


def _rev(s):
    out = ""          # (MicroPython can't do s[::-1] on text)
    for ch in s:
        out = ch + out
    return out


def _bin(n):
    return "{:b}".format(n)


def _hex(n):
    return "{:X}".format(n)


def q_hexbin(d, rng):
    form = rng.randint(0, 3)
    top_b = min(63, 15 + 8 * d)
    top_h = min(255, 40 + 25 * d)
    if form == 0:                       # binary -> decimal
        n = rng.randint(2, top_b)
        bits = [n ^ (1 << k) for k in range(6) if (1 << k) <= n * 2]
        spec = bits + [int(_rev(_bin(n)), 2), len(_bin(n))]
        return Q("hexbin", "0b{} = ?".format(_bin(n)), str(n), pick_wrong(n, spec, rng, wide=True), rng,
                 text2="32 16 8 4 2 1" if n > 31 else "16 8 4 2 1" if n > 15 else "8 4 2 1")    # what each bit is worth
    if form == 1:                       # decimal -> binary
        n = rng.randint(2, top_b)
        spec = [n ^ (1 << k) for k in range(6) if (1 << k) <= n * 2] + [n + 1, n - 1, int(_rev(_bin(n)), 2)]
        return Q("hexbin", "{} IN BINARY?".format(n), _bin(n),
                 pick_wrong(n, spec, rng, fmt=_bin, wide=True), rng, text2="0b...")
    if form == 2:                       # hex -> decimal
        n = rng.randint(10, top_h)
        hi, lo_ = n // 16, n % 16
        spec = [hi * 10 + lo_, n + 16, n - 16, lo_ * 16 + hi, n + 1, n - 1]
        return Q("hexbin", "0x{} = ?".format(_hex(n)), str(n), pick_wrong(n, spec, rng, wide=True), rng,
                 text2="A=10 ... F=15")
    n = rng.randint(10, top_h)          # decimal -> hex
    hi, lo_ = n // 16, n % 16
    spec = [lo_ * 16 + hi, n + 16, n - 16, n + 1, n - 1, int(str(n), 16) if n < 100 else n + 32]
    return Q("hexbin", "{} IN HEX?".format(n), _hex(n),
             pick_wrong(n, spec, rng, fmt=_hex, wide=True), rng, text2="0x...")


MAKERS = {"add": q_add, "sub": q_sub, "add2": q_add2, "sub2": q_sub2, "times": q_times,
          "div": q_div, "missing": q_missing, "powers": q_powers, "order": q_order,
          "pattern": q_pattern, "hexbin": q_hexbin}


def make(kind, d=0, rng=random):
    if d < 0:
        d = 0
    if d > 9:
        d = 9
    return MAKERS[kind](d, rng)


class Fresh:
    """Makes questions, but not one of the last 12 again, and not the same answer twice in a row."""

    def __init__(self, rng=random):
        self.rng = rng
        self.old = []
        self.answer = None

    def make(self, kind, d=0):
        for _ in range(12):
            q = make(kind, d, self.rng)
            if q.text not in self.old and q.answer != self.answer:
                break
        self.old.append(q.text)
        if len(self.old) > 12:
            self.old.pop(0)
        self.answer = q.answer
        return q


# ---------------------------------------------------------------- MATH CLIMB rules
# (kind, how many levels it lasts). After the last stage every question is mixed.
STAGES = (("add", 2), ("sub", 2), ("add2", 2), ("sub2", 2), ("times", 3), ("div", 3),
          ("missing", 3), ("powers", 3), ("order", 3), ("pattern", 3), ("hexbin", 3))
SECONDS = {"add": 12, "sub": 12, "add2": 15, "sub2": 18, "times": 12, "div": 14, "missing": 16,
           "powers": 16, "order": 20, "pattern": 22, "hexbin": 28}
FAST = 0.6             # answered with more than this part of the time left = half the points extra
MIXED_FROM = sum(n for _, n in STAGES) + 1     # level 30


def stage(level):
    """(kind, difficulty) for a level. Level 30 and up is MIXED."""
    n = 1
    for kind, count in STAGES:
        if level < n + count:
            return kind, (level - n) * 3
        n += count
    return "mixed", min(9, 3 + (level - MIXED_FROM) // 2)


def stage_starts(best=1):
    """The first level of every stage you have already reached: [1, 3, 5...]."""
    out, n = [], 1
    for _, count in STAGES + (("mixed", 0),):
        if n == 1 or n <= best:
            out.append(n)
        n += count
    return out


def time_limit(level, kind):
    """New kinds of questions are hard enough: the clock only gets really tough in MIXED."""
    f = 1 - (level - 1) * 0.007
    if level > MIXED_FROM:
        f -= (level - MIXED_FROM) * 0.02
    if f < 0.5:
        f = 0.5
    return SECONDS.get(kind, 18) * f


class Climb:
    """MATH CLIMB rules: +1 level per right answer, lose a life per miss,
    2 misses in a row = drop back a level, 3 lives, +1 life every 10 in a row (max 5)."""

    def __init__(self, rng=random, level=1, lives=3):
        self.rng = rng
        self.level = level
        self.lives = lives
        self.streak = 0
        self.misses = 0          # misses in a row
        self.score = 0
        self.best_level = level
        self.over = False
        self.gain = 0            # points for the last answer
        self.q = None
        self.kind = None
        self.fresh = Fresh(rng)

    def question(self):
        kind, d = stage(self.level)
        if kind == "mixed":
            kind = KINDS[self.rng.randint(0, len(KINDS) - 1)]
        self.kind = kind
        self.q = self.fresh.make(kind, d)
        self.limit = time_limit(self.level, kind)
        return self.q

    def answer(self, idx, fast=False):
        """idx = chosen option (0-3), or None for 'ran out of time'. Returns
        'right', 'wrong' or 'drop' (wrong + dropped a level), and sets .over at 0 lives."""
        if idx is not None and idx == self.q.correct:
            self.streak += 1
            self.misses = 0
            self.gain = 10 * self.level + 2 * min(self.streak, 10) + (5 * self.level if fast else 0)
            self.score += self.gain
            self.level += 1
            if self.level > self.best_level:
                self.best_level = self.level
            if self.streak % 10 == 0 and self.lives < 5:
                self.lives += 1
            return "right"
        self.streak = 0
        self.misses += 1
        self.lives -= 1
        if self.lives <= 0:
            self.lives = 0
            self.over = True
        if self.misses >= 2:
            self.misses = 0
            if self.level > 1:
                self.level -= 1
            return "drop"
        return "wrong"


# ---------------------------------------------------------------- MATH RACE rules
RACE_CATS = (("TIMES", ("times",)), ("ADD/SUB", ("add", "sub", "add2", "sub2")),
             ("MIXED", ("add2", "sub2", "times", "div", "missing")), ("POWERS", ("powers",)),
             ("HEX/BIN", ("hexbin",)), ("SEQUENCES", ("pattern",)), ("EVERYTHING", KINDS))


class Race:
    """Same question to both players. First right answer scores. A wrong answer
    locks you out for the rest of that round. First to `target` wins.
    dad_delay_ms: Dad's buttons don't count until that long after the question appears."""

    def __init__(self, target=10, dad=2, dad_delay_ms=0, head_start=0):
        self.target = target
        self.dad = dad
        self.dad_delay_ms = dad_delay_ms
        self.scores = [0, 0]
        if head_start:
            self.scores[(2 if dad == 1 else 1) - 1] = head_start
        self.q = None
        self.locked = set()
        self.done = True
        self.round_winner = None
        self.start = 0

    def new_round(self, q, now):
        self.q = q
        self.locked = set()
        self.done = False
        self.round_winner = None
        self.start = now

    def buzz(self, player, idx, now):
        """Returns 'score', 'wrong', 'wait' (Dad's handicap), or 'ignored'."""
        if self.done or player in self.locked or self.winner():
            return "ignored"
        if player == self.dad and now - self.start < self.dad_delay_ms:
            return "wait"
        if idx == self.q.correct:
            self.scores[player - 1] += 1
            self.round_winner = player
            self.done = True
            return "score"
        self.locked.add(player)
        if len(self.locked) >= 2:
            self.done = True
        return "wrong"

    def timeout(self):
        self.done = True

    def winner(self):
        for p in (1, 2):
            if self.scores[p - 1] >= self.target:
                return p
        return None
