# store.py - remember settings, high scores and the Pixel Paint picture after power-off.
#
# Normally CircuitPython code can NOT write files to CIRCUITPY (the computer owns the
# drive), so PixelOS saves into microcontroller.nvm: a little flash memory area
# (8 KB on the ESP32-S3) that survives power-off. If a boot.py has made CIRCUITPY
# writable, it saves to /pixelos.json instead, which is easy to read on a computer.
# Whichever copy has the higher save counter "_n" wins at boot.
import json

MAGIC = b"PXOS"


class Store:
    def __init__(self, path="/pixelos.json", nvm=None):
        self.path = path
        self.nvm = nvm
        self.data = {}
        self.where = "none"
        self.load()

    def _from_file(self):
        try:
            with open(self.path, "r") as f:
                return json.loads(f.read())
        except (OSError, ValueError):
            return None

    def _from_nvm(self):
        nvm = self.nvm
        if nvm is None or len(nvm) < 6 or bytes(nvm[0:4]) != MAGIC:
            return None
        n = (nvm[4] << 8) | nvm[5]
        try:
            return json.loads(bytes(nvm[6:6 + n]).decode())
        except (ValueError, UnicodeError):
            return None

    def load(self):
        f, n = self._from_file(), self._from_nvm()
        best = None
        for d, where in ((f, "file"), (n, "nvm")):
            if isinstance(d, dict) and (best is None or d.get("_n", 0) > best.get("_n", 0)):
                best, self.where = d, where
        self.data = best or {}
        return self.data

    def save(self):
        """Returns where it saved: 'file', 'nvm' or None (no room / nowhere)."""
        self.data["_n"] = self.data.get("_n", 0) + 1
        raw = json.dumps(self.data)
        try:
            with open(self.path, "w") as f:
                f.write(raw)
            self.where = "file"
            return "file"
        except OSError:
            pass       # read-only CIRCUITPY: the normal case
        if self.nvm is None:
            return None
        b = raw.encode()
        if len(b) + 6 > len(self.nvm):
            print("store: too big for nvm", len(b))
            return None
        self.nvm[0:6 + len(b)] = MAGIC + bytes((len(b) >> 8, len(b) & 0xFF)) + b
        self.where = "nvm"
        return "nvm"

    def section(self, name):
        d = self.data.get(name)
        if not isinstance(d, dict):
            d = {}
            self.data[name] = d
        return d

    # ---- high scores ----
    def high(self, app, key="score", default=0):
        return self.section("hi").get(app + "." + key, default)

    def set_high(self, app, value, key="score"):
        """Saves value if it beats the old best. Returns True for a new record."""
        if value > self.high(app, key):
            self.section("hi")[app + "." + key] = value
            self.save()
            return True
        return False


def pack_pixels(values):
    """64x64 colour numbers (0-15) -> short text. Run-length if that's smaller."""
    import binascii
    rle = bytearray()
    i, n = 0, len(values)
    while i < n:
        v, j = values[i], i
        while j < n and values[j] == v and j - i < 255:
            j += 1
        rle.append(j - i)
        rle.append(v)
        i = j
    packed = bytearray((values[k] << 4) | values[k + 1] for k in range(0, n - 1, 2))
    if len(rle) < len(packed):
        return "R" + binascii.b2a_base64(bytes(rle)).decode().strip()
    return "P" + binascii.b2a_base64(bytes(packed)).decode().strip()


def unpack_pixels(s, n=4096):
    import binascii
    raw = binascii.a2b_base64(s[1:])
    out = []
    if s[0] == "R":
        for k in range(0, len(raw) - 1, 2):
            out.extend([raw[k + 1]] * raw[k])
    else:
        for b in raw:
            out.append(b >> 4)
            out.append(b & 15)
    out = out[:n]
    while len(out) < n:
        out.append(0)
    return out
