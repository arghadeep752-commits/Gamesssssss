#!/usr/bin/env python3
"""Make glibc + .NET NativeAOT binaries survive Android's app seccomp filter.

Android kills an app process (SIGSYS) when it makes a syscall outside the
app allowlist. glibc >= 2.35 makes some of these unconditionally at
startup (set_robust_list, rseq), and .NET's GC probes get_mempolicy.

This tool rewrites, in place:
  * every `mov x8,#NR ... svc #0` site whose NR is not allowed, replacing
    the `svc #0` with `movn x0,#37` (x0 = -ENOSYS), so glibc sees ENOSYS
    and takes its normal fallback path;
  * every `bl syscall@plt` whose constant first argument is not allowed,
    replacing the call with `movn x0,#0` (returns -1), so the caller takes
    its "syscall failed" path (used for .NET's get_mempolicy/membarrier).

Usage:
  patch_android_syscalls.py <allowed.txt> <unistd.h> <elf> [<elf> ...]
allowed.txt holds "<nr> <name>" lines (see android_policy.py).
Exit code 0 on success; prints a report of every patched site.
"""
import re
import struct
import sys

SVC0 = 0xD4000001
MOVN_X0_ENOSYS = 0x92800000 | (37 << 5)  # movn x0, #37  -> x0 = -38
MOVN_X0_MINUS1 = 0x92800000             # movn x0, #0   -> x0 = -1


def load_allowed(path):
    allowed = set()
    for line in open(path):
        line = line.strip()
        if line and not line.startswith("#"):
            allowed.add(int(line.split()[0]))
    return allowed


def nr_names(path):
    """Syscall number -> name, for the report only (optional)."""
    try:
        text = open(path).read()
    except OSError:
        return {}
    n3264 = {m.group(1): int(m.group(2)) for m in re.finditer(r"#define __NR3264_(\w+)\s+(\d+)", text)}
    t = {}
    for m in re.finditer(r"#define __NR_(\w+)\s+(\d+)", text):
        t.setdefault(int(m.group(2)), m.group(1))
    for m in re.finditer(r"#define __NR_(\w+)\s+__NR3264_(\w+)", text):
        if m.group(2) in n3264:
            t.setdefault(n3264[m.group(2)], m.group(1))
    return t


def is_branch(ins):
    return ((ins & 0x7C000000) == 0x14000000      # b / bl
            or (ins & 0xFE000000) == 0xD6000000   # br / blr / ret
            or (ins & 0xFF000010) == 0x54000000   # b.cond
            or (ins & 0x7E000000) == 0x34000000   # cbz / cbnz
            or (ins & 0x7E000000) == 0x36000000)  # tbz / tbnz


def writes_x8(ins):
    """Conservative: instruction classes whose Rd field is bits[4:0]."""
    if is_branch(ins):
        return False
    if (ins & 0x1F) != 8:
        return False
    op0 = (ins >> 25) & 0xF
    # data-processing immediate (100x), register (x101), loads (x1x0) all use Rd/Rt in [4:0]
    return op0 in (0x8, 0x9, 0x5, 0xD, 0x4, 0x6, 0xC, 0xE)


def movz_x8_imm(ins):
    if (ins & 0x1F) != 8:
        return None
    if (ins & 0xFF800000) in (0xD2800000, 0x52800000) and ((ins >> 21) & 3) == 0:
        return (ins >> 5) & 0xFFFF
    return None


def elf_info(data):
    if data[:4] != b"\x7fELF" or data[4] != 2 or struct.unpack_from("<H", data, 0x12)[0] != 183:
        raise SystemExit("not an AArch64 ELF64 file")
    e_phoff = struct.unpack_from("<Q", data, 0x20)[0]
    e_phentsize, e_phnum = struct.unpack_from("<HH", data, 0x36)
    segs = []
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        p_type, p_flags = struct.unpack_from("<II", data, off)
        p_offset, p_vaddr = struct.unpack_from("<QQ", data, off + 8)
        p_filesz = struct.unpack_from("<Q", data, off + 32)[0]
        segs.append((p_type, p_flags, p_offset, p_vaddr, p_filesz))
    e_shoff = struct.unpack_from("<Q", data, 0x28)[0]
    e_shentsize, e_shnum, e_shstrndx = struct.unpack_from("<HHH", data, 0x3A)
    secs = {}
    if e_shoff and e_shnum:
        raw = []
        for i in range(e_shnum):
            o = e_shoff + i * e_shentsize
            name, typ, flags, addr, off, size = struct.unpack_from("<IIQQQQ", data, o)
            raw.append((name, typ, flags, addr, off, size))
        stroff = raw[e_shstrndx][4]
        for name, typ, flags, addr, off, size in raw:
            n = data[stroff + name:data.index(b"\0", stroff + name)].decode()
            secs[n] = (typ, flags, addr, off, size)
    return segs, secs


def code_ranges(segs, secs):
    """Prefer executable sections (avoids patching data inside R+X segments)."""
    out = []
    for name, (typ, flags, addr, off, size) in secs.items():
        if typ == 1 and (flags & 0x4) and size:  # SHT_PROGBITS + SHF_EXECINSTR
            out.append((name, off, off + size, addr))
    if out:
        return out
    for p_type, p_flags, p_offset, p_vaddr, p_filesz in segs:
        if p_type == 1 and (p_flags & 1):
            out.append(("LOAD", p_offset, p_offset + p_filesz, p_vaddr))
    return out


def find_plt_stub(data, secs, symbol):
    if ".rela.plt" not in secs or ".dynsym" not in secs or ".dynstr" not in secs or ".plt" not in secs:
        return None
    _, _, _, rel_off, rel_size = secs[".rela.plt"]
    _, _, _, sym_off, _ = secs[".dynsym"]
    _, _, _, str_off, _ = secs[".dynstr"]
    got = None
    for i in range(rel_size // 24):
        r_off, r_info, _ = struct.unpack_from("<QQq", data, rel_off + i * 24)
        st_name = struct.unpack_from("<I", data, sym_off + (r_info >> 32) * 24)[0]
        end = data.index(b"\0", str_off + st_name)
        if data[str_off + st_name:end].decode() == symbol:
            got = r_off
    if got is None:
        return None
    _, _, plt_addr, plt_off, plt_size = secs[".plt"]
    for pos in range(plt_off, plt_off + plt_size - 8, 4):
        i0, i1 = struct.unpack_from("<II", data, pos)
        if (i0 & 0x9F00001F) == 0x90000010 and (i1 & 0xFFC003FF) == 0xF9400211:
            va = plt_addr + (pos - plt_off)
            imm = (((i0 >> 5) & 0x7FFFF) << 2) | ((i0 >> 29) & 3)
            if imm & (1 << 20):
                imm -= 1 << 21
            if (va & ~0xFFF) + (imm << 12) + ((i1 >> 10) & 0xFFF) * 8 == got:
                return va
    return None


def patch_file(path, allowed, names):
    data = bytearray(open(path, "rb").read())
    segs, secs = elf_info(data)
    report = []
    unresolved = 0
    for name, start, end, base in code_ranges(segs, secs):
        start = (start + 3) & ~3
        for pos in range(start, end - 3, 4):
            if struct.unpack_from("<I", data, pos)[0] != SVC0:
                continue
            nr = None
            for back in range(1, 16):
                p = pos - 4 * back
                if p < start:
                    break
                prev = struct.unpack_from("<I", data, p)[0]
                if is_branch(prev):
                    break
                imm = movz_x8_imm(prev)
                if imm is not None:
                    nr = imm
                    break
                if writes_x8(prev):
                    break
            if nr is None:
                unresolved += 1
                continue
            if nr not in allowed:
                struct.pack_into("<I", data, pos, MOVN_X0_ENOSYS)
                report.append(f"svc  {names.get(nr, nr)}({nr}) @ {hex(base + pos - start)} -> -ENOSYS")
    stub = find_plt_stub(data, secs, "syscall")
    if stub is not None:
        for name, start, end, base in code_ranges(segs, secs):
            for pos in range(start, end - 3, 4):
                ins = struct.unpack_from("<I", data, pos)[0]
                if (ins & 0xFC000000) != 0x94000000:
                    continue
                imm26 = ins & 0x3FFFFFF
                if imm26 & (1 << 25):
                    imm26 -= 1 << 26
                va = base + (pos - start)
                if va + imm26 * 4 != stub:
                    continue
                nr = None
                for back in range(1, 16):
                    prev = struct.unpack_from("<I", data, pos - 4 * back)[0]
                    if is_branch(prev):
                        break
                    if (prev & 0x1F) == 0:
                        if (prev & 0x7F800000) == 0x52800000 and ((prev >> 21) & 3) == 0:
                            nr = (prev >> 5) & 0xFFFF
                        break
                if nr is None:
                    report.append(f"WARN syscall() call with non-constant number @ {hex(va)} left unpatched")
                    continue
                if nr not in allowed:
                    struct.pack_into("<I", data, pos, MOVN_X0_MINUS1)
                    report.append(f"call syscall({names.get(nr, nr)}={nr}) @ {hex(va)} -> -1")
    open(path, "wb").write(data)
    return report, unresolved


def main():
    allowed = load_allowed(sys.argv[1])
    names = nr_names(sys.argv[2])
    total = 0
    for elf in sys.argv[3:]:
        report, unresolved = patch_file(elf, allowed, names)
        print(f"== {elf}: {len([r for r in report if not r.startswith('WARN')])} site(s) patched,"
              f" {unresolved} register-sourced svc site(s) left as-is")
        for r in report:
            print("   " + r)
        total += len(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
