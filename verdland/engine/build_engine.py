#!/usr/bin/env python3
"""Assemble Verdland's virtual machine engine for Android (arm64-v8a).

Downloads the pinned packages listed in engine.lock.json from the Termux
repository (QEMU, swtpm and the libraries they need, all built for Android's
bionic libc), verifies every SHA-256, and lays the result out the way Android
needs it inside an APK:

  app/src/main/jniLibs/arm64-v8a/lib*.so   executables and shared libraries
  app/src/main/assets/engine/keymaps/      QEMU's keyboard table
  app/src/main/assets/licenses/            the licence of every package in use

Android only unpacks files called lib*.so, so versioned names such as
"libz.so.1" are rewritten to names of the same length ("libz_1.so"). Because
the length never changes, the ELF files are patched in place and their
segment layout (and 16 KB page alignment) stays exactly as it was built.

Needs ANDROID_NDK_HOME, for the stand-ins of unused libraries.

Usage:
  build_engine.py                 build from the lock file
  build_engine.py --prune-lock    drop packages from the lock file that nothing needs
  build_engine.py --update-lock   resolve the newest versions, rewrite the lock
"""
import argparse
import gzip
import hashlib
import io
import json
import lzma
import os
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LOCK = HERE / "engine.lock.json"
CACHE = Path(os.environ.get("VERDLAND_ENGINE_CACHE", HERE / ".cache"))
JNI = ROOT / "app/src/main/jniLibs/arm64-v8a"
ASSETS = ROOT / "app/src/main/assets/engine"
LICENSES = ROOT / "app/src/main/assets/licenses"
REPO = "https://packages.termux.dev/apt/termux-main"
PREFIX = "data/data/com.termux/files/usr/"

# package -> {executable in the package: name inside the APK}
EXECUTABLES = {
    "qemu-system-aarch64-headless": {"bin/qemu-system-aarch64": "libverdland_vm.so"},
    "swtpm": {"bin/swtpm": "libverdland_tpm.so"},
}
DATA = {
    "qemu-common": {
        "share/qemu/keymaps/en-us": "keymaps/en-us",
    },
}
# QEMU is linked with these, but only uses them for features that Verdland never
# switches on (other sound outputs, SPICE, disks on web and SSH servers). Empty
# stand-ins with the same function names take their place.
UNUSED = {"libjack.so.0", "libjack.so", "libpulse.so", "libasound.so", "libspice-server.so", "libcurl.so", "libssh.so"}
# Files that the packages look for inside Termux. The name is relative here, so it is
# found in QEMU's working folder, where the app keeps the phone's current DNS servers.
PATCHES = {"lib/libslirp.so": [(b"/" + PREFIX.encode() + b"etc/resolv.conf\0", b"resolv.conf\0")]}
BUILT_ELSEWHERE = {"libverdland_deploy.so", "libverdland_link.so"}  # deploy/build.sh, link/build.sh
# Licence texts that the packages only link to.
LICENSE_TEXTS = "termux-licenses"
# The two packages that come without a licence note of their own.
LICENSE_IDS = {"qemu": "GPL-2.0", "libdw": "GPL-3.0"}
# Provided by Android itself.
SYSTEM_LIBS = {"libc.so", "libm.so", "libdl.so", "liblog.so", "libandroid.so", "libOpenSLES.so"}


def fetch(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def read_deb(blob):
    """Yield (path, TarInfo, data) for the files of a .deb."""
    assert blob[:8] == b"!<arch>\n", "not a .deb"
    pos = 8
    while pos < len(blob):
        name = blob[pos:pos + 16].decode().strip().rstrip("/")
        size = int(blob[pos + 48:pos + 58])
        body = blob[pos + 60:pos + 60 + size]
        pos += 60 + size + (size & 1)
        if name.startswith("data.tar"):
            if name.endswith(".xz"):
                body = lzma.decompress(body)
            elif name.endswith(".gz"):
                body = gzip.decompress(body)
            elif name.endswith(".zst"):
                body = subprocess.run(["zstd", "-dc"], input=body, check=True, stdout=subprocess.PIPE).stdout
            with tarfile.open(fileobj=io.BytesIO(body)) as tar:
                for m in tar:
                    path = m.name.lstrip("./")
                    if path.startswith(PREFIX):
                        data = tar.extractfile(m).read() if m.isfile() else None
                        yield path[len(PREFIX):], m, data


class Elf:
    """Just enough ELF64 parsing to read and patch the dynamic string table."""

    def __init__(self, data):
        self.b = bytearray(data)
        assert self.b[:5] == b"\x7fELF\x02", "not a 64-bit ELF file"
        phoff = struct.unpack_from("<Q", self.b, 32)[0]
        phentsize, phnum = struct.unpack_from("<HH", self.b, 54)
        self.loads, dyn = [], None
        for i in range(phnum):
            t, _, off, va, _, fsz, _, align = struct.unpack_from("<IIQQQQQQ", self.b, phoff + i * phentsize)
            if t == 1:
                self.loads.append((off, va, fsz, align))
            elif t == 2:
                dyn = (off, fsz)
        self.dyn = []
        for o in range(dyn[0], dyn[0] + dyn[1], 16):
            tag, val = struct.unpack_from("<QQ", self.b, o)
            if tag == 0:
                break
            self.dyn.append((tag, val))
        strtab = dict(self.dyn)[5]
        self.strsz = dict(self.dyn)[10]
        self.strtab = next(off + strtab - va for off, va, fsz, _ in self.loads if va <= strtab < va + fsz)

    def string(self, off):
        start = self.strtab + off
        return self.b[start:self.b.index(0, start)].decode()

    def strings(self, tag):
        return [self.string(v) for t, v in self.dyn if t == tag]

    needed = property(lambda s: s.strings(1))
    soname = property(lambda s: (s.strings(14) or [None])[0])

    def symbols(self):
        """(name, type, is defined) of every dynamic symbol."""
        tags = dict(self.dyn)
        start = next(off + tags[6] - va for off, va, fsz, _ in self.loads if va <= tags[6] < va + fsz)
        for o in range(start, self.strtab, 24):  # the string table follows the symbols or ends the scan
            name, info, _, shndx = struct.unpack_from("<IBBH", self.b, o)
            if name >= self.strsz or info & 15 > 10:
                break
            if name:
                yield self.string(name), info & 15, shndx != 0

    undefined = property(lambda s: {n for n, _, d in s.symbols() if not d})
    functions = property(lambda s: {n for n, t, d in s.symbols() if d and t in (2, 10)})

    def rename(self, old, new):
        assert len(old) == len(new), (old, new)
        end = self.strtab + self.strsz
        needle, pos, hits = old.encode() + b"\0", self.strtab, 0
        while (pos := self.b.find(needle, pos, end)) >= 0:
            # Only whole strings: never touch the tail of a longer one.
            if self.b[pos - 1] == 0:
                self.b[pos:pos + len(new)] = new.encode()
                hits += 1
            pos += len(needle)
        return hits

    def set_runpath_origin(self):
        for tag, val in self.dyn:
            if tag in (15, 29):
                start = self.strtab + val
                size = self.b.index(0, start) - start
                self.b[start:start + size] = b"$ORIGIN".ljust(size, b"\0")


def apk_name(lib):
    """libz.so.1 -> libz_1.so, libbz2.so.1.0 -> libbz2_1.0.so (same length)."""
    m = re.fullmatch(r"(lib.+)\.so\.([0-9.]+)", lib)
    return f"{m[1]}_{m[2]}.so" if m else lib


class Repo:
    def __init__(self):
        self.packages, name = {}, None
        for line in fetch(f"{REPO}/dists/stable/main/binary-aarch64/Packages").decode().splitlines():
            m = re.match(r"([A-Za-z0-9-]+): (.*)", line)
            if m and m[1] == "Package":
                name = m[2]
                self.packages[name] = {}
            elif m:
                self.packages[name][m[1]] = m[2]

    def closure(self, roots):
        seen, todo = {}, list(roots)
        while todo:
            n = todo.pop()
            if n in seen or n not in self.packages:
                continue
            p = self.packages[n]
            seen[n] = {"version": p["Version"], "file": p["Filename"], "sha256": p["SHA256"]}
            for d in p.get("Depends", "").split(","):
                todo.append(re.sub(r"\(.*?\)", "", d).split("|")[0].strip())
        return dict(sorted(seen.items()))


def package(name, entry):
    path = CACHE / f"{name}-{entry['sha256'][:16]}.deb"
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        print(f"  download {name} {entry['version']}", flush=True)
        path.write_bytes(fetch(f"{REPO}/{urllib.parse.quote(entry['file'])}"))
    blob = path.read_bytes()
    digest = hashlib.sha256(blob).hexdigest()
    if digest != entry["sha256"]:
        path.unlink()
        sys.exit(f"SHA-256 mismatch for {name}: expected {entry['sha256']}, got {digest}")
    return blob


def stand_in(soname, symbols):
    """A library that has the given functions, all doing nothing."""
    ndk = os.environ.get("ANDROID_NDK_HOME") or sys.exit("set ANDROID_NDK_HOME")
    clang = next(Path(ndk).glob("toolchains/llvm/prebuilt/*/bin/aarch64-linux-android28-clang"))
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp, "s.c"), Path(tmp, "s.so")
        src.write_text("".join(f"void *{n}(void) {{ return 0; }}\n" for n in sorted(symbols)))
        subprocess.run([clang, "-shared", "-Os", "-s", "-nostdlib", "-fno-builtin", "-w", f"-Wl,-soname,{soname}",
                        "-Wl,-z,max-page-size=16384", "-o", out, src], check=True)
        return out.read_bytes()


def write_licenses(lock, used, blobs):
    """The list that the app shows under About, with the full text of every licence."""
    shared, aliases = {}, {}
    for path, info, data in read_deb(blobs[LICENSE_TEXTS]):
        file = path.rsplit("/", 1)[-1]
        if data:
            shared[file] = data
        elif info.issym():
            aliases[file] = info.linkname.rsplit("/", 1)[-1]
    shared.update({a: shared[b] for a, b in aliases.items() if b in shared})
    texts, entries = {}, []
    for name in sorted(used):
        found = []
        for path, info, data in read_deb(blobs[name]):
            if not re.match(r"share/doc/[^/]+/(copyright|licen[cs]e|copying)", path, re.I):
                continue
            if info.issym():
                file = info.linkname.rsplit("/", 1)[1]
                if file in shared:
                    found.append((file.removesuffix(".txt"), file, shared[file]))
            elif data:
                file = f"{name}{'-' + str(len(found)) if found else ''}.txt"
                found.append(("its own licence", file, data))
        if not found:
            license_id = next((v for k, v in LICENSE_IDS.items() if name.startswith(k)), None)
            if license_id is None:
                sys.exit(f"{name} has no licence")
            found.append((license_id, f"{license_id}.txt", shared[f"{license_id}.txt"]))
        texts.update({file: data for _, file, data in found})
        entries.append({"name": name, "version": lock[name]["version"], "license": ", ".join(dict.fromkeys(f[0] for f in found)),
                        "files": [f[1] for f in found]})
    shutil.rmtree(LICENSES / "engine", ignore_errors=True)
    (LICENSES / "engine").mkdir(parents=True)
    for file, data in texts.items():
        (LICENSES / "engine" / file).write_bytes(data)
    (LICENSES / "engine.json").write_text(json.dumps(entries, indent=1) + "\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--update-lock", action="store_true")
    ap.add_argument("--prune-lock", action="store_true", help="drop packages that nothing needs any more")
    args = ap.parse_args()

    updating = args.update_lock or not LOCK.exists()
    lock = Repo().closure([*EXECUTABLES, *DATA, LICENSE_TEXTS]) if updating else json.loads(LOCK.read_text())["packages"]

    files, links, owner = {}, {}, {}
    with ThreadPoolExecutor(6) as pool:
        blobs = dict(zip(lock, pool.map(lambda item: package(*item), lock.items())))
    for name, blob in blobs.items():
        for path, info, data in read_deb(blob):
            if data is not None and (re.match(r"(bin/|share/qemu/|lib/([a-z]+/)?lib[^/]+$)", path)):
                files[path] = data
                owner[path] = name
            elif info.issym() and re.match(r"lib/lib[^/]+$", path):
                links[path] = os.path.normpath(os.path.join(os.path.dirname(path), info.linkname))

    def library(lib):
        for folder in ("lib", "lib/swtpm", "lib/pulseaudio"):  # the last two are private library folders
            path = f"{folder}/{lib}"
            while path in links:
                path = links[path]
            if path in files:
                return path
        return None

    # Start clean, but keep what other build steps put in the same folders.
    JNI.mkdir(parents=True, exist_ok=True)
    for old in JNI.glob("lib*.so"):
        if old.name not in BUILT_ELSEWHERE:
            old.unlink()

    out, used, todo, unused = {}, set(), [], {}
    for pkg, exes in EXECUTABLES.items():
        for src, dst in exes.items():
            todo.append((dst, src))
    while todo:
        dst, src = todo.pop()
        if dst in out:
            continue
        elf = Elf(files[src])
        used.add(owner[src])
        for lib in elf.needed:
            if lib in SYSTEM_LIBS:
                continue
            target = library(lib)
            if target is None:
                sys.exit(f"{src} needs {lib}, which no package provides")
            if apk_name(lib) != lib and not elf.rename(lib, apk_name(lib)):
                sys.exit(f"could not rename {lib} in {src}")
            if lib in UNUSED:
                unused.setdefault(apk_name(lib), (target, set()))[1].update(elf.undefined & Elf(files[target]).functions)
                continue
            todo.append((apk_name(lib), target))
        if elf.soname and apk_name(elf.soname) != elf.soname:
            elf.rename(elf.soname, apk_name(elf.soname))
        elf.set_runpath_origin()
        for old, new in PATCHES.get(src, []):
            if elf.b.count(old) != 1:
                sys.exit(f"{src}: expected {old!r} exactly once")
            elf.b = elf.b.replace(old, new.ljust(len(old), b"\0"))
        bad = [hex(a) for *_, a in elf.loads if a % 0x4000]
        if bad:
            print(f"  warning: {dst} is not 16 KB page aligned {bad}")
        out[dst] = bytes(elf.b)
    locked = {LICENSE_TEXTS}
    for name, (target, symbols) in unused.items():
        out[name] = stand_in(name, symbols)
        locked.add(owner[target])
    for name, blob in sorted(out.items()):
        (JNI / name).write_bytes(blob)
        (JNI / name).chmod(0o755)

    for pkg, items in DATA.items():
        used.add(pkg)
        for src, dst in items.items():
            (ASSETS / dst).parent.mkdir(parents=True, exist_ok=True)
            (ASSETS / dst).write_bytes(files[src])

    write_licenses(lock, used, blobs)

    if updating or args.prune_lock:
        LOCK.write_text(json.dumps({
            "repository": REPO,
            "note": "Sources and build recipes: https://github.com/termux/termux-packages",
            "packages": {k: v for k, v in lock.items() if k in used | locked},
        }, indent=2) + "\n")
    total = sum(map(len, out.values()))
    print(f"engine: {len(out)} ELF files, {total / 1e6:.1f} MB, from {len(used)} packages")


if __name__ == "__main__":
    main()
