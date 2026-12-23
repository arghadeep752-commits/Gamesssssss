import struct

import numpy as np


class Writer:
    def __init__(self):
        self.b = []

    def i(self, *v):
        self.b.append(struct.pack("<%di" % len(v), *map(int, v)))

    def f(self, *v):
        self.b.append(struct.pack("<%df" % len(v), *map(float, v)))

    def s(self, t):
        t = t.encode()
        self.i(len(t))
        self.b.append(t)

    def a(self, x, dt):
        self.b.append(np.ascontiguousarray(x, dt).tobytes())

    def save(self, p):
        open(p, "wb").write(b"".join(self.b))


def encode(c):
    """Linear 0..4 in 8 bits with more precision in the dark."""
    return np.round(np.sqrt(np.clip(c / 4.0, 0, 1)) * 255).astype(np.uint8)
