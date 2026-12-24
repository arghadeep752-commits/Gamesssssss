extends SpringArm3D
## Third person camera. Drag a finger anywhere outside the joystick to look around.
## Works together with the joystick: one thumb walks, the other one looks.

## Degrees turned for each unit of finger movement (x = sideways, y = up/down).
@export var sensitivity := Vector2(0.28, 0.2)
@export var min_pitch := -65.0
@export var max_pitch := 12.0
@export var follow_height := 1.5
## Higher is snappier, lower is softer.
@export var look_smoothing := 25.0
@export var follow_smoothing := 18.0

@onready var _player: CharacterBody3D = get_parent()

## Direction the camera is looking. Kept here and not read back from `rotation`,
## which jumps from 180 to -180 degrees in a full turn.
var yaw := 0.0

var _pitch := 0.0
var _touch_index := -1
var _target_yaw := 0.0
var _target_pitch := 0.0


func _ready() -> void:
	# The camera moves on its own every frame, not together with the body.
	top_level = true
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	add_excluded_object(_player.get_rid())
	yaw = rotation.y
	_pitch = rotation.x
	_target_yaw = yaw
	_target_pitch = _pitch
	snap_to_player()


## Touches on the joystick never get here, because the joystick uses them up first.
func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed and _touch_index == -1:
			_touch_index = event.index
		elif not event.pressed and event.index == _touch_index:
			_touch_index = -1
	elif event is InputEventScreenDrag and event.index == _touch_index:
		_target_yaw -= deg_to_rad(event.relative.x * sensitivity.x)
		_target_pitch = clampf(
			_target_pitch - deg_to_rad(event.relative.y * sensitivity.y),
			deg_to_rad(min_pitch), deg_to_rad(max_pitch))


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_touch_index = -1


func _process(delta: float) -> void:
	var look_weight := 1.0 - exp(-look_smoothing * delta)
	yaw = lerpf(yaw, _target_yaw, look_weight)
	_pitch = lerpf(_pitch, _target_pitch, look_weight)
	rotation = Vector3(_pitch, yaw, 0.0)
	global_position = global_position.lerp(_follow_point(), 1.0 - exp(-follow_smoothing * delta))


func snap_to_player() -> void:
	global_position = _follow_point()


func _follow_point() -> Vector3:
	return _player.get_global_transform_interpolated().origin + Vector3.UP * follow_height
