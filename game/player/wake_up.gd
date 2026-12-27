extends Node
## How the player wakes up: he lies in bed with his eyes shut, opens them, looks
## at the ceiling, lifts his head, sits up, swings his legs out of the bed and
## stands up beside it. Then he can walk.
##
## "bed" is a Marker3D where his eyes are while he lies there. Its blue arrow
## points away from his feet. He gets up on the side where the player stands in
## the scene, and in the end he looks where the player looks in the scene.

const EYELIDS := preload("res://player/eyelids.gdshader")
const COVER := preload("res://player/bed_cover.gdshader")

## From the hips to the eyes, and how far the eyes are in front of the back.
const TORSO := 0.74
const FACE := 0.06
## The hips lie this much lower than the eyes, because of the pillow.
const HIPS_BELOW := 0.30

## Every curve is a list of [second, value].
const LIDS := [[0.0, 0.0], [0.6, 0.0], [1.25, 0.30], [1.55, 0.27], [1.80, 0.0], [1.98, 0.0], [2.75, 1.0], [3.42, 1.0], [3.52, 0.05], [3.68, 1.0], [4.2, 1.25]]
## Up and down, degrees.
const PITCH := [[0.0, 66.0], [2.0, 64.0], [2.9, 52.0], [3.85, -5.0], [4.4, -9.0], [5.15, -23.0], [5.75, -17.0], [6.75, -25.0], [7.35, -20.0], [7.95, -26.0], [8.8, -4.0], [9.4, 0.0]]
## To the side where he gets up, degrees. The last value is where he looks at the end.
const YAW := [[0.0, 6.0], [1.5, 9.0], [2.7, -4.0], [3.6, 0.0], [4.6, 3.0], [5.35, -13.0], [5.9, -9.0], [6.95, 80.0], [7.6, 90.0], [8.2, 80.0], [9.2, INF]]
const ROLL := [[0.0, 8.0], [2.4, 5.0], [3.4, -2.0], [4.3, 6.0], [5.2, 0.0], [6.4, -4.0], [7.3, 0.0], [8.1, 3.0], [8.9, -0.6], [9.4, 0.0]]
## The upper body: 0 is flat, 90 upright, more is bent forward.
const BACK := [[0.0, 0.0], [2.9, 0.0], [3.7, 8.0], [4.3, 24.0], [5.1, 60.0], [5.55, 64.0], [6.9, 61.0], [7.5, 68.0], [8.1, 101.0], [8.8, 78.0], [9.4, 66.0]]
## His body turns out of the bed.
const TURN := [[5.75, 0.0], [6.4, 36.0], [7.1, 90.0]]
## The hips slide forward and to the edge of the bed, metres.
const FORWARD := [[4.0, 0.0], [5.2, -0.04], [5.8, -0.03], [7.1, 0.06]]
const OUTWARD := [[5.7, 0.0], [6.4, 0.14], [7.2, 0.37]]
## From sitting to standing.
const STAND := [[7.65, 0.0], [8.2, 0.33], [8.75, 0.80], [9.3, 1.0]]
## Knees under the blanket, metres, and how much of the legs is still there.
const KNEE := [[2.6, 0.0], [3.3, 0.03], [4.2, 0.015], [5.1, 0.09], [5.8, 0.13]]
const LEGS := [[5.75, 1.0], [6.35, 0.45], [6.7, 0.0]]
const FEET := [[0.0, 0.0], [2.2, 0.0], [2.8, 0.05], [3.6, -0.03], [4.4, 0.0]]
## His feet touch the floor.
const STEPS := [7.15, 8.05]
const END := 9.45

var _player: CharacterBody3D
var _head: Node3D
var _bed: Transform3D
## 1 when he gets up to his left, -1 to his right.
var _side := 1.0
var _last_yaw := 0.0
var _lids := ColorRect.new()
var _lids_material := ShaderMaterial.new()
var _cover: MeshInstance3D
var _cover_material: ShaderMaterial


func _ready() -> void:
	var screen := CanvasLayer.new()
	screen.layer = 4
	add_child(screen)
	_lids_material.shader = EYELIDS
	_lids.material = _lids_material
	_lids.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_lids.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lids.hide()
	screen.add_child(_lids)


## At once in bed with his eyes shut. The player already stands where he will
## get up to.
func lie_down(player: CharacterBody3D, bed: Node3D) -> void:
	_player = player
	_head = player.get_node("Head")
	_bed = bed.global_transform.orthonormalized()
	_side = 1.0 if (_bed.affine_inverse() * player.global_position).x < 0.0 else -1.0
	_last_yaw = rad_to_deg(angle_difference(_bed.basis.get_euler().y, player.global_rotation.y)) * _side
	_lids.show()
	_pose(0.0)


## Returns when he stands beside the bed. rooms: the model with all the beds.
func play(rooms: Node) -> void:
	if _cover == null:
		_make_cover(rooms)
	_player.global_position.y = _ground(_player.global_position)
	var time := 0.0
	var steps := STEPS.duplicate()
	while time < END:
		await get_tree().process_frame
		time += minf(get_process_delta_time(), 0.05)
		_pose(time)
		if not steps.is_empty() and time >= steps[0]:
			steps.pop_front()
			_player.get_node("Footsteps")._step(true)
	_lids.hide()
	if _cover != null:
		_cover.hide()
	_head.transform = Transform3D(Basis.IDENTITY, Vector3(0.0, _standing_height(), 0.0))


func _pose(time: float) -> void:
	var ahead := -_bed.basis.z
	var out := -_bed.basis.x * _side
	var rest := asin(HIPS_BELOW / TORSO)
	var hips := _bed.origin - Vector3.UP * HIPS_BELOW + ahead * (TORSO * cos(rest) - FACE * sin(rest))
	hips += ahead * _curve(FORWARD, time) + out * _curve(OUTWARD, time)
	var turn := deg_to_rad(_curve(TURN, time))
	var front := ahead * cos(turn) + out * sin(turn)
	var back := rest + deg_to_rad(_curve(BACK, time))
	# The chest rises and sinks while he breathes, until he stands.
	var alive := 1.0 - smoothstep(7.4, 9.0, time)
	var breath := sin(time * TAU / 3.4) * alive
	var eyes := hips + (Vector3.UP * sin(back) - front * cos(back)) * TORSO + front * FACE * sin(back)
	eyes += Vector3.UP * 0.0035 * breath
	eyes = eyes.lerp(_player.global_position + Vector3.UP * _standing_height(), _curve(STAND, time))
	var yaw := _bed.basis.get_euler().y + deg_to_rad(_curve(YAW, time)) * _side
	var pitch := deg_to_rad(_curve(PITCH, time) + 0.30 * breath)
	var roll := deg_to_rad(_curve(ROLL, time)) * _side
	_head.global_transform = Transform3D(Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, pitch) * Basis(Vector3.BACK, roll), eyes)

	var open := _curve(LIDS, time)
	_lids.visible = open < 1.2
	_lids_material.set_shader_parameter("open", open)
	if _cover != null:
		var knee := _curve(KNEE, time)
		_cover.visible = _curve(LEGS, time) > 0.01
		_cover_material.set_shader_parameter("amount", _curve(LEGS, time))
		_cover_material.set_shader_parameter("knees", Vector2(knee, knee * 0.55) if _side > 0.0 else Vector2(knee * 0.55, knee))
		_cover_material.set_shader_parameter("feet", _curve(FEET, time))


func _standing_height() -> float:
	return _player.stand_height - 0.12


## A smooth line through all points that never swings beyond them.
func _curve(points: Array, time: float) -> float:
	var last := points.size() - 1
	if time <= points[0][0]:
		return points[0][1]
	if time >= points[last][0]:
		return _value(points, last)
	var i := 0
	while time > points[i + 1][0]:
		i += 1
	var width: float = points[i + 1][0] - points[i][0]
	var t: float = (time - points[i][0]) / width
	var from := _value(points, i)
	var to := _value(points, i + 1)
	return (2.0 * t * t * t - 3.0 * t * t + 1.0) * from + (t * t * t - 2.0 * t * t + t) * width * _slope(points, i) \
			+ (3.0 * t * t - 2.0 * t * t * t) * to + (t * t * t - t * t) * width * _slope(points, i + 1)


func _slope(points: Array, i: int) -> float:
	if i == 0 or i == points.size() - 1:
		return 0.0
	var before: float = (_value(points, i) - _value(points, i - 1)) / (points[i][0] - points[i - 1][0])
	var after: float = (_value(points, i + 1) - _value(points, i)) / (points[i + 1][0] - points[i][0])
	return 0.0 if before * after <= 0.0 else 2.0 * before * after / (before + after)


func _value(points: Array, i: int) -> float:
	return points[i][1] if points[i][1] != INF else _last_yaw


func _ground(at: Vector3) -> float:
	var ray := PhysicsRayQueryParameters3D.create(at + Vector3.UP * 0.7, at + Vector3.DOWN * 1.0, 1, [_player.get_rid()])
	var hit := _player.get_world_3d().direct_space_state.intersect_ray(ray)
	return at.y if hit.is_empty() else hit.position.y


## Lays a piece of the same blanket over his legs. It is only there until he has
## swung them out, afterwards the bed looks as always.
func _make_cover(rooms: Node) -> void:
	var ahead := -_bed.basis.z
	var hips := _bed.origin + ahead * TORSO * 0.88
	for node: MeshInstance3D in rooms.find_children("Z_*", "MeshInstance3D", true, false):
		if not (node.global_transform * node.mesh.get_aabb()).has_point(hips):
			continue
		for i in node.mesh.get_surface_count():
			var original := node.mesh.surface_get_material(i)
			if original == null or original.resource_name != "blanket":
				continue
			var arrays := node.mesh.surface_get_arrays(i)
			var top := []
			for k in arrays[Mesh.ARRAY_VERTEX].size():
				var at: Vector3 = node.global_transform * arrays[Mesh.ARRAY_VERTEX][k]
				if arrays[Mesh.ARRAY_NORMAL][k].y > 0.9 and absf(at.y - _bed.origin.y + 0.42) < 0.12 and Vector2(at.x - hips.x, at.z - hips.z).length() < 1.8:
					top.append([at, arrays[Mesh.ARRAY_TEX_UV][k], arrays[Mesh.ARRAY_TEX_UV2][k]])
			if top.size() > 8:
				_cut_cover(top, hips, node.get_surface_override_material(i))
				return


## top: points of the blanket on the bed, [place, UV, UV2].
func _cut_cover(top: Array, hips: Vector3, like: ShaderMaterial) -> void:
	# Three corners tell how photo and baked light lie on the blanket.
	var a: Array = top[0]
	var b: Array = top[0]
	var c: Array = top[0]
	var box := AABB(top[0][0], Vector3.ZERO)
	for point: Array in top:
		var at: Vector3 = point[0]
		box = box.expand(at)
		if at.x + at.z < a[0].x + a[0].z:
			a = point
		if at.x - at.z > b[0].x - b[0].z:
			b = point
		if at.z - at.x > c[0].z - c[0].x:
			c = point
	var origin := Vector2(a[0].x, a[0].z)
	var flat := Transform2D(Vector2(b[0].x, b[0].z) - origin, Vector2(c[0].x, c[0].z) - origin, origin).affine_inverse()
	_cover = MeshInstance3D.new()
	add_child(_cover)
	_cover.global_transform = Transform3D(_bed.basis, Vector3(hips.x, box.position.y - 0.012, hips.z))
	box = box.grow(-0.012)
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	const WIDE := 56
	const LONG := 68
	for row in LONG + 1:
		for column in WIDE + 1:
			var at := _cover.global_transform * Vector3((column / float(WIDE) - 0.5) * 1.16, 0.0, -lerpf(-0.36, 1.0, row / float(LONG)))
			at.x = clampf(at.x, box.position.x, box.end.x)
			at.z = clampf(at.z, box.position.z, box.end.z)
			var share := flat * Vector2(at.x, at.z)
			mesh.set_uv(a[1] + (b[1] - a[1]) * share.x + (c[1] - a[1]) * share.y)
			mesh.set_uv2(a[2] + (b[2] - a[2]) * share.x + (c[2] - a[2]) * share.y)
			mesh.set_normal(Vector3.UP)
			mesh.add_vertex(_cover.global_transform.affine_inverse() * at)
	for row in LONG:
		for column in WIDE:
			var first := row * (WIDE + 1) + column
			for index in [first, first + WIDE + 1, first + 1, first + 1, first + WIDE + 1, first + WIDE + 2]:
				mesh.add_index(index)
	_cover.mesh = mesh.commit()
	_cover.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_cover.extra_cull_margin = 0.5
	_cover_material = ShaderMaterial.new()
	_cover_material.shader = COVER
	for setting in ["photo", "baked_light", "tint", "recolor", "photo_size", "light_strength", "moonlight_dull", "night_air", "air_density"]:
		var value: Variant = like.get_shader_parameter(setting)
		if value != null:
			_cover_material.set_shader_parameter(setting, value)
	_cover.material_override = _cover_material

