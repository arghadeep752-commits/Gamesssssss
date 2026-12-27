extends Node3D
## Working lift: a cabin that moves between three floors, sliding doors in the
## cabin and on every floor. It uses the cabin and the door panel of the model.
## The hand button opens and closes the doors, or calls the cabin when it is on
## another floor. Inside, round buttons choose the floor.

signal arrived(floor_index: int)

const FLOORS: Array[float] = [-3.6, 0.0, 4.4]
const NAMES: Array[String] = ["B", "G", "1"]
const CENTER := Vector3(7.0, 0.0, -6.4)
const DOOR_WIDTH := 0.66
const DOOR_HEIGHT := 2.26
## Recorded lift: "Elevator(Clean).wav" by LeCASUAL, freesound.org/s/442414 (CC0).
const RUN_SOUND: AudioStream = preload("res://hotel/sounds/lift_run.wav")
const STOP_SOUND: AudioStream = preload("res://hotel/sounds/lift_stop.wav")
const RUN_VOLUME := -8.0

@export var speed := 1.5
@export var door_time := 1.1

## The floor where the cabin is or was last.
var current := 1
var moving := false
## 0 closed, 1 open.
var open := 0.0
## Others who use the lift too. The doors wait for them like for the player.
var others: Array = []

var _wanted := -1
## What the doors should do while the cabin stands still.
var _open_wanted := false
## Height of the cabin. The body itself follows one physics step later.
var _height := 0.0
var _player: CharacterBody3D
var _cabin: AnimatableBody3D
var _cabin_doors: Array[AnimatableBody3D] = []
var _floor_doors: Array[Array] = []
var _run := AudioStreamPlayer3D.new()
var _stop := AudioStreamPlayer3D.new()

@onready var _buttons: Control = $Screen/Buttons


## Called by the level once the model is loaded.
func setup(cabin_model: MeshInstance3D, panel_model: MeshInstance3D, player: CharacterBody3D) -> void:
	_player = player
	_cabin = AnimatableBody3D.new()
	_cabin.name = "Cabin"
	add_child(_cabin)
	_height = FLOORS[current]
	_cabin.position = CENTER + Vector3.UP * _height
	cabin_model.reparent(_cabin, false)
	cabin_model.transform = Transform3D.IDENTITY
	_add_box(_cabin, Vector3(0, -0.06, 0), Vector3(1.9, 0.12, 1.8))
	_add_box(_cabin, Vector3(0, 2.41, 0), Vector3(1.9, 0.12, 1.8))
	_add_box(_cabin, Vector3(-1.0, 1.2, 0), Vector3(0.12, 2.4, 1.8))
	_add_box(_cabin, Vector3(1.0, 1.2, 0), Vector3(0.12, 2.4, 1.8))
	_add_box(_cabin, Vector3(0, 1.2, -0.95), Vector3(1.9, 2.4, 0.12))
	_add_box(_cabin, Vector3(-0.81, 1.2, 0.87), Vector3(0.28, 2.4, 0.06))
	_add_box(_cabin, Vector3(0.81, 1.2, 0.87), Vector3(0.28, 2.4, 0.06))
	panel_model.get_parent().remove_child(panel_model)
	for side in [-1, 1]:
		_cabin_doors.append(_make_door(_cabin, panel_model, side, Vector3(0, 0, 0.93)))
	_add_doorway(_cabin, -1, Vector3(0, 0, 0.82))
	for i in FLOORS.size():
		var pair := []
		for side in [-1, 1]:
			pair.append(_make_door(self, panel_model, side, Vector3(CENTER.x, FLOORS[i], -5.12)))
		_floor_doors.append(pair)
		_add_doorway(self, i, Vector3(CENTER.x, FLOORS[i], -5.07))
	panel_model.queue_free()
	# The start of the motor is heard once, the steady part behind it goes round.
	var motor: AudioStreamWAV = RUN_SOUND.duplicate()
	motor.loop_mode = AudioStreamWAV.LOOP_FORWARD
	motor.loop_begin = 203742
	motor.loop_end = 481570
	for sound: AudioStreamPlayer3D in [_run, _stop]:
		sound.stream = motor if sound == _run else STOP_SOUND
		sound.volume_db = RUN_VOLUME
		sound.unit_size = 3.0
		sound.max_distance = 30.0
		sound.position.y = 2.2
		_cabin.add_child(sound)
	_buttons.pressed.connect(_on_button)
	_place_doors()


func _make_door(parent: Node3D, model: MeshInstance3D, side: int, at: Vector3) -> AnimatableBody3D:
	var door := AnimatableBody3D.new()
	door.sync_to_physics = false
	door.set_meta("side", side)
	door.set_meta("at", at)
	var mesh: MeshInstance3D = model.duplicate()
	mesh.transform = Transform3D.IDENTITY
	mesh.visible = true
	door.add_child(mesh)
	parent.add_child(door)
	_add_box(door, Vector3(0, DOOR_HEIGHT * 0.5, 0), Vector3(DOOR_WIDTH, DOOR_HEIGHT, 0.05))
	return door


## Plate for the hand button, a little wider than the doors.
func _add_doorway(parent: Node3D, floor_index: int, at: Vector3) -> void:
	var doorway: Node3D = load("res://hotel/lift_doorway.gd").new()
	doorway.lift = self
	doorway.floor_index = floor_index
	doorway.position = at
	parent.add_child(doorway)
	_add_box(doorway, Vector3(0, DOOR_HEIGHT * 0.5, 0), Vector3(DOOR_WIDTH * 2.0 + 0.4, DOOR_HEIGHT, 0.02))


func _add_box(body: Node3D, at: Vector3, box_size: Vector3) -> void:
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = box_size
	shape.shape = box
	shape.position = at
	body.add_child(shape)


func _place_doors() -> void:
	var eased := smoothstep(0.0, 1.0, open)
	for door in _cabin_doors:
		_slide(door, eased)
	for i in FLOORS.size():
		for door: AnimatableBody3D in _floor_doors[i]:
			_slide(door, eased if i == current and not moving else 0.0)


func _slide(door: AnimatableBody3D, amount: float) -> void:
	var side: int = door.get_meta("side")
	var at: Vector3 = door.get_meta("at")
	door.position = at + Vector3(side * (DOOR_WIDTH * 0.5 + amount * 0.62), 0, 0)


## The cabin comes to this floor and opens its doors there.
func go_to(floor_index: int) -> void:
	_wanted = floor_index
	_open_wanted = true


## The hand button was pressed at a door: on this floor, or -1 inside the cabin.
func use_door(floor_index: int) -> void:
	if not can_use_door():
		return
	if floor_index != -1 and floor_index != current:
		go_to(floor_index)
	else:
		_wanted = current
		_open_wanted = not _open_wanted


func can_use_door() -> bool:
	return not moving and (_wanted == -1 or _wanted == current)


## Middle of the cabin ceiling, where its lamp is.
func lamp_position() -> Vector3:
	return CENTER + Vector3.UP * (_height + 2.2)


func _physics_process(delta: float) -> void:
	if _player == null:
		return
	if moving:
		var target := FLOORS[_wanted]
		var left := absf(target - _height)
		var from_start := absf(_height - FLOORS[current])
		# Start and stop gently.
		var pace := speed * clampf(minf(left, from_start) * 1.6 + 0.12, 0.12, 1.0)
		_height = move_toward(_height, target, pace * delta)
		_cabin.position = CENTER + Vector3.UP * _height
		if _height == target:
			moving = false
			current = _wanted
			_stop.play()
			arrived.emit(current)
	elif _wanted != -1 and _wanted != current:
		if open > 0.0:
			_move_doors(-delta)
		else:
			moving = true
			_run.volume_db = RUN_VOLUME
			_run.play()
	elif open != (1.0 if _open_wanted else 0.0):
		_move_doors(delta if _open_wanted else -delta)
	# The motor fades into the sound of stopping.
	if not moving and _run.playing:
		_run.volume_db -= delta * 120.0
		if _run.volume_db < -45.0:
			_run.stop()
	_update_buttons()


func _move_doors(delta: float) -> void:
	if delta < 0.0 and _doorway_blocked():
		return
	open = clampf(open + delta / door_time, 0.0, 1.0)
	_place_doors()


func _doorway_blocked() -> bool:
	for somebody: Node3D in [_player] + others:
		var local := somebody.global_position - _cabin.global_position
		if absf(local.x) < 1.0 and absf(local.y) < 1.0 and local.z > 0.63 and local.z < 1.6:
			return true
	return false


func _player_inside() -> bool:
	return is_inside(_player.global_position)


func is_inside(at: Vector3) -> bool:
	var local := at - _cabin.global_position
	return absf(local.x) < 0.95 and local.z > -0.95 and local.z < 0.9 and local.y > -0.5 and local.y < 2.0


func _floor_in_front() -> int:
	var at := _player.global_position
	if absf(at.x - CENTER.x) < 1.9 and at.z > -5.2 and at.z < -2.4:
		for i in FLOORS.size():
			if absf(at.y - FLOORS[i]) < 0.8:
				return i
	return -1


func _update_buttons() -> void:
	if _player_inside():
		_buttons.labels = PackedStringArray(["1", "G", "B"])
		_buttons.lit = 2 - (_wanted if _wanted != -1 else current)
		return
	var here := _floor_in_front()
	# The doors themselves are used with the hand button.
	if here != -1 and (here != current or moving):
		_buttons.labels = PackedStringArray(["LIFT"])
		_buttons.lit = 0 if _wanted == here else -1
	else:
		_buttons.labels = PackedStringArray()


func _on_button(index: int) -> void:
	if moving:
		return
	if _player_inside():
		go_to(2 - index)
	else:
		go_to(_floor_in_front())
