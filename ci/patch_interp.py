#!/usr/bin/env python3
"""Rewrite an ELF64 PT_INTERP path in place (no resizing).

Usage: patch_interp.py <elf-file> <new-interp-path>
The new path must not be longer than the existing PT_INTERP string.
Remaining bytes are zero-filled so p_filesz stays the same and the
kernel's NUL-terminator check still passes.
"""
import struct
import sys

PT_INTERP = 3


def main() -> int:
    path, new_interp = sys.argv[1], sys.argv[2].encode()
    with open(path, "r+b") as f:
        ehdr = f.read(64)
        if ehdr[:4] != b"\x7fELF" or ehdr[4] != 2 or ehdr[5] != 1:
            print("not a little-endian ELF64 file", file=sys.stderr)
            return 1
        e_phoff = struct.unpack_from("<Q", ehdr, 0x20)[0]
        e_phentsize, e_phnum = struct.unpack_from("<HH", ehdr, 0x36)
        for i in range(e_phnum):
            off = e_phoff + i * e_phentsize
            f.seek(off)
            ph = f.read(e_phentsize)
            p_type = struct.unpack_from("<I", ph, 0)[0]
            if p_type != PT_INTERP:
                continue
            p_offset = struct.unpack_from("<Q", ph, 8)[0]
            p_filesz = struct.unpack_from("<Q", ph, 32)[0]
            f.seek(p_offset)
            old = f.read(p_filesz)
            old_str = old.split(b"\0", 1)[0]
            if len(new_interp) + 1 > p_filesz:
                print(f"new interpreter too long ({len(new_interp)} > {p_filesz - 1})", file=sys.stderr)
                return 1
            f.seek(p_offset)
            f.write(new_interp + b"\0" * (p_filesz - len(new_interp)))
            print(f"PT_INTERP: {old_str.decode()} -> {new_interp.decode()}")
            return 0
    print("no PT_INTERP segment found", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
