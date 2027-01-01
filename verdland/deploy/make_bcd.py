#!/usr/bin/env python3
"""Generates the boot configuration store (BCD) for Verdland's disks.

Every Verdland disk has the same partition GUIDs (see deploy.c), so one small
store fits all of them. It holds the two standard objects that Windows needs to
start: the boot manager and one Windows loader entry.

Needs python3-hivex and an empty registry hive (images/minimal in hivex):
  make_bcd.py path/to/minimal ../app/src/main/assets/engine/BCD
"""
import shutil
import struct
import sys
import uuid

import hivex

DISK, ESP, WIN = (bytes.fromhex("44524556414c444e8000564d000000" + n) for n in ("00", "01", "03"))
BOOTMGR = "{9dea862c-5cdd-4e70-acc1-f32b344d4795}"
LOADER = "{56455244-4c41-4e44-8000-000000000011}"
SZ, BINARY, DWORD, MULTI_SZ = 1, 3, 4, 7


def partition(guid):
    """Device element: partition `guid` on the GPT disk DISK."""
    body = guid + struct.pack("<II", 0, 0) + DISK + bytes(16)
    return bytes(16) + struct.pack("<IIII", 6, 0, 16 + len(body), 0) + body


def text(s):
    return (s + "\0").encode("utf-16-le")


OBJECTS = {
    BOOTMGR: (0x10100002, {
        0x11000001: (BINARY, partition(ESP)),
        0x12000002: (SZ, text("\\EFI\\Microsoft\\Boot\\bootmgfw.efi")),
        0x12000004: (SZ, text("Windows Boot Manager")),
        0x23000003: (SZ, text(LOADER)),                      # default entry
        0x24000001: (MULTI_SZ, text(LOADER) + b"\0\0"),      # display order
        0x25000004: (BINARY, struct.pack("<Q", 0)),          # no menu wait
    }),
    LOADER: (0x10200003, {
        0x11000001: (BINARY, partition(WIN)),
        0x12000002: (SZ, text("\\Windows\\system32\\winload.efi")),
        0x12000004: (SZ, text("Windows")),
        0x21000001: (BINARY, partition(WIN)),                # OS device
        0x22000002: (SZ, text("\\Windows")),
        0x25000020: (BINARY, struct.pack("<Q", 0)),          # NX: opt in
        0x250000C2: (BINARY, struct.pack("<Q", 1)),          # standard boot menu
    }),
}


def main(minimal, out):
    shutil.copyfile(minimal, out)
    h = hivex.Hivex(out, write=True)
    root = h.root()
    for child in h.node_children(root):
        h.node_delete_child(child)

    def put(node, key, kind, value):
        h.node_set_value(node, {"key": key, "t": kind, "value": value})

    d = h.node_add_child(root, "Description")
    put(d, "KeyName", SZ, text("BCD00000000"))
    put(d, "System", DWORD, struct.pack("<I", 1))
    put(d, "TreatAsSystem", DWORD, struct.pack("<I", 1))
    objects = h.node_add_child(root, "Objects")
    for guid, (kind, elements) in OBJECTS.items():
        uuid.UUID(guid)
        o = h.node_add_child(objects, guid)
        put(h.node_add_child(o, "Description"), "Type", DWORD, struct.pack("<I", kind))
        e = h.node_add_child(o, "Elements")
        for number, (t, value) in sorted(elements.items()):
            put(h.node_add_child(e, f"{number:08x}"), "Element", t, value)
    h.commit(out)


if __name__ == "__main__":
    main(*sys.argv[1:])
