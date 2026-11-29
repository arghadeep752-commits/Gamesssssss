#!/usr/bin/env python3
"""Download Debian bookworm arm64 packages (newest version across the
bookworm, bookworm-updates and bookworm-security suites), verify their
SHA256 against the Packages index (fetched over HTTPS), and unpack them.

Usage: fetch_debs.py <download-dir> <sysroot-dir> <package> [<package> ...]

Requires `dpkg` (for version comparison and `dpkg-deb -x`).
"""
import hashlib
import lzma
import os
import subprocess
import sys
import urllib.error
import urllib.request

SUITES = [
    ("https://deb.debian.org/debian", "bookworm"),
    ("https://deb.debian.org/debian", "bookworm-updates"),
    ("https://security.debian.org/debian-security", "bookworm-security"),
]
ARCH = "arm64"


def fetch(url, timeout=120):
    req = urllib.request.Request(url, headers={"User-Agent": "assetripper-android-ci"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err = e
        except Exception as e:  # network hiccup: retry
            err = e
        print(f"  retry {attempt + 1} for {url}: {err}", flush=True)
    raise SystemExit(f"failed to download {url}")


def parse_index(raw):
    pkgs = []
    for stanza in raw.decode("utf-8", "replace").split("\n\n"):
        fields = {}
        key = None
        for line in stanza.splitlines():
            if line.startswith((" ", "\t")) and key:
                fields[key] += "\n" + line.strip()
                continue
            if ":" in line:
                key, _, value = line.partition(":")
                fields[key.strip()] = value.strip()
        if "Package" in fields and "Filename" in fields:
            pkgs.append(fields)
    return pkgs


def newer(a, b):
    return subprocess.call(["dpkg", "--compare-versions", a, "gt", b]) == 0


def main():
    dl_dir, sysroot, wanted = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(dl_dir, exist_ok=True)
    os.makedirs(sysroot, exist_ok=True)
    best = {}
    for base, suite in SUITES:
        url = f"{base}/dists/{suite}/main/binary-{ARCH}/Packages.xz"
        raw = fetch(url)
        if raw is None:
            print(f"(no index at {url})")
            continue
        for p in parse_index(lzma.decompress(raw)):
            name = p["Package"]
            if name not in wanted:
                continue
            cur = best.get(name)
            if cur is None or newer(p["Version"], cur[0]["Version"]):
                best[name] = (p, base, suite)
    missing = [w for w in wanted if w not in best]
    if missing:
        raise SystemExit(f"packages not found: {missing}")
    for name in wanted:
        p, base, suite = best[name]
        url = f"{base}/{p['Filename']}"
        print(f"{name} {p['Version']} ({suite})", flush=True)
        data = fetch(url, timeout=300)
        if data is None:
            raise SystemExit(f"404 for {url}")
        digest = hashlib.sha256(data).hexdigest()
        if digest != p.get("SHA256"):
            raise SystemExit(f"SHA256 mismatch for {name}: {digest} != {p.get('SHA256')}")
        path = os.path.join(dl_dir, os.path.basename(p["Filename"]))
        with open(path, "wb") as f:
            f.write(data)
        subprocess.check_call(["dpkg-deb", "-x", path, sysroot])
    with open(os.path.join(dl_dir, "versions.txt"), "w") as f:
        for name in wanted:
            p, base, suite = best[name]
            f.write(f"{name} {p['Version']} {suite}\n")


if __name__ == "__main__":
    main()
