extends Node3D
## The visible part of the light at night: moonbeams behind the windows and a
## soft halo around the lamps. The light on walls and floors itself is baked.
## Positions are in Blender coordinates: x, y (north), height.

const BEAM := preload("res://hotel/moonbeam.gdshader")
const GLOW := preload("res://hotel/lamp_glow.gdshader")
## Sheets of light behind one window.
const SHEETS := 3

## room: [floor height, direction of the moonlight, windows], and a window is
## [side of the room, wall position, middle, width, from height, to height].
const WINDOWS := {
	"lobby": [
		[0.0, Vector3(0.08, -0.80, -0.60), [["N", 10.9, 0.0, 3.0, 3.9, 6.9]]],
		[0.0, Vector3(-0.30, 0.80, -0.47), [["S", -15.0, -5.6, 2.0, 0.55, 3.3], ["S", -15.0, 5.6, 2.0, 0.55, 3.3]]],
	],
	"rest": [[0.0, Vector3(0.45, 0.72, -0.47), [
		["S", -15.0, -19.0, 1.7, 0.6, 3.2], ["S", -15.0, -15.5, 1.7, 0.6, 3.2], ["S", -15.0, -12.0, 1.7, 0.6, 3.2],
		["W", -22.0, -11.5, 1.7, 0.6, 3.2], ["W", -22.0, -6.5, 1.7, 0.6, 3.2], ["W", -22.0, -1.5, 1.7, 0.6, 3.2]]]],
	"kit": [[0.0, Vector3(0.50, -0.72, -0.47), [
		["W", -22.0, 7.0, 1.5, 1.25, 2.75], ["W", -22.0, 11.2, 1.5, 1.25, 2.75],
		["N", 15.0, -18.5, 1.5, 1.25, 2.75], ["N", 15.0, -12.5, 1.5, 1.25, 2.75]]]],
	"lib": [[0.0, Vector3(-0.50, -0.72, -0.47), [
		["N", 15.0, -5.5, 1.4, 0.8, 2.7], ["N", 15.0, 0.0, 1.4, 0.8, 2.7], ["N", 15.0, 5.5, 1.4, 0.8, 2.7],
		["E", 22.0, 6.3, 1.7, 0.6, 3.2], ["E", 22.0, 11.5, 1.7, 0.6, 3.2],
		["N", 15.0, 12.7, 1.7, 0.6, 3.2], ["N", 15.0, 18.5, 1.7, 0.6, 3.2]]]],
	"lounge": [[0.0, Vector3(-0.45, 0.72, -0.47), [
		["S", -15.0, 12.2, 1.7, 0.6, 3.2], ["S", -15.0, 15.7, 1.7, 0.6, 3.2], ["S", -15.0, 19.2, 1.7, 0.6, 3.2],
		["E", 22.0, -12.2, 1.7, 0.6, 3.2], ["E", 22.0, -1.2, 1.7, 0.6, 3.2]]]],
	"cor": [
		[4.4, Vector3(0.85, -0.12, -0.40), [["W", -22.0, 3.4, 1.5, 0.7, 2.6]]],
		[4.4, Vector3(-0.85, -0.12, -0.40), [["E", 22.0, 3.4, 1.5, 0.7, 2.6]]],
	],
	"r101": [[4.4, Vector3(0.45, 0.72, -0.47), [
		["S", -8.0, -19.0, 1.8, 0.55, 2.65], ["S", -8.0, -14.2, 1.8, 0.55, 2.65], ["W", -22.0, -3.5, 1.8, 0.55, 2.65]]]],
	"r103": [[4.4, Vector3(0.30, 0.80, -0.47), [
		["S", -8.0, 3.2, 1.8, 0.55, 2.65], ["S", -8.0, 7.8, 1.8, 0.55, 2.65]]]],
	"r106": [[4.4, Vector3(0.30, -0.80, -0.47), [
		["N", 15.0, -11.2, 1.7, 0.55, 2.65], ["N", 15.0, -7.0, 1.7, 0.55, 2.65]]]],
	"r107": [[4.4, Vector3(-0.50, -0.72, -0.47), [
		["N", 15.0, 11.0, 1.8, 0.55, 2.65], ["N", 15.0, 15.2, 1.8, 0.55, 2.65], ["N", 15.0, 19.4, 1.8, 0.55, 2.65],
		["E", 22.0, 10.5, 1.8, 0.55, 2.65]]]],
}

const WARM := Color(1.0, 0.62, 0.3)
const FIRE := Color(1.0, 0.36, 0.1)
## kind: [size of the halo in metres, colour]
const KINDS := {
	"wall": [1.1, WARM], "table": [1.0, WARM], "chandelier": [2.4, WARM], "ceiling": [1.5, WARM],
	"bulb": [1.2, WARM], "fire": [2.4, FIRE], "lantern": [2.2, WARM],
}
const LAMPS := {
	"lobby": {
		"wall": [[8.8, -10.8, 2.09], [8.8, 0.2, 2.09], [8.8, 3.2, 2.09], [-8.8, -10.8, 2.09], [-8.8, -1, 2.09], [-8.8, 3.4, 2.09], [-5.5, 4.8, 2.09], [5.35, 4.8, 2.09]],
		"table": [[-6.65, -0.5, 1.52], [-6.65, 2.95, 1.52], [8.72, -1.2, 1.23], [-8.72, -8.6, 1.23]],
		"chandelier": [[0, -10, 2.78], [0, -1.6, 2.78], [0, 7.4, 5.63]],
	},
	"rest": {
		"wall": [[-9.5, -13.6, 2.09], [-9.5, -8, 2.09], [-9.5, -2, 2.09], [-9.5, 1.6, 2.09], [-21.8, -14, 2.09], [-21.8, -9, 2.09], [-21.8, -4, 2.09], [-21.8, 1, 2.09], [-13, 2.8, 2.09], [-17, 2.8, 2.09]],
		"table": [[-11.75, 2.72, 1.23], [-18.3, 2.72, 1.23]],
		"chandelier": [[-17.4, -10.1, 2.73], [-17.4, -1.8, 2.73]],
	},
	"kit": {"ceiling": [[-19, 6.5, 3.18], [-12.6, 6.5, 3.18], [-19, 12.4, 3.18], [-12.6, 12.4, 3.18]]},
	"lib": {
		"wall": [[11.4, 14.8, 2.09], [16.9, 14.8, 2.09], [20.4, 14.8, 2.09], [21.8, 8.9, 2.09], [21.8, 13.8, 2.09]],
		"table": [[16.4, 10.6, 1.19]],
		"chandelier": [[15.8, 9.2, 2.73]],
		"ceiling": [[-6.5, 13.1, 2.98], [0, 13.1, 2.98], [6.5, 13.1, 2.98]],
	},
	"lounge": {
		"wall": [[9.5, -13.2, 2.09], [9.5, -1.6, 2.09], [9.5, 1.5, 2.09], [21.8, -9.2, 2.09], [21.8, -4.2, 2.09], [21.8, 1.2, 2.09], [20.6, 2.8, 2.09]],
		"table": [[12.75, -11.3, 1.92], [13.4, -11.3, 1.92], [14.05, -11.3, 1.92]],
		"chandelier": [[16.6, -3.4, 2.73]],
		"fire": [[21.5, -6.7, 0.45]],
	},
	"cor": {
		"wall": [[-19.8, 2, 6.49], [-11.2, 2, 6.49], [-2.6, 2, 6.49], [1.2, 2, 6.49], [7.6, 2, 6.49], [11.6, 2, 6.49], [18.6, 2, 6.49], [-15.6, 4.8, 6.49], [-6.2, 4.8, 6.49], [10.2, 4.8, 6.49], [16.2, 4.8, 6.49]],
		"table": [[-9.6, 2.02, 5.63], [16, 4.78, 5.63]],
		"ceiling": [[-16, 3.4, 7.18], [-6.7, 3.4, 7.18], [9.9, 3.4, 7.18], [16.6, 3.4, 7.18]],
	},
	"r101": {
		"wall": [[-16.2, 1.3, 6.49], [-21.8, -0.6, 6.49]], "table": [[-11.5, -2.1, 5.43], [-11.5, -4.7, 5.43]],
		"ceiling": [[-16.6, -3.2, 7.18]],
	},
	"r103": {
		"wall": [[6.6, 1.3, 6.49], [10.65, -2, 6.49]], "table": [[0.5, -4.7, 5.43], [0.5, -2.1, 5.43]],
		"ceiling": [[5.6, -3.2, 7.18]],
	},
	"r106": {
		"wall": [[-6.4, 5.5, 6.49], [-5.1, 11, 6.49]], "table": [[-13, 8.9, 5.43], [-13, 11.5, 5.43]],
		"ceiling": [[-8.6, 9.6, 7.18]],
	},
	"r107": {
		"wall": [[17, 5.5, 6.49], [20.6, 5.5, 6.49], [21.8, 13, 6.49]], "table": [[8.76, 9.3, 5.43], [8.76, 11.9, 5.43], [21.72, 6.9, 5.63]],
		"ceiling": [[12.6, 9.8, 7.18]], "chandelier": [[18.2, 9.6, 6.53]],
	},
	"base1": {"bulb": [[4, 1.2, -1.1], [10, 1.2, -1.1], [-3.6, 1.6, -1.1], [-3.6, -3, -1.1]]},
	"base2": {
		"bulb": [[15.6, -1, -1.1], [19, -4, -1.1], [3.4, -5.4, -1.1], [9.6, -5.4, -1.1], [6.4, -9.8, -1.1]],
		"fire": [[19.1, -0.6, -2.45]],
	},
	"out": {
		"lantern": [[0, -16.8, 2.38], [-5.6, -19.6, 2.48], [5.6, -19.6, 2.48], [3.7, -41.5, 2.48], [-10.2, -31, 2.48], [2, 20.5, 2.48], [27.5, 3.5, 2.48], [2.95, -46, 3.4]],
		"wall": [[-1.95, -15.59, 2.13], [1.95, -15.59, 2.13]],
	},
}


## Strength of the lamps for things that can be carried around.
const POWER := {"wall": 1.4, "table": 1.2, "chandelier": 5.5, "ceiling": 4.2, "bulb": 3.8, "fire": 3.2, "lantern": 3.0}
const LAMP_LIGHT := Vector3(1.0, 0.78, 0.56)
const FIRE_LIGHT := Vector3(1.0, 0.42, 0.14)
## Weak moonlight that is everywhere.
const NIGHT_LIGHT := Vector3(0.018, 0.028, 0.05)
## Outside: where the moon stands, its light, and the light of the open sky.
const MOON_FROM := Vector3(-0.26, 0.50, 0.82)
const MOON_LIGHT := Vector3(0.50, 0.65, 0.90)
const SKY_LIGHT := Vector3(0.05, 0.07, 0.12)

## [position, colour times strength] of every lamp.
var _lamps: Array[Array] = []


## Light that falls on a thing at this place, from the lamps nearby that are not
## behind a wall: [direction to the light, its colour, light from all around].
## Only call it while physics is processed.
func light_at(at: Vector3) -> Array[Vector3]:
	if _lamps.is_empty():
		for room: String in LAMPS:
			for kind: String in LAMPS[room]:
				for place: Array in LAMPS[room][kind]:
					_lamps.append([_to_godot(Vector3(place[0], place[1], place[2])),
							(FIRE_LIGHT if kind == "fire" else LAMP_LIGHT) * POWER[kind]])
	var space := get_world_3d().direct_space_state
	var player: CollisionObject3D = get_parent().player
	var towards := Vector3.ZERO
	var sum := Vector3.ZERO
	for lamp: Array in _lamps + [[get_node("../Lift").lamp_position(), LAMP_LIGHT * 2.0]]:
		var way: Vector3 = lamp[0] - at
		var share: Vector3 = lamp[1] / (way.length_squared() + 0.35)
		if share.x < 0.012:
			continue
		# Stops a little before the lamp, which may be inside its own model.
		var end := at + way * maxf(1.0 - 0.4 / way.length(), 0.0)
		var ray := PhysicsRayQueryParameters3D.create(at, end, 1, [player.get_rid()] if player != null else [])
		if space.intersect_ray(ray).is_empty():
			sum += share
			towards += way.normalized() * share.x
	var around := NIGHT_LIGHT
	if absf(at.x) > 22.2 or absf(at.z) > 15.2:
		around = SKY_LIGHT
		var ray := PhysicsRayQueryParameters3D.create(at, at + MOON_FROM.normalized() * 40.0, 1, [player.get_rid()] if player != null else [])
		if space.intersect_ray(ray).is_empty():
			sum += MOON_LIGHT
			towards += MOON_FROM.normalized() * MOON_LIGHT.x
	if towards.length() < 0.001:
		towards = Vector3.UP
	return [towards.normalized(), sum, sum * 0.28 + around]


## Everything becomes a child of its room, so it is hidden together with it.
func build(rooms: Dictionary) -> void:
	var beam := ShaderMaterial.new()
	beam.shader = BEAM
	var glow := ShaderMaterial.new()
	glow.shader = GLOW
	for room: String in rooms:
		if WINDOWS.has(room):
			_attach(rooms[room], _beams(WINDOWS[room]), beam)
		if LAMPS.has(room):
			var halos := MultiMeshInstance3D.new()
			halos.multimesh = _halos(LAMPS[room])
			halos.material_override = glow
			halos.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			rooms[room].add_child(halos)
			halos.global_transform = Transform3D.IDENTITY


func _attach(room: Node3D, mesh: Mesh, material: Material) -> void:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	room.add_child(node)
	node.global_transform = Transform3D.IDENTITY


func _beams(groups: Array) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for group: Array in groups:
		var ground: float = group[0]
		var way: Vector3 = group[1].normalized()
		for window: Array in group[2]:
			var middle := Vector3(window[2], window[1], ground)
			var wide := Vector3(window[3] * 0.5, 0, 0)
			if window[0] in ["W", "E"]:
				middle = Vector3(window[1], window[2], ground)
				wide = Vector3(0, window[3] * 0.5, 0)
			var bottom: float = window[4]
			var top: float = window[5]
			for i in SHEETS:
				# Upright sheets, seen from the side, and lying ones, seen from the front.
				var share := (i + 0.5) / SHEETS
				var foot := middle + wide * (share * 2.0 - 1.0) * 0.9 + Vector3(0, 0, bottom)
				_sheet(tool, foot, foot + Vector3(0, 0, top - bottom), way, bottom / -way.z, top / -way.z, top / -way.z)
				var height := lerpf(bottom, top, share)
				var side := middle + Vector3(0, 0, height)
				_sheet(tool, side - wide, side + wide, way, height / -way.z, height / -way.z, top / -way.z)
	return tool.commit()


## One sheet from the window along the light until it reaches the floor.
func _sheet(tool: SurfaceTool, a: Vector3, b: Vector3, way: Vector3, far_a: float, far_b: float, whole: float) -> void:
	var points := [a, b, b + way * far_b, a + way * far_a]
	var uvs := [Vector2(0, 0), Vector2(0, 1), Vector2(far_b, 1), Vector2(far_a, 0)]
	for k: int in [0, 1, 2, 0, 2, 3]:
		tool.set_uv(uvs[k])
		tool.set_uv2(Vector2(whole, 0))
		tool.add_vertex(_to_godot(points[k]))


func _halos(lamps: Dictionary) -> MultiMesh:
	var all := []
	for kind: String in lamps:
		for at: Array in lamps[kind]:
			all.append([_to_godot(Vector3(at[0], at[1], at[2])), KINDS[kind][0], KINDS[kind][1]])
	var result := MultiMesh.new()
	result.transform_format = MultiMesh.TRANSFORM_3D
	result.use_colors = true
	result.mesh = QuadMesh.new()
	result.instance_count = all.size()
	for i in all.size():
		result.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * all[i][1]), all[i][0]))
		result.set_instance_color(i, all[i][2])
	return result


func _to_godot(at: Vector3) -> Vector3:
	return Vector3(at.x, at.z, -at.y)

