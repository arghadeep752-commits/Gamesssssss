#!/usr/bin/env python3
"""Compute Android's app seccomp allowlist (arm64) for several bionic versions.

Usage: android_policy.py <unistd.h> <out.txt> <name>=<bionic libc dir> ...
Writes the intersection (syscalls allowed on every listed version) as
"<nr> <name>" lines to out.txt and prints per-version differences.
"""
import os
import re
import sys


def nr_table(path):
    text = open(path).read()
    n3264 = {m.group(1): int(m.group(2)) for m in re.finditer(r"#define __NR3264_(\w+)\s+(\d+)", text)}
    t = {}
    for m in re.finditer(r"#define __NR_(\w+)\s+(\d+)", text):
        t[m.group(1)] = int(m.group(2))
    for m in re.finditer(r"#define __NR_(\w+)\s+__NR3264_(\w+)", text):
        if m.group(2) in n3264:
            t[m.group(1)] = n3264[m.group(2)]
    return t


def names(path, arch="arm64"):
    out = set()
    if not os.path.exists(path):
        return out
    for line in open(path).read().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "(" not in line:
            continue
        archs = line.rsplit(")", 1)[-1].strip().replace(" ", "").split(",")
        if not any(a in ("all", "lp64", arch) for a in archs):
            continue
        head = line.split("(", 1)[0].split()[-1]
        sc = head.split(":", 1)[1] if ":" in head else head.split("|")[0]
        for s in sc.split(","):
            out.add(s.strip())
    return out


def policy(d):
    base = names(f"{d}/SYSCALLS.TXT")
    allow, block = set(), set()
    for fn in os.listdir(d):
        u = fn.upper()
        if not u.startswith("SECCOMP_"):
            continue
        is_block = "BLACKLIST" in u or "BLOCKLIST" in u
        is_allow = "WHITELIST" in u or "ALLOWLIST" in u
        scope_ok = (u.endswith("_APP.TXT") or u.endswith("_COMMON.TXT")
                    or u in ("SECCOMP_WHITELIST.TXT", "SECCOMP_BLACKLIST.TXT"))
        if not scope_ok:
            continue
        if is_block:
            block |= names(f"{d}/{fn}")
        elif is_allow:
            allow |= names(f"{d}/{fn}")
    return (base - block) | allow


def main():
    nrs = nr_table(sys.argv[1])
    out = sys.argv[2]
    pols = {}
    for arg in sys.argv[3:]:
        name, d = arg.split("=", 1)
        pols[name] = {s for s in policy(d) if s in nrs}
        print(f"{name}: {len(pols[name])} allowed syscalls")
    inter = set.intersection(*pols.values())
    union = set.union(*pols.values())
    print("allowed on some but not all versions:")
    for s in sorted(union - inter, key=lambda x: nrs[x]):
        on = [n for n, p in pols.items() if s in p]
        print(f"   {s}({nrs[s]}): {', '.join(on)}")
    with open(out, "w") as f:
        f.write("# Syscalls (arm64) allowed by Android's app seccomp policy on ALL of: "
                + ", ".join(pols) + "\n")
        for s in sorted(inter, key=lambda x: nrs[x]):
            f.write(f"{nrs[s]} {s}\n")
    print(f"wrote {len(inter)} entries to {out}")


if __name__ == "__main__":
    main()
