@tool
extends Node3D
## Gives every surface of the hotel its photo texture and baked light, and
## hides the rooms that cannot be seen from where the player is.
## Photo textures: polyhaven.com (CC0).

const SURFACE := preload("res://hotel/surfaces.gdshader")
const PACKED_PHOTOS := "res://hotel/model/photos.res"
const SEEN := "res://hotel/model/seen.res"
const PHOTOS := "res://hotel/textures/%s.jpg"
const LIGHTS := "res://hotel/light_night/%s.png"

## Average colour of every photo (linear), needed to reach an exact colour.
const AVERAGE := {
	"brown_leather": Vector3(0.083, 0.027, 0.006), "concrete_floor_worn_001": Vector3(0.093, 0.094, 0.089),
	"dark_wood": Vector3(0.114, 0.026, 0.009), "dirty_carpet": Vector3(0.040, 0.032, 0.021),
	"fabric_pattern_07": Vector3(0.342, 0.145, 0.123), "floor_tiles_06": Vector3(0.203, 0.168, 0.154),
	"floral_jacquard": Vector3(0.054, 0.053, 0.060), "herringbone_parquet": Vector3(0.295, 0.164, 0.076),
	"interior_tiles": Vector3(0.411, 0.320, 0.238), "long_white_tiles": Vector3(0.618, 0.577, 0.484),
	"marble_01": Vector3(0.446, 0.340, 0.196), "painted_plaster_wall": Vector3(0.406, 0.365, 0.349),
	"plastered_wall_04": Vector3(0.266, 0.256, 0.245), "plywood": Vector3(0.215, 0.124, 0.056),
	"quatrefoil_jacquard_fabric": Vector3(0.292, 0.001, 0.015), "red_brick": Vector3(0.273, 0.138, 0.087),
	"rusty_metal_02": Vector3(0.410, 0.287, 0.137), "terlenka": Vector3(0.560, 0.428, 0.318),
	"wood_floor_worn": Vector3(0.254, 0.100, 0.029), "wood_table_001": Vector3(0.052, 0.011, 0.003),
	"damaged_plaster": Vector3(0.299, 0.231, 0.175), "large_sandstone_blocks_01": Vector3(0.297, 0.242, 0.147),
	"roof_slates_03": Vector3(0.168, 0.162, 0.142), "stone_wall_04": Vector3(0.172, 0.149, 0.129),
	"mossy_cobblestone": Vector3(0.201, 0.159, 0.091), "bark_brown_02": Vector3(0.125, 0.103, 0.062),
	"concrete_moss": Vector3(0.098, 0.096, 0.013),
}

## name: [photo, metres per repeat, average colour of the surface (linear), extra settings]
## "recolor" 0 keeps the colours inside the photo, 1 uses only its pattern.
const MATERIALS := {
	"marble_floor": ["floor_tiles_06", 3.0, Vector3(0.27, 0.235, 0.20), {"polish": 0.35}],
	"parquet": ["herringbone_parquet", 3.0, Vector3(0.17, 0.092, 0.048), {"recolor": 0.2, "polish": 0.2}],
	"planks": ["wood_floor_worn", 2.0, Vector3(0.15, 0.086, 0.048), {"recolor": 0.4, "polish": 0.1}],
	"carpet_red": ["dirty_carpet", 1.6, Vector3(0.105, 0.024, 0.022), {"recolor": 1.0}],
	"carpet_pattern": ["fabric_pattern_07", 1.8, Vector3(0.15, 0.065, 0.045), {"recolor": 0.2}],
	"rug": ["fabric_pattern_07", 1.2, Vector3(0.13, 0.05, 0.04), {"recolor": 0.2}],
	"wallpaper_red": ["floral_jacquard", 0.9, Vector3(0.15, 0.058, 0.048), {"recolor": 1.0}],
	"wallpaper_gold": ["floral_jacquard", 0.9, Vector3(0.28, 0.235, 0.155), {"recolor": 1.0}],
	"wallpaper_green": ["floral_jacquard", 0.9, Vector3(0.095, 0.125, 0.082), {"recolor": 1.0}],
	"wallpaper_blue": ["floral_jacquard", 0.9, Vector3(0.12, 0.155, 0.185), {"recolor": 1.0}],
	"plaster": ["painted_plaster_wall", 2.5, Vector3(0.48, 0.44, 0.38), {}],
	"plaster_old": ["plastered_wall_04", 2.2, Vector3(0.40, 0.37, 0.32), {}],
	"wood_dark": ["dark_wood", 1.8, Vector3(0.082, 0.042, 0.024), {"recolor": 0.6, "polish": 0.12}],
	"wood_mid": ["wood_table_001", 1.4, Vector3(0.17, 0.085, 0.043), {"recolor": 0.5, "turn_photo": true, "polish": 0.12}],
	"wood_light": ["plywood", 1.4, Vector3(0.33, 0.215, 0.125), {}],
	"leather": ["brown_leather", 0.7, Vector3(0.105, 0.046, 0.024), {"recolor": 0.4, "polish": 0.16}],
	"velvet_green": ["terlenka", 0.5, Vector3(0.035, 0.085, 0.058), {"recolor": 1.0, "polish": 0.12}],
	"velvet_red": ["terlenka", 0.5, Vector3(0.17, 0.022, 0.024), {"recolor": 1.0, "polish": 0.12}],
	"linen": ["terlenka", 0.6, Vector3(0.58, 0.54, 0.47), {"recolor": 1.0}],
	"blanket": ["quatrefoil_jacquard_fabric", 0.8, Vector3(0.16, 0.028, 0.026), {"recolor": 1.0}],
	"curtain": ["quatrefoil_jacquard_fabric", 0.7, Vector3(0.14, 0.024, 0.022), {"recolor": 1.0}],
	"lace": ["terlenka", 0.5, Vector3(0.70, 0.67, 0.60), {"recolor": 1.0}],
	"marble_top": ["marble_01", 1.5, Vector3(0.55, 0.51, 0.45), {"polish": 0.2}],
	"marble_black": ["marble_01", 1.5, Vector3(0.04, 0.04, 0.045), {"recolor": 1.0, "polish": 0.25}],
	"brass": ["plastered_wall_04", 0.7, Vector3(0.50, 0.33, 0.125), {"recolor": 1.0, "metal": 1.0}],
	"gold": ["plastered_wall_04", 0.7, Vector3(0.44, 0.29, 0.11), {"recolor": 1.0, "metal": 1.0}],
	"iron": ["plastered_wall_04", 0.9, Vector3(0.06, 0.06, 0.064), {"recolor": 1.0, "metal": 0.7}],
	"steel": ["plastered_wall_04", 1.2, Vector3(0.36, 0.37, 0.38), {"recolor": 1.0, "metal": 0.9}],
	"rust": ["rusty_metal_02", 1.0, Vector3(0.24, 0.13, 0.07), {"recolor": 0.2}],
	"tile_white": ["long_white_tiles", 1.3, Vector3(0.52, 0.50, 0.44), {"turn_photo": true, "polish": 0.2}],
	"tile_floor": ["interior_tiles", 1.9, Vector3(0.30, 0.265, 0.21), {"polish": 0.15}],
	"enamel": ["painted_plaster_wall", 3.0, Vector3(0.62, 0.60, 0.54), {"recolor": 1.0, "polish": 0.2}],
	"concrete_floor": ["concrete_floor_worn_001", 2.0, Vector3(0.18, 0.175, 0.16), {}],
	"concrete_wall": ["plastered_wall_04", 2.4, Vector3(0.27, 0.265, 0.245), {}],
	"brick": ["red_brick", 1.4, Vector3(0.23, 0.125, 0.085), {}],
	"mirror": ["plastered_wall_04", 3.0, Vector3(0.36, 0.38, 0.40), {"recolor": 1.0, "metal": 1.0}],
	"glass_shade": ["", 1.0, Vector3(0.95, 0.72, 0.45), {"glow": 1.1}],
	"bulb": ["", 1.0, Vector3(1.0, 0.8, 0.5), {"glow": 3.5}],
	"embers": ["rusty_metal_02", 0.25, Vector3(0.95, 0.16, 0.03), {"glow": 1.6}],
	"books_a": ["brown_leather", 0.5, Vector3(0.15, 0.042, 0.032), {"recolor": 1.0}],
	"books_b": ["brown_leather", 0.5, Vector3(0.042, 0.066, 0.09), {"recolor": 1.0}],
	"books_c": ["brown_leather", 0.5, Vector3(0.18, 0.125, 0.055), {"recolor": 1.0}],
	"paper": ["terlenka", 0.7, Vector3(0.62, 0.56, 0.44), {"recolor": 1.0}],
	"leaf": ["terlenka", 0.3, Vector3(0.045, 0.095, 0.03), {"recolor": 1.0}],
	"soil": ["dirty_carpet", 0.6, Vector3(0.05, 0.035, 0.025), {"recolor": 1.0}],
	"terracotta": ["plastered_wall_04", 0.8, Vector3(0.32, 0.14, 0.08), {"recolor": 1.0}],
	"black": ["", 1.0, Vector3(0.012, 0.012, 0.013), {}],
	"felt_green": ["terlenka", 0.4, Vector3(0.025, 0.105, 0.048), {"recolor": 1.0}],
	"cardboard": ["plywood", 1.8, Vector3(0.32, 0.215, 0.13), {"recolor": 0.6}],
	"canvas_dark": ["rusty_metal_02", 1.1, Vector3(0.09, 0.074, 0.05), {"recolor": 0.6}],
	"white_paint": ["painted_plaster_wall", 1.6, Vector3(0.54, 0.50, 0.43), {"recolor": 1.0}],
	# Outside
	"x_stone": ["large_sandstone_blocks_01", 2.6, Vector3(0.255, 0.225, 0.165), {"recolor": 0.3}],
	"x_plain": ["concrete_moss", 1.5, Vector3(0.165, 0.160, 0.130), {"recolor": 0.6}],
	"x_plaster": ["damaged_plaster", 3.7, Vector3(0.285, 0.225, 0.175), {"recolor": 0.2}],
	"x_slate": ["roof_slates_03", 3.2, Vector3(0.105, 0.105, 0.108), {"recolor": 0.4, "photo_shift": Vector2(0.0, 0.656)}],
	"x_wall": ["stone_wall_04", 2.6, Vector3(0.155, 0.137, 0.120), {}],
	"x_cobble": ["mossy_cobblestone", 2.2, Vector3(0.165, 0.140, 0.098), {"recolor": 0.2, "polish": 0.25}],
	"x_bark": ["bark_brown_02", 0.8, Vector3(0.115, 0.092, 0.06), {}],
	"x_iron": ["rusty_metal_02", 1.0, Vector3(0.030, 0.029, 0.029), {"recolor": 0.7}],
	"x_wood": ["wood_floor_worn", 1.6, Vector3(0.095, 0.092, 0.080), {"recolor": 0.75}],
	"x_lamp": ["", 1.0, Vector3(1.0, 0.68, 0.36), {"glow": 2.0}],
}

## Areas in metres: [part of the building, x from, x to, z from, z to, height from, height to]
const AREAS := [
	["lift", 5.8, 8.2, -7.6, -5.2, -4.5, 8.0],
	["lobby", -9.2, 9.2, -5.2, 15.2, -0.5, 4.2],
	["stairs", -4.7, 4.7, -11.0, -5.2, -0.5, 7.7],
	["rest", -22.2, -9.2, -3.2, 15.2, -0.5, 4.2],
	["kit", -22.2, -9.2, -15.2, -3.2, -0.5, 4.2],
	["lib", -9.2, 22.2, -15.2, -3.2, -0.5, 4.2],
	["lounge", 9.2, 22.2, -3.2, 15.2, -0.5, 4.2],
	["cor", -22.2, 22.2, -5.2, -1.7, 4.2, 8.0],
	["r101", -22.2, -11.0, -1.7, 8.2, 4.2, 8.0],
	["r103", 0.0, 11.0, -1.7, 8.2, 4.2, 8.0],
	["r106", -13.5, -4.7, -15.2, -5.2, 4.2, 8.0],
	["r107", 8.3, 22.2, -15.2, -5.2, 4.2, 8.0],
	["base", -8.2, 22.2, -5.2, 11.2, -4.5, -0.4],
	["out", -60.0, 60.0, -60.0, 60.0, -1.5, 4.2],
]
const SEEN_FROM := {
	"lobby": ["lobby", "rest", "lounge", "base1", "out"],
	"stairs": ["lobby", "cor", "rest", "lounge", "r103", "r106", "out"],
	"rest": ["rest", "lobby", "kit", "lounge", "out"],
	"kit": ["kit", "rest", "lib", "out"],
	"lib": ["lib", "kit", "lounge", "lobby", "out"],
	"lounge": ["lounge", "lobby", "lib", "rest", "out"],
	"lift": ["base1", "lobby", "cor", "base2", "r103"],
	"cor": ["cor", "lobby", "r101", "r103", "r106", "r107", "base1", "out"],
	"r101": ["r101", "cor", "r106", "out"],
	"r103": ["r103", "cor", "lobby", "out"],
	"r106": ["r106", "cor", "r101", "out"],
	"r107": ["r107", "cor", "r103", "out"],
	"base": ["base1", "base2"],
	# The rooms are only seen while the front door is open.
	"out": ["out", "lobby", "rest", "lounge"],
}
## From these areas the big window to the north is seen, or only windows there.
## The whole sky turns, so that the moon stands where its light comes from.
const MOON_IN_NORTH := ["stairs", "kit", "lib", "r106", "r107"]
const SKY_NORTH := 2.734

## Metres of the places for which it is known what can be seen, outside twice as much.
const CELL := 2.0

## The hidden rooms follow this node. Without it everything is shown.
@export var player: Node3D

## All photos of the surfaces, as the layers of one picture (tools/pack.gd).
static var _photos: Texture2DArray

var _parts := {}
var _area := ""
var _made := {}
## Which pieces of the building can be seen from where (tools/look_around.gd).
var _seen: Dictionary = {}
var _pieces: Array[GeometryInstance3D] = []
var _cell := Vector3i(999, 0, 0)


func _ready() -> void:
	$Outside.build(dress)
	_parts["out"] = $Outside
	for node in $Model.get_children():
		if node.name.begins_with("Z_"):
			for piece: MeshInstance3D in node.get_children():
				dress(piece, node.name)
			_parts[String(node.name).trim_prefix("Z_")] = node
		elif node.name.begins_with("Lift_"):
			dress(node, node.name)
	# Floors, walls and stairs are thin sheets: make them solid from both sides.
	for body in find_children("*", "CollisionShape3D", true, false):
		if body.shape is ConcavePolygonShape3D:
			body.shape.backface_collision = true
	$Doors.build(dress, player)
	if player != null and not Engine.is_editor_hint():
		$NightLights.build(_parts)
		$Lift.setup($Model/Lift_Cabin, $Model/Lift_Panel, player)
		$Doors.changed.connect(_show_rooms)
		$Hiding.build(dress, _parts, player)
		_pieces = pieces()
		if ResourceLoader.exists(SEEN) and load(SEEN).get_meta("names", 0) == names_of(_pieces):
			_seen = load(SEEN).get_meta("seen")
		$Mission.setup(self)


## Puts the photos and the baked light on a mesh that was packed by tools/pack.gd.
func dress(node: MeshInstance3D, light_name: String) -> void:
	for i in node.mesh.get_surface_count():
		node.set_surface_override_material(i, _packed(node.mesh.surface_get_name(i), light_name))


## kind: "plain" or "polish", how the surface is drawn.
func _packed(kind: String, light_name: String) -> ShaderMaterial:
	var key := kind + "/" + light_name
	if _made.has(key):
		return _made[key]
	if _photos == null:
		_photos = Texture2DArray.new()
		_photos.create_from_images(load(PACKED_PHOTOS).get_meta("images"))
	var result := ShaderMaterial.new()
	result.shader = SURFACE
	result.set_shader_parameter("photos", _photos)
	result.set_shader_parameter("polished", 1.0 if kind == "polish" else 0.0)
	result.set_shader_parameter("baked_light", load(LIGHTS % light_name))
	if light_name.ends_with("_closed"):
		result.set_shader_parameter("baked_open", load(LIGHTS % light_name.replace("_closed", "_open")))
	if light_name.begins_with("Z_out"):
		# Outside the moonlight is not held back, there it is the main light.
		result.set_shader_parameter("moon_dull", 0.25)
		result.set_shader_parameter("light_strength", 5.0)
		result.set_shader_parameter("lamp_limit", 1.0)
		result.set_shader_parameter("extra_light", Vector3(0.026, 0.037, 0.060))
		result.set_shader_parameter("night_air", Vector3(0.0045, 0.0075, 0.0145))
		result.set_shader_parameter("air_density", 0.015)
	_made[key] = result
	return result


## The numbers of one surface alone, for the blanket of the bed (wake_up.gd).
func look_of(surface: String, light_name: String) -> Dictionary:
	var info: Array = MATERIALS[surface]
	var settings: Dictionary = info[3]
	var average: Vector3 = AVERAGE[info[0]]
	var gray := Vector3.ONE * average.dot(Vector3(0.3, 0.59, 0.11))
	return {"photo": load(PHOTOS % info[0]), "baked_light": load(LIGHTS % light_name), "photo_size": info[1],
			"tint": info[2] / average.lerp(gray, settings.get("recolor", 0.0)), "recolor": settings.get("recolor", 0.0)}


func _process(_delta: float) -> void:
	if player == null or Engine.is_editor_hint():
		return
	var at := player.global_position
	_turn_sky()
	var area := area_at(at)
	if area != "" and area != _area:
		_area = area
		_show_rooms()
	_show_pieces()


## The part of the building around a place, see AREAS.
func area_at(at: Vector3) -> String:
	for area: Array in AREAS:
		if at.x >= area[1] and at.x <= area[2] and at.z >= area[3] and at.z <= area[4] \
				and at.y >= area[5] and at.y <= area[6]:
			return area[0]
	return ""


## False when somebody at this place is surely hidden by walls. Then his
## movements do not have to be calculated.
func may_see(at: Vector3) -> bool:
	var area := area_at(at)
	if area == "" or area == "lift" or area == _area:
		return true
	if area == "stairs":
		return _parts["lobby"].visible or _parts["cor"].visible
	return area != "base" and _area != "base" and _parts[area].visible


## A room behind a shut door does not have to be drawn either.
func _show_rooms() -> void:
	if _area == "":
		return
	for part: String in _parts:
		_parts[part].visible = part in SEEN_FROM[_area] and not $Doors.hides(_area, part)
	$Outside.show_from(_area)
	$Doors.show_with(_parts)


## Everything of the building that never moves, always in the same order.
func pieces() -> Array[GeometryInstance3D]:
	var all: Array[GeometryInstance3D] = [$Sky]
	for frame: Node in [$Model, $Outside]:
		for node: MeshInstance3D in frame.find_children("*", "MeshInstance3D", true, false):
			for start: String in ["P_", "Own", "Ward_", "Shed_"]:
				if node.name.begins_with(start):
					all.append(node)
	return all


## Other things that are only seen together with the pieces around them: [node, numbers
## of the pieces]
var _followers: Array[Array] = []


## at: a place in the world next to some pieces of the same part of the building.
func show_with_pieces(node: Node3D, part: String, at: Vector3) -> void:
	var near: Array[int] = []
	for i in _pieces.size():
		var piece := _pieces[i]
		if _parts["out"].piece(part).is_ancestor_of(piece) and (piece.global_transform * piece.get_aabb()).grow(3.0).has_point(at):
			near.append(i)
	_followers.append([node, near])


## Tells whether the list is still the one that seen.res was made for.
func names_of(list: Array[GeometryInstance3D]) -> int:
	var names := PackedStringArray()
	for node in list:
		names.append(node.name)
	return "/".join(names).hash()


## Of the rooms that are shown, only those pieces are drawn that can be seen from
## where his head is. This was found out before, for every place he can be at.
func _show_pieces() -> void:
	var cell := cell_at(player.get_node("Head/Camera3D").global_position)
	if cell == _cell or _seen.is_empty():
		return
	_cell = cell
	var seen: PackedByteArray = _seen.get(cell, PackedByteArray())
	for i in _pieces.size():
		_pieces[i].layers = 1 if seen.is_empty() or seen[i >> 3] & (1 << (i & 7)) != 0 else 0
	for follower: Array in _followers:
		follower[0].visible = follower[1].any(func(i: int) -> bool: return _pieces[i].layers == 1)


static func cell_at(head: Vector3) -> Vector3i:
	var size := CELL if absf(head.x) < 22.3 and absf(head.z) < 15.3 else CELL * 2.0
	return Vector3i(floori(head.x / size), (1 if head.y > 3.0 else (-1 if head.y < -1.0 else 0)) + (0 if size == CELL else 10), floori(head.z / size))


## The lobby has windows on both sides: there it depends on where the player looks.
func _turn_sky() -> void:
	var north := _area in MOON_IN_NORTH
	if _area == "lobby" or _area == "cor":
		north = -player.global_basis.z.z < 0.0
	var turn := Vector3(0.0, SKY_NORTH if north else 0.0, 0.0)
	if $Sky.rotation != turn:
		$Sky.rotation = turn
