@tool
extends Node3D
## One door with one or two leaves. use() opens it and closes it again.
## It turns 90 degrees in 0.8 seconds with a soft start and stop. While it moves
## it passes through the player instead of pushing him.

## The door begins to move, or it stands still and is solid again.
signal changed

const OPEN_SOUND: AudioStream = preload("res://hotel/sounds/door_open.wav")
const CLOSE_SOUND: AudioStream = preload("res://hotel/sounds/door_close.wav")
const SWING_TIME := 0.8
## The knock of the closing door is heard so many seconds before it stands still.
const KNOCK_BEFORE_END := 0.23
const THICKNESS := 0.08
## Physics layers: the first one stops the player, the second one is only seen
## by the hand button. A moving door is only on the second one.
const SOLID := 1
const USABLE := 2

var player: Node3D
## 0 is shut, 1 is open all the way.
var open := 0.0

var _goal := 0.0
var _from := 0.0
var _progress := 1.0
var _solid := true
## Waits for the knock at the end of closing.
var _knock := false
## [body, angle when shut, turn to open, width, height]
var _leaves: Array[Array] = []
var _materials: Array[ShaderMaterial] = []
var _sound: AudioStreamPlayer3D


func _ready() -> void:
	set_physics_process(false)


## Adds a leaf whose hinge is the origin of the mesh. Angles in degrees.
func add_leaf(mesh: MeshInstance3D, hinge: Vector3, shut_angle: float, turn: float) -> void:
	var box := mesh.mesh.get_aabb()
	var body := AnimatableBody3D.new()
	body.name = mesh.name + "_Body"
	body.sync_to_physics = false
	body.collision_layer = SOLID | USABLE
	body.position = hinge
	body.rotation.y = deg_to_rad(shut_angle)
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	shape.shape.size = Vector3(box.end.x, box.end.y, THICKNESS)
	shape.position = Vector3(box.end.x * 0.5, box.end.y * 0.5, 0.0)
	body.add_child(shape)
	body.add_child(mesh)
	add_child(body)
	_leaves.append([body, deg_to_rad(shut_angle), deg_to_rad(turn), box.end.x, box.end.y])
	# Every door blends between its own light when shut and when open.
	for i in mesh.mesh.get_surface_count():
		var material: ShaderMaterial = mesh.get_surface_override_material(i).duplicate()
		mesh.set_surface_override_material(i, material)
		_materials.append(material)


## Called when the hand button is pressed.
func use() -> void:
	_goal = 1.0 - _goal
	_from = open
	_progress = 0.0
	_set_solid(false)
	_knock = _goal == 0.0
	if not _knock:
		_play(OPEN_SOUND)
	set_physics_process(true)
	changed.emit()


## Where a hand takes hold of the leaf it aims at, on the side of the eye.
func handle(at: Vector3, eye: Vector3) -> Vector3:
	var best := at
	var nearest := INF
	for leaf in _leaves:
		var body: Node3D = leaf[0]
		var side := 1.0 if body.to_local(eye).z > 0.0 else -1.0
		var place := body.to_global(Vector3(leaf[3] - 0.085, 1.03, side * 0.075))
		if place.distance_to(at) < nearest:
			nearest = place.distance_to(at)
			best = place
	return best


## Used by the enemies. A door that is open or opening already stays so.
func open_up() -> void:
	if _goal == 0.0:
		use()


## At once and without a sound, while nobody sees it.
func shut_now() -> void:
	if is_shut():
		return
	_goal = 0.0
	_progress = 1.0
	_knock = false
	_turn(0.0)
	_set_solid(true)
	set_physics_process(false)
	changed.emit()


## True when the way from a to b leads through this door and it is not open yet.
func is_in_the_way(a: Vector3, b: Vector3) -> bool:
	if open > 0.75:
		return false
	for leaf in _leaves:
		var hinge: Vector3 = leaf[0].global_position
		if absf(hinge.y - a.y) > 1.2:
			continue
		var end := hinge + Basis(Vector3.UP, leaf[1]) * Vector3(leaf[3], 0.0, 0.0)
		if Geometry2D.segment_intersects_segment(Vector2(a.x, a.z), Vector2(b.x, b.z), Vector2(hinge.x, hinge.z), Vector2(end.x, end.z)) != null:
			return true
	return false


## True when nobody can look through the doorway.
func is_shut() -> bool:
	return open == 0.0 and _solid


func _physics_process(delta: float) -> void:
	if _progress < 1.0:
		var time := SWING_TIME * maxf(absf(_goal - _from), 0.01)
		_progress = minf(_progress + delta / time, 1.0)
		_turn(lerpf(_from, _goal, smoothstep(0.0, 1.0, _progress)))
		if _knock and (1.0 - _progress) * time <= KNOCK_BEFORE_END:
			_knock = false
			_play(CLOSE_SOUND)
	elif not _touches_player():
		_set_solid(true)
		set_physics_process(false)
		changed.emit()


func _turn(amount: float) -> void:
	open = amount
	for leaf in _leaves:
		leaf[0].rotation.y = leaf[1] + leaf[2] * open
	for material in _materials:
		material.set_shader_parameter("open", open)


func _set_solid(value: bool) -> void:
	_solid = value
	for leaf in _leaves:
		leaf[0].collision_layer = SOLID | USABLE if value else USABLE


## A door that stopped inside the player stays passable until he steps away.
func _touches_player() -> bool:
	if player == null:
		return false
	for leaf in _leaves:
		var at: Vector3 = leaf[0].to_local(player.global_position)
		var nearest := Vector2(clampf(at.x, 0.0, leaf[3]), clampf(at.z, -THICKNESS * 0.5, THICKNESS * 0.5))
		if at.y > -1.75 and at.y < leaf[4] and nearest.distance_to(Vector2(at.x, at.z)) < 0.31:
			return true
	return false


func _play(stream: AudioStream) -> void:
	if _sound == null:
		_sound = AudioStreamPlayer3D.new()
		_sound.unit_size = 2.0
		_sound.volume_db = -1.5
		_sound.max_distance = 25.0
		add_child(_sound)
		var last: Array = _leaves.back()
		_sound.global_position = last[0].to_global(Vector3(last[3] * 0.5, 1.05, 0.0))
	_sound.stream = stream
	_sound.play()
