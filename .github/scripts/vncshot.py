#!/usr/bin/env python3
"""Saves a PNG of a VNC screen (raw encoding, no auth). Standard library only.
usage: vncshot.py HOST:PORT OUT.png"""
import socket, struct, sys, zlib

def png(path, w, h, rgb):
    def chunk(t, d):
        return struct.pack('!I', len(d)) + t + d + struct.pack('!I', zlib.crc32(t + d) & 0xffffffff)
    raw = b''.join(b'\x00' + rgb[y * w * 3:(y + 1) * w * 3] for y in range(h))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!IIBBBBB', w, h, 8, 2, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))

def read(s, n):
    b = bytearray()
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c:
            raise EOFError
        b += c
    return bytes(b)

def main():
    host, port = sys.argv[1].rsplit(':', 1)
    s = socket.create_connection((host, int(port)), timeout=20)
    ver = read(s, 12)
    s.sendall(b'RFB 003.008\n')
    n = read(s, 1)[0]
    types = read(s, n)
    if 1 not in types:
        raise SystemExit('no None security type: %r' % (types,))
    s.sendall(b'\x01')
    if struct.unpack('!I', read(s, 4))[0] != 0:
        raise SystemExit('security failed')
    s.sendall(b'\x01')
    w, h = struct.unpack('!HH', read(s, 4))
    read(s, 16)
    nl = struct.unpack('!I', read(s, 4))[0]
    read(s, nl)
    # 32bpp, depth 24, little endian, true colour, R at 16, G at 8, B at 0
    s.sendall(struct.pack('!B3x', 0) + struct.pack('!BBBBHHHBBB3x', 32, 24, 0, 1, 255, 255, 255, 16, 8, 0))
    s.sendall(struct.pack('!BxHi', 2, 1, 0))  # raw only
    s.sendall(struct.pack('!BBHHHH', 3, 0, 0, 0, w, h))
    fb = bytearray(w * h * 3)
    got = 0
    while got == 0:
        t = read(s, 1)[0]
        if t != 0:
            if t == 2:
                continue
            if t == 3:
                read(s, 3)
                ln = struct.unpack('!I', read(s, 4))[0]
                read(s, ln)
                continue
            raise SystemExit('unexpected message %d' % t)
        read(s, 1)
        nr = struct.unpack('!H', read(s, 2))[0]
        for _ in range(nr):
            x, y, rw, rh, enc = struct.unpack('!HHHHi', read(s, 12))
            if enc != 0:
                raise SystemExit('unexpected encoding %d' % enc)
            data = read(s, rw * rh * 4)
            for row in range(rh):
                src = data[row * rw * 4:(row + 1) * rw * 4]
                rgb = bytearray(rw * 3)
                rgb[0::3] = src[2::4]
                rgb[1::3] = src[1::4]
                rgb[2::3] = src[0::4]
                off = ((y + row) * w + x) * 3
                fb[off:off + rw * 3] = rgb
            got += 1
    png(sys.argv[2], w, h, bytes(fb))
    print('saved %s (%dx%d)' % (sys.argv[2], w, h))

if __name__ == '__main__':
    main()
