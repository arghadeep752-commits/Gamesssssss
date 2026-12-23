"""EVIL VLOGGER - Vikku's filming house as data. x east, y north, z up, metres. See DESIGN.md.

A piece's front faces (sin yaw, -cos yaw): 0 = south, 90 = east, 180 = north, -90 = west.
"""
import math

W, D = 12.0, 9.0
T_EXT, T_INT = 0.24, 0.14
H1 = STOREY = 3.0
CEIL = (2.8, 5.8)
DOOR_H, MAIN_DOOR_H, ARCH_H = 2.05, 2.1, 2.1
STAIR = {"x0": 4.27, "x1": 5.27, "y0": 3.6, "y1": 7.85, "risers": 17}

# name, floor, rect (wall centre lines), label, floor material, lower wall paint, upper wall paint
ROOMS = [
    ("hall",    0, (4.2, 0.0, 7.2, 9.0),  "Hall",         "red_oxide", "oil_green",  "distemper_cream"),
    ("props",   0, (0.0, 0.0, 4.2, 5.2),  "Prop Room",    "red_oxide", "oil_brown",  "distemper_cream"),
    ("store",   0, (0.0, 5.2, 4.2, 9.0),  "Store Room",   "cement",    "bare_plaster", "bare_plaster"),
    ("drawing", 0, (7.2, 0.0, 12.0, 5.0), "Drawing Room", "terrazzo",  "oil_green",  "distemper_cream"),
    ("kitchen", 0, (7.2, 5.0, 12.0, 9.0), "Kitchen",      "terrazzo",  "tile_white", "distemper_yellow"),
    ("landing", 1, (4.2, 0.0, 7.2, 9.0),  "Landing",      "red_oxide", "oil_green",  "distemper_cream"),
    ("bedroom", 1, (0.0, 0.0, 4.2, 5.4),  "Set Bedroom",  "terrazzo",  "oil_blue",   "distemper_blue"),
    ("bath",    1, (0.0, 5.4, 4.2, 9.0),  "Bathroom",     "tile_floor", "tile_white", "distemper_cream"),
    ("studio",  1, (7.2, 0.0, 12.0, 5.2), "Studio",       "terrazzo",  "oil_brown",  "distemper_cream"),
    ("edit",    1, (7.2, 5.2, 12.0, 9.0), "Edit Room",    "terrazzo",  "oil_blue",   "distemper_cream"),
]

# floor, axis, line, from, to, thickness, openings (from, to, bottom, top, kind, name)
WALLS = [
    (0, "x", 0.0, 0.0, W, T_EXT, [(5.7, 6.7, 0.0, MAIN_DOOR_H, "main", "door_main"), (1.2, 2.6, 0.95, 2.1, "window"), (8.7, 10.5, 0.95, 2.1, "window")]),
    (0, "y", W, 0.0, D, T_EXT, [(1.2, 2.6, 0.95, 2.1, "window"), (6.4, 7.2, 1.2, 2.1, "window")]),
    (0, "x", D, 0.0, W, T_EXT, [(9.2, 10.6, 1.2, 2.1, "window")]),
    (0, "y", 0.0, 0.0, D, T_EXT, [(2.6, 3.4, 1.7, 2.2, "window")]),
    (0, "y", 4.2, 0.0, D, T_INT, [(2.4, 3.3, 0.0, DOOR_H, "door", "door_props"), (8.0, 8.85, 0.0, DOOR_H, "door", "door_store")]),
    (0, "x", 5.2, 0.0, 4.2, T_INT, []),
    (0, "y", 7.2, 0.0, D, T_INT, [(1.0, 2.6, 0.0, ARCH_H, "arch"), (7.4, 8.4, 0.0, ARCH_H, "arch")]),
    (0, "x", 5.0, 7.2, W, T_INT, []),
    (1, "x", 0.0, 0.0, W, T_EXT, [(1.4, 2.8, 0.95, 2.1, "window"), (5.0, 6.4, 0.95, 2.1, "window")]),
    (1, "y", W, 0.0, D, T_EXT, [(6.4, 7.6, 0.95, 2.1, "window")]),
    (1, "x", D, 0.0, W, T_EXT, [(2.2, 2.9, 1.6, 2.2, "window")]),
    (1, "y", 0.0, 0.0, D, T_EXT, [(1.4, 2.6, 0.95, 2.1, "window")]),
    (1, "y", 4.2, 0.0, D, T_INT, [(2.5, 3.4, 0.0, DOOR_H, "door", "door_bedroom"), (8.0, 8.85, 0.0, DOOR_H, "door", "door_bath")]),
    (1, "x", 5.4, 0.0, 4.2, T_INT, []),
    (1, "y", 7.2, 0.0, D, T_INT, [(3.9, 4.8, 0.0, DOOR_H, "door", "door_studio"), (5.6, 6.5, 0.0, DOOR_H, "door", "door_edit")]),
    (1, "x", 5.2, 7.2, W, T_INT, []),
]
DOORS = {
    "door_main":    {"room": "hall",    "into": (0, 1),  "lock": "main",      "label": "Front Door"},
    "door_props":   {"room": "props",   "into": (-1, 0), "lock": None,        "label": "Prop Room"},
    "door_store":   {"room": "store",   "into": (-1, 0), "lock": "store_key", "label": "Store Room"},
    "door_bedroom": {"room": "bedroom", "into": (-1, 0), "lock": None,        "label": "Set Bedroom"},
    "door_bath":    {"room": "bath",    "into": (-1, 0), "lock": None,        "label": "Bathroom"},
    "door_studio":  {"room": "studio",  "into": (1, 0),  "lock": None,        "label": "Studio"},
    "door_edit":    {"room": "edit",    "into": (1, 0),  "lock": None,        "label": "Edit Room"},
}

# kind: width, depth, height, blocks walking
FOOT = {
    "pod_chair": (0.7, 0.7, 0.85, 1), "pod_table": (0.45, 0.45, 0.5, 1), "floor_lamp": (0.35, 0.35, 1.6, 1),
    "tripod_cam": (0.5, 0.5, 1.5, 1), "plastic_chairs": (0.55, 0.55, 1.2, 1), "plastic_chair": (0.5, 0.5, 0.82, 1),
    "boxes": (0.9, 0.6, 0.9, 1), "tv_stand": (1.0, 0.42, 1.0, 1), "counter": (3.6, 0.6, 0.86, 1), "fridge": (0.62, 0.65, 1.5, 1),
    "mukbang_table": (1.2, 0.7, 0.75, 1), "steel_shelf": (0.9, 0.35, 1.7, 1), "gas_cylinder": (0.32, 0.32, 0.62, 1),
    "shoe_rack": (0.8, 0.3, 0.6, 1), "almirah": (0.9, 0.5, 1.95, 1), "meter_box": (0.4, 0.12, 0.5, 0),
    "prop_case": (0.7, 0.5, 0.45, 1), "costume_rail": (1.5, 0.5, 1.6, 1), "banner_rolls": (0.4, 0.4, 1.6, 1),
    "mannequin": (0.45, 0.45, 1.75, 1), "work_table": (1.4, 0.6, 0.75, 1), "steel_rack": (1.6, 0.45, 1.8, 1),
    "sacks": (0.8, 0.6, 0.5, 1), "tool_shelf": (1.4, 0.4, 1.4, 1), "water_drum": (0.55, 0.55, 0.9, 1),
    "bed": (1.4, 2.0, 0.55, 1), "bedside": (0.4, 0.4, 0.5, 1), "study_table": (1.0, 0.55, 0.75, 1),
    "wrapped_mattress": (0.9, 0.25, 1.8, 1), "basin": (0.6, 0.45, 0.85, 1), "commode": (0.4, 0.66, 0.78, 1),
    "bucket": (0.35, 0.35, 0.35, 1), "washing_machine": (0.6, 0.6, 0.9, 1), "old_sofa": (1.5, 0.7, 0.8, 1),
    "green_screen": (2.6, 0.12, 2.3, 1), "softbox": (0.55, 0.55, 1.9, 1), "flight_case": (0.8, 0.5, 0.6, 1),
    "stool": (0.35, 0.35, 0.5, 1), "pc_desk": (1.6, 0.7, 0.75, 1), "office_chair": (0.55, 0.55, 1.0, 1),
    "polaroid_wall": (1.2, 0.03, 0.8, 0), "calendar": (0.3, 0.02, 0.45, 0), "file_cabinet": (0.45, 0.6, 1.1, 1),
    "floor_mattress": (0.9, 1.8, 0.15, 1),
}
U = H1
FURNITURE = [  # kind, x, y, z, yaw, room, part of the dressed corner
    ("shoe_rack", 6.97, 3.4, 0, -90, "hall", 0), ("almirah", 6.87, 5.6, 0, -90, "hall", 0), ("meter_box", 5.1, 0.18, 1.5, 180, "hall", 0),
    ("pod_chair", 10.1, 4.45, 0, 20, "drawing", 1), ("pod_chair", 11.4, 3.3, 0, -70, "drawing", 1), ("pod_table", 11.05, 4.1, 0, 0, "drawing", 1),
    ("floor_lamp", 11.6, 4.65, 0, 0, "drawing", 1), ("tripod_cam", 8.9, 2.7, 0, 126, "drawing", 0), ("plastic_chairs", 11.5, 0.5, 0, 0, "drawing", 0),
    ("boxes", 7.85, 0.5, 0, 180, "drawing", 0), ("tv_stand", 7.52, 4.1, 0, 90, "drawing", 0),
    ("counter", 9.95, 8.57, 0, 0, "kitchen", 0), ("fridge", 11.54, 7.75, 0, -90, "kitchen", 0), ("mukbang_table", 9.0, 6.2, 0, 90, "kitchen", 1),
    ("plastic_chair", 8.25, 6.2, 0, 90, "kitchen", 1), ("tripod_cam", 10.7, 6.2, 0, -90, "kitchen", 0),
    ("steel_shelf", 11.2, 5.26, 0, 180, "kitchen", 0), ("gas_cylinder", 7.85, 8.65, 0, 0, "kitchen", 0),
    ("prop_case", 0.4, 4.2, 0, 90, "props", 0), ("costume_rail", 2.1, 4.85, 0, 0, "props", 1), ("banner_rolls", 3.8, 4.85, 0, 0, "props", 0),
    ("mannequin", 0.95, 4.75, 0, 0, "props", 1), ("work_table", 0.45, 2.2, 0, 90, "props", 0), ("boxes", 3.5, 0.5, 0, 180, "props", 0),
    ("tripod_cam", 2.5, 1.3, 0, -168, "props", 0),
    ("steel_rack", 0.37, 7.0, 0, 90, "store", 0), ("sacks", 3.65, 5.65, 0, 180, "store", 0), ("tool_shelf", 2.0, 5.5, 0, 180, "store", 0),
    ("water_drum", 0.5, 8.5, 0, 0, "store", 0),
    ("old_sofa", 6.76, 1.4, U, -90, "landing", 0), ("tripod_cam", 5.6, 0.75, U, 180, "landing", 0),
    ("bed", 1.14, 4.5, U, 90, "bedroom", 1), ("bedside", 0.36, 3.5, U, 90, "bedroom", 1), ("almirah", 3.55, 5.06, U, 0, "bedroom", 0),
    ("tripod_cam", 3.0, 3.75, U, -104, "bedroom", 0), ("study_table", 3.4, 0.42, U, 180, "bedroom", 0), ("wrapped_mattress", 0.28, 0.65, U, 90, "bedroom", 0),
    ("basin", 0.36, 7.2, U, 90, "bath", 1), ("commode", 1.2, 5.82, U, 180, "bath", 0), ("bucket", 2.2, 5.75, U, 0, "bath", 0),
    ("washing_machine", 3.78, 6.6, U, -90, "bath", 0),
    ("green_screen", 11.0, 2.6, U, -90, "studio", 1), ("softbox", 10.2, 4.7, U, -40, "studio", 1), ("softbox", 10.2, 0.6, U, -140, "studio", 1),
    ("stool", 10.2, 2.6, U, -90, "studio", 1), ("tripod_cam", 8.5, 2.6, U, 90, "studio", 0), ("flight_case", 7.75, 0.45, U, 180, "studio", 0),
    ("pc_desk", 9.6, 8.5, U, 0, "edit", 0), ("office_chair", 9.6, 7.7, U, 180, "edit", 0), ("polaroid_wall", 11.86, 8.24, U + 1.2, -90, "edit", 0),
    ("calendar", 9.0, 5.29, U + 1.35, 180, "edit", 0), ("file_cabinet", 11.55, 5.55, U, -90, "edit", 0), ("almirah", 7.55, 8.35, U, 90, "edit", 0),
    ("floor_mattress", 11.35, 7.6, U, 0, "edit", 0),
]
# one spot per item is drawn at random each game: x, y, z, lies on
ITEMS = {
    "store_key": ("Store Key", [(11.2, 5.3, 1.05, "steel_shelf"), (7.5, 4.4, 0.55, "tv_stand"), (3.7, 0.45, U + 0.76, "study_table")]),
    "bolt_cutter": ("Bolt Cutter", [(0.4, 7.3, 0.95, "steel_rack"), (2.3, 5.5, 0.95, "tool_shelf")]),
    "grille_key": ("Grille Key", [(0.4, 4.2, 0.2, "prop_case")]),
    "polaroid_a": ("Polaroid", [(6.97, 3.3, 0.61, "shoe_rack"), (0.45, 1.8, 0.76, "work_table")]),
    "polaroid_b": ("Polaroid", [(9.0, 8.5, 0.87, "counter"), (11.05, 4.1, 0.51, "pod_table")]),
    "polaroid_c": ("Polaroid", [(3.78, 6.6, U + 0.91, "washing_machine"), (0.36, 3.5, U + 0.51, "bedside")]),
}
HIDES = ("almirah", "bed", "green_screen")
SPAWN = (2.3, 2.6, 1, 0.0)
VIKKU_START = (9.4, 7.3, 0)
PATROL = [(6.2, 1.8, 0), (6.0, 8.4, 0), (10.0, 1.6, 0), (9.9, 7.3, 0), (2.0, 3.2, 0),
          (6.0, 2.9, 1), (6.2, 8.4, 1), (2.2, 2.2, 1), (2.4, 7.6, 1), (9.2, 1.2, 1), (9.0, 6.6, 1)]


def floor_z(f):
    return 0.0 if f == 0 else H1


def corners(kind, x, y, yaw, grow=0.0):
    w, d = FOOT[kind][0] / 2 + grow, FOOT[kind][1] / 2 + grow
    a = math.radians(yaw)
    return [(x + sx * w * math.cos(a) - sy * d * math.sin(a), y + sx * w * math.sin(a) + sy * d * math.cos(a))
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

# one clear light per room, dark between them: kind, x, y, z, radius, power, colour, room
BULB, TUBE, LAMP, SCREEN = (1.0, 0.72, 0.42), (0.80, 0.93, 1.0), (1.0, 0.62, 0.32), (0.45, 0.65, 1.0)
LIGHTS = [
    ("bulb", 6.2, 4.6, 2.35, 0.04, 9, BULB, "hall"), ("bulb", 1.9, 2.7, 2.3, 0.04, 9, BULB, "props"),
    ("zero", 3.2, 7.2, 2.4, 0.03, 4.2, (1.0, 0.35, 0.2), "store"), ("lamp", 11.6, 4.65, 1.42, 0.1, 9, LAMP, "drawing"),
    ("tube", 8.6, 8.78, 2.3, 0.05, 12, TUBE, "kitchen"), ("tube", 6.98, 7.6, U + 2.3, 0.05, 9, TUBE, "landing"),
    ("fairy", 0.5, 4.5, U + 1.5, 0.12, 6, LAMP, "bedroom"), ("ring", 0.3, 7.2, U + 1.55, 0.12, 3.2, (1.0, 0.92, 0.82), "bath"),
    ("softbox", 10.0, 4.45, U + 1.75, 0.22, 4.5, (1.0, 0.93, 0.82), "studio"),
    ("screen", 9.6, 8.0, U + 1.25, 0.22, 5, SCREEN, "edit"),
]
