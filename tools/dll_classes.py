#!/usr/bin/env python3
"""Writes {dll name: {fileID: "Namespace.Class"}} for stand-in DLLs, hashed the way Unity names classes inside DLLs
(fileID = first 4 bytes of MD4("s\\0\\0\\0" + namespace + name), little-endian int32).
usage: dll_classes.py <out.json> <dll> [<dll> ...]      (needs: pip install dnfile)"""
import json, os, struct, sys
import dnfile


def md4(data: bytes) -> bytes:
    def F(x, y, z): return (x & y) | (~x & z)
    def G(x, y, z): return (x & y) | (x & z) | (y & z)
    def H(x, y, z): return x ^ y ^ z
    def rol(v, s): v &= 0xFFFFFFFF; return ((v << s) | (v >> (32 - s))) & 0xFFFFFFFF
    msg = bytearray(data); ml = len(data) * 8
    msg.append(0x80)
    while len(msg) % 64 != 56: msg.append(0)
    msg += struct.pack('<Q', ml)
    a, b, c, d = 0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476
    for off in range(0, len(msg), 64):
        X = struct.unpack('<16I', msg[off:off + 64]); aa, bb, cc, dd = a, b, c, d
        for i in range(16):
            k = i; s = (3, 7, 11, 19)[i % 4]
            if i % 4 == 0: a = rol(a + F(b, c, d) + X[k], s)
            elif i % 4 == 1: d = rol(d + F(a, b, c) + X[k], s)
            elif i % 4 == 2: c = rol(c + F(d, a, b) + X[k], s)
            else: b = rol(b + F(c, d, a) + X[k], s)
        for i in range(16):
            k = (i % 4) * 4 + i // 4; s = (3, 5, 9, 13)[i % 4]
            if i % 4 == 0: a = rol(a + G(b, c, d) + X[k] + 0x5A827999, s)
            elif i % 4 == 1: d = rol(d + G(a, b, c) + X[k] + 0x5A827999, s)
            elif i % 4 == 2: c = rol(c + G(d, a, b) + X[k] + 0x5A827999, s)
            else: b = rol(b + G(c, d, a) + X[k] + 0x5A827999, s)
        order = (0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15)
        for i in range(16):
            k = order[i]; s = (3, 9, 11, 15)[i % 4]
            if i % 4 == 0: a = rol(a + H(b, c, d) + X[k] + 0x6ED9EBA1, s)
            elif i % 4 == 1: d = rol(d + H(a, b, c) + X[k] + 0x6ED9EBA1, s)
            elif i % 4 == 2: c = rol(c + H(d, a, b) + X[k] + 0x6ED9EBA1, s)
            else: b = rol(b + H(c, d, a) + X[k] + 0x6ED9EBA1, s)
        a = (a + aa) & 0xFFFFFFFF; b = (b + bb) & 0xFFFFFFFF; c = (c + cc) & 0xFFFFFFFF; d = (d + dd) & 0xFFFFFFFF
    return struct.pack('<4I', a, b, c, d)


def file_id(namespace, name):
    return struct.unpack('<i', md4(("s\0\0\0" + namespace + name).encode('utf-8'))[:4])[0]


def main():
    out = {}
    for p in sys.argv[2:]:
        pe = dnfile.dnPE(p)
        td = pe.net.mdtables.TypeDef
        classes = {}
        for row in (td.rows if td else []):
            ns, nm = str(row.TypeNamespace or ''), str(row.TypeName or '')
            if not nm or nm.startswith('<'): continue
            classes[str(file_id(ns, nm))] = (ns + '.' + nm) if ns else nm
        out[os.path.basename(p)] = classes
        print(f'{os.path.basename(p)}: {len(classes)} classes')
    json.dump(out, open(sys.argv[1], 'w'), indent=0)


if __name__ == '__main__':
    main()
