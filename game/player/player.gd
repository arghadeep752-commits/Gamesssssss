extends CharacterBody3D
## First-person player for phones: walk with the joystick, swipe to look,
## crouch to fit under low things. All numbers can be changed in the Inspector.
## Walking starts and stops at once, and the view follows the finger directly.

const TouchControls := preload("res://player/touch_controls.gd")

@export_group("Walking")
## Metres per second with the joystick pushed all the way.
@export var walk_speed := 2.44
@export var crouch_speed := 1.05

@export_group("Looking")
## Degrees turned for each pixel of finger movement (screen is 648 high).
@export_range(0.02, 0.6, 0.001) var turn_sensitivity := 0.214
@export_range(0.02, 0.6, 0.001) var tilt_sensitivity := 0.107
@export_range(30.0, 89.0, 1.0) var max_look_angle := 80.0

@export_group("Crouching")
@export var stand_height := 1.7
@export var crouch_height := 0.846

var is_crouching := false
## Set while he hides, for example in a wardrobe (hiding_place.gd). Then the view and
## the way out belong to that place.
var hiding_place: Node = null

var _height := 0.0
var _capsule := CapsuleShape3D.new()

@onready var _shape: CollisionShape3D = $CollisionShape3D
@onready var _head: Node3D = $Head
@onready var _controls: TouchControls = $HUD/TouchControls


func _ready() -> void:
	_capsule.radius = 0.28
	_shape.shape = _capsule
	_set_height(stand_height)
	_controls.look_dragged.connect(_on_look_dragged)
	_controls.crouch_pressed.connect(_on_crouch_pressed)


func _physics_process(delta: float) -> void:
	var speed := crouch_speed if is_crouching else walk_speed
	var walk := Basis(Vector3.UP, rotation.y) * Vector3(_controls.move.x, 0.0, _controls.move.y) * speed
	velocity.x = walk.x
	velocity.z = walk.z
	if not is_on_floor():
		velocity += get_gravity() * delta
	move_and_slide()


func _on_look_dragged(relative: Vector2) -> void:
	if hiding_place != null:
		return
	rotation.y = wrapf(rotation.y - deg_to_rad(relative.x * turn_sensitivity), -PI, PI)
	var limit := deg_to_rad(max_look_angle)
	_head.rotation.x = clampf(_head.rotation.x - deg_to_rad(relative.y * tilt_sensitivity), -limit, limit)


## Switches at once, without any camera movement in between.
func _on_crouch_pressed() -> void:
	if hiding_place != null:
		return
	# Stay down when there is no room to stand up.
	if is_crouching and test_move(global_transform, Vector3.UP * (stand_height - _height)):
		return
	is_crouching = not is_crouching
	_controls.crouched = is_crouching
	_set_height(crouch_height if is_crouching else stand_height)


## Stops at once and does not walk until walking is allowed again.
func stop() -> void:
	set_physics_process(false)
	velocity = Vector3.ZERO
	# Without this last step of no length the footsteps would go on.
	move_and_slide()


## On his feet again at once, after he was caught.
func stand() -> void:
	is_crouching = false
	_controls.crouched = false
	_set_height(stand_height)


## Height of his eyes above the floor.
func eye_height() -> float:
	return _height - 0.12


func _set_height(value: float) -> void:
	_height = value
	_capsule.height = value
	_shape.position.y = value * 0.5
	_head.position.y = eye_height()
