extends Node3D
## The arm of the player, below his camera. It comes into view when he takes hold
## of a door or picks something up, and goes away again. The model was made in
## Blender; its fingers are moved here, so they always reach the right place.

const Item := preload("res://items/item.gd")
const MODEL := preload("res://hotel/model/arm.scn")
const Bones := preload("res://hotel/bones.gd")
const SHADER := preload("res://player/arm/arm.gdshader")
const FINGERS: Array[String] = ["index", "middle", "ring", "little"]

## How the hand is held. For every bone: bent towards the palm, to the side, rolled,
## in degrees. "turn" rolls the whole arm: below zero the thumb goes up.
const POSES := {
	"rest": {"turn": -20.0, "hand": Vector3(8, 0, 0), "thumb": [Vector3(6, 4, 0), 10.0, 12.0], "bend": [[14, 18, 22, 26], [24, 28, 32, 34], [14, 16, 18, 20]], "side": [0, 0, 0, 0]},
	"open": {"turn": -16.0, "hand": Vector3(-14, 0, 0), "thumb": [Vector3(-4, -10, 0), 4.0, 4.0], "bend": [[2, 4, 6, 10], [12, 14, 16, 18], [8, 9, 10, 12]], "side": [-3, 0, 2, 4]},
	"knob": {"turn": -34.0, "hand": Vector3(-20, 0, 0), "thumb": [Vector3(20, 10, 6), 18.0, 24.0], "bend": [[34, 38, 42, 46], [46, 50, 52, 50], [26, 28, 30, 30]], "side": [2, 1, -1, -3]},
	"grab": {"turn": -26.0, "hand": Vector3(-20, 0, 0), "thumb": [Vector3(26, 14, 8), 22.0, 28.0], "bend": [[46, 50, 54, 58], [58, 62, 62, 58], [32, 34, 36, 36]], "side": [3, 1, -2, -5]},
	"pinch": {"turn": -30.0, "hand": Vector3(-8, 0, 0), "thumb": [Vector3(24, 16, 6), 10.0, 20.0], "bend": [[40, 46, 54, 58], [42, 46, 54, 56], [20, 22, 26, 28]], "side": [0, 0, -1, -3]},
	"point": {"turn": -12.0, "hand": Vector3(-6, 0, 0), "thumb": [Vector3(22, 12, 6), 26.0, 24.0], "bend": [[4, 60, 66, 70], [6, 74, 76, 74], [4, 40, 42, 42]], "side": [0, 0, 0, 0]},
	"push": {"turn": -8.0, "hand": Vector3(-52, 0, 0), "thumb": [Vector3(0, -6, 0), 6.0, 6.0], "bend": [[-2, 0, 2, 5], [10, 10, 12, 14], [6, 6, 8, 10]], "side": [-3, 0, 2, 4]},
}
## How things are held.
const GRIPS := {"crowbar": "grab", "cutter": "grab", "wrench": "grab", "battery": "knob", "small_key": "pinch", "big_key": "pinch", "note": "pinch"}

## The elbow, and where the wrist waits out of sight. All places are seen from the
## camera, for the right arm.
const ELBOW := Vector3(0.31, -0.40, 0.06)
const AWAY := Vector3(0.27, -0.42, -0.24)
## He cannot reach farther than this.
const LONGEST := 0.54

@export var go_time := 0.17
@export var hold_time := 0.24
@export var back_time := 0.34

var _model: Node3D
var _skeleton: Skeleton3D
var _bones := {}
## pose: [rotation of every bone, the place that touches, seen from the arm]
var _poses := {}
var _materials: Array[ShaderMaterial] = []
var _meshes: Array[MeshInstance3D] = []
var _light: Array[Vector3] = []
var _light_wait := 0.0

var _phase := ""
var _time := 0.0
var _pose := "knob"
## Gives the place to touch in the world.
var _where := Callable()
var _touch := Callable()
var _wrist := AWAY
var _wrist_from := AWAY
var _now: Array[Quaternion] = []
var _from: Array[Quaternion] = []
var _turn := -20.0
var _turn_from := -20.0
var _last := Vector3(0.1, -0.1, -0.5)
var _hold := 0.24
var _item: Item
var _item_from: Transform3D

@onready var _camera: Camera3D = get_parent()
@onready var _hand: Node3D = get_node("../Hand")


func _ready() -> void:
	_model = MODEL.instantiate()
	add_child(_model)
	_skeleton = _model.find_children("*", "Skeleton3D", true, false)[0]
	for i in _skeleton.get_bone_count():
		_bones[_skeleton.get_bone_name(i)] = i
	for mesh: MeshInstance3D in _model.find_children("*", "MeshInstance3D", true, false):
		var sleeve := mesh.name == "Sleeve"
		var material := ShaderMaterial.new()
		material.shader = SHADER
		material.set_shader_parameter("sleeve", sleeve)
		material.set_shader_parameter("albedo", load("res://player/arm/%s" % ("knit.jpg" if sleeve else "skin.png")))
		material.set_shader_parameter("bumps", load("res://player/arm/%s" % ("knit_bumps.jpg" if sleeve else "skin_bumps.png")))
		mesh.material_override = material
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		# Its place on the screen is not its place in the world.
		mesh.extra_cull_margin = 2.0
		_materials.append(material)
		_meshes.append(mesh)
	for pose: String in POSES:
		_poses[pose] = _learn(pose)
	_now = _poses["rest"][0].duplicate()
	# Shown for a moment behind the closed eyes at the start, so that nothing has to be
	# prepared when it is needed.
	_bend_skin()
	position = Vector3(0.0, 0.0, -0.4)
	for i in 3:
		await get_tree().process_frame
	position = Vector3.ZERO
	if _phase == "":
		_put_away()


## Turns the numbers of a pose into rotations and finds out where it touches.
func _learn(title: String) -> Array:
	var pose: Dictionary = POSES[title]
	var turns: Array[Quaternion] = []
	turns.resize(_skeleton.get_bone_count())
	for i in turns.size():
		turns[i] = _skeleton.get_bone_rest(i).basis.get_rotation_quaternion()
	var bends := {"hand": pose["hand"], "thumb1": pose["thumb"][0], "thumb2": Vector3(pose["thumb"][1], 0, 0), "thumb3": Vector3(pose["thumb"][2], 0, 0)}
	for finger in 4:
		for joint in 3:
			bends[FINGERS[finger] + str(joint + 1)] = Vector3(pose["bend"][joint][finger], pose["side"][finger] if joint == 0 else 0, 0)
	for bone: String in bends:
		var by: Vector3 = bends[bone]
		turns[_bones[bone]] *= Quaternion(Vector3.RIGHT, deg_to_rad(-by.x)) * Quaternion(Vector3.BACK, deg_to_rad(-by.y)) * Quaternion(Vector3.UP, deg_to_rad(by.z))
	_apply(turns)
	var tips := {}
	for finger: String in ["thumb", "index", "middle"]:
		tips[finger] = _skeleton.get_bone_global_pose(_bones[finger + "3"]) * Vector3(0.0, 0.020, -0.004)
	var place: Vector3 = (tips["thumb"] + tips["index"] + tips["middle"]) / 3.0
	match title:
		"point":
			place = _skeleton.get_bone_global_pose(_bones["index3"]) * Vector3(0.0, 0.026, 0.0)
		"push":
			place = _skeleton.get_bone_global_pose(_bones["hand"]) * Vector3(0.0, 0.085, -0.022)
		"grab":
			place = place.lerp(_skeleton.get_bone_global_pose(_bones["hand"]) * Vector3(-0.004, 0.080, -0.030), 0.6)
	return [turns, place]


func _apply(turns: Array[Quaternion]) -> void:
	for i in turns.size():
		_skeleton.set_bone_pose_rotation(i, turns[i])


func _bend_skin() -> void:
	for mesh in _meshes:
		mesh.material_override.set_shader_parameter("bones", Bones.rows(_skeleton, mesh))


# ---- What it does ----

## Picks up a thing. hand.gd carries it from then on.
func take(item: Item) -> void:
	_start(GRIPS.get(item.kind, "grab"), func() -> Vector3: return item.global_transform * item.grip,
			func() -> void: _close_around(item), false)
	_hold = 0.36


## Uses a door or something like it as soon as the fingers touch it.
func use(thing: Node, at: Vector3) -> void:
	var left: bool = _hand.item != null
	var done := func() -> void:
		if is_instance_valid(thing) and (not thing.has_method("can_use") or thing.can_use()):
			thing.use()
	if thing.has_method("hides_player") and thing.hides_player():
		# From inside he pushes the door open.
		_start("push", func() -> Vector3: return _camera.global_transform * Vector3(0.02, -0.06, -0.55), done, left)
	elif thing.has_method("handle"):
		var eye := _camera.global_position
		_start("knob", func() -> Vector3: return thing.handle(at, eye), done, left)
	else:
		_start("point", func() -> Vector3: return at, done, left)
	_hold = hold_time if _pose != "point" else 0.12


## True when the hand is needed for it. The locks of the gate need tools instead.
func can_reach(thing: Node) -> bool:
	if thing.has_method("hides_player"):
		return not thing.doors.is_empty()
	return thing.has_method("handle") or thing.has_method("is_doorway")


## Out of sight at once, for example when somebody catches the player.
func cancel() -> void:
	_touch = Callable()
	_settle()
	_put_away()


## What was just picked up is at its place in the hand now.
func _settle() -> void:
	if _item != null and _item == _hand.item:
		_item.transform = _item.place_in_hand
	_item = null


func _start(pose: String, where: Callable, touch: Callable, left: bool) -> void:
	# Pressed again before the hand was there: the first thing happens now.
	if _phase == "go" and _touch.is_valid():
		_touch.call()
	_settle()
	var mirror := -1.0 if left else 1.0
	if _phase == "" or scale.x != mirror:
		_wrist = AWAY
		_now = _poses["rest"][0].duplicate()
		_turn = POSES["rest"]["turn"]
	scale = Vector3(mirror, 1.0, 1.0)
	for material in _materials:
		material.set_shader_parameter("mirror", mirror)
	_pose = pose
	_where = where
	_touch = touch
	_remember()
	_phase = "go"
	_time = 0.0
	_light.clear()
	_update_light(1.0)
	show()
	set_process(true)
	_process(0.0)


func _remember() -> void:
	_wrist_from = _wrist
	_from = _now.duplicate()
	_turn_from = _turn


func _put_away() -> void:
	_phase = ""
	hide()
	set_process(false)


func _close_around(item: Item) -> void:
	if not is_instance_valid(item) or item.carried:
		return
	var before := item.global_transform
	_hand.take(item)
	_item = item
	_item_from = _hand.global_transform.affine_inverse() * before
	item.transform = _item_from


func _process(delta: float) -> void:
	_time += delta
	match _phase:
		"go":
			var k := minf(_time / go_time, 1.0)
			_last = _target()
			var smooth := 1.0 - pow(1.0 - k, 2.2)
			_mix("open" if _pose in ["knob", "grab", "pinch"] else _pose, _pose, smoothstep(0.0, 0.55, k), smoothstep(0.62, 1.0, k))
			var goal := _wrist_for(_last)
			_wrist = _wrist_from.lerp(goal, smooth) + Vector3(0.0, 0.03 * sin(smooth * PI), 0.0)
			if k >= 1.0:
				_phase = "hold"
				_time = 0.0
				if _touch.is_valid():
					var touch := _touch
					_touch = Callable()
					touch.call()
		"hold":
			var k := minf(_time / _hold, 1.0)
			if _item != null and _item == _hand.item:
				_carry(k)
			else:
				var place := _target()
				# It holds on for a moment and follows, but never far.
				_last = _last.lerp(_last + (place - _last).limit_length(0.14), minf(delta * 16.0, 1.0))
				if _pose == "knob":
					_turn = lerpf(float(POSES["knob"]["turn"]), 4.0, smoothstep(0.0, 0.6, k))
				elif _pose == "point":
					_last.z -= delta * 0.12 * (1.0 if k < 0.5 else -1.0)
				_wrist = _wrist_for(_last)
			if k >= 1.0:
				_phase = "back"
				_time = 0.0
				_item = null
				_remember()
		"back":
			var k := minf(_time / back_time, 1.0)
			_mix("open", "rest", smoothstep(0.0, 0.35, k), smoothstep(0.3, 1.0, k))
			_wrist = _wrist_from.lerp(AWAY, k * k * (2.2 - 1.2 * k))
			if k >= 1.0:
				_put_away()
				return
	_place()
	_apply(_now)
	_bend_skin()
	_update_light(delta)


## The thing comes into the hand, then hand and thing move to where it is carried.
func _carry(k: float) -> void:
	var held := _item.place_in_hand
	held.origin = _hand.transform.affine_inverse() * _last - held.basis * _item.grip
	var closed := smoothstep(0.0, 0.34, k)
	var there := smoothstep(0.30, 1.0, k)
	var at := Transform3D(Basis(_item_from.basis.get_rotation_quaternion().slerp(held.basis.get_rotation_quaternion(), closed)), _item_from.origin.lerp(held.origin, closed))
	_item.transform = Transform3D(held.basis if closed >= 1.0 else at.basis, at.origin.lerp(_item.place_in_hand.origin, there))
	_wrist = _wrist_for(_hand.transform * (_item.transform * _item.grip) if closed >= 1.0 else _last)


## The place to touch, seen from the camera, where the arm can reach it.
func _target() -> Vector3:
	var place: Vector3 = _camera.to_local(_where.call()) if _where.is_valid() else _last
	place.x *= scale.x
	place.z = minf(place.z, -0.22)
	# Not outside of the picture.
	var side := clampf(place.x / -place.z, -0.55, 0.72)
	var height := clampf(place.y / -place.z, -0.40, 0.34)
	place = Vector3(side, height, -1.0) * -place.z
	return place.limit_length(LONGEST)


func _arm_basis(wrist: Vector3, turn: float) -> Basis:
	return Basis.looking_at(wrist - ELBOW, Vector3.UP) * Basis(Vector3.BACK, deg_to_rad(turn))


## Where the wrist has to be when the fingers of the pose are at a place.
func _wrist_for(place: Vector3) -> Vector3:
	var fingers: Vector3 = _poses[_pose][1]
	var wrist := place - Vector3(0.0, 0.0, -0.1)
	for i in 4:
		wrist = place - _arm_basis(wrist, _turn) * fingers
	return wrist


func _mix(first: String, second: String, into_first: float, into_second: float) -> void:
	for i in _now.size():
		_now[i] = _from[i].slerp(_poses[first][0][i], into_first).slerp(_poses[second][0][i], into_second)
	_turn = lerpf(lerpf(_turn_from, POSES[first]["turn"], into_first), POSES[second]["turn"], into_second)


func _place() -> void:
	_model.transform = Transform3D(_arm_basis(_wrist, _turn), _wrist)


func _update_light(delta: float) -> void:
	_light_wait -= delta
	if _light_wait > 0.0 and not _light.is_empty():
		return
	_light_wait = 0.1
	var lamps := get_tree().get_first_node_in_group("night_lights")
	if lamps == null:
		return
	var goal: Array[Vector3] = lamps.light_at(_camera.global_transform * Vector3(0.1, -0.1, -0.4))
	if _light.is_empty():
		_light = goal.duplicate()
	for i in 3:
		_light[i] = _light[i].lerp(goal[i], 0.5)
	for material in _materials:
		material.set_shader_parameter("light_from", _light[0].normalized())
		material.set_shader_parameter("light_color", _light[1])
		material.set_shader_parameter("light_around", _light[2] * 1.7)
