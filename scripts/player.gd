extends CharacterBody3D
## Third person player. The joystick walks in the direction the camera looks,
## the run button makes it run, the jump button makes it jump.

const Joystick := preload("res://scripts/joystick.gd")
const TouchButton := preload("res://scripts/touch_button.gd")
const CameraArm := preload("res://scripts/camera_arm.gd")

enum State { GROUND, JUMP_START, AIR, LAND }

## Ground speed the walk and run clips were made for. Playing them in step with
## the real speed keeps the shoes from sliding.
const WALK_CLIP_SPEED := 1.45
const RUN_CLIP_SPEED := 4.3
const TAKE_OFF_TIME := 0.16
## A normal jump lasts 0.87 s. Only a longer fall gets the falling clip.
const AIR_CLIP_TIME := 1.0
const LAND_CLIP_TIME := 0.56
## With the joystick pushed, landing blends into walking after this time.
const LAND_MOVING_TIME := 0.12

@export var walk_speed := 1.45
@export var run_speed := 4.3
@export var acceleration := 10.0
@export var braking := 16.0
@export var air_control := 4.0
@export var body_turn_speed := 10.0
@export var jump_velocity := 4.18
## Falling below this height puts the player back at the start.
@export var fall_limit := -12.0

@onready var joystick: Joystick = $"../UI/Joystick"
@onready var jump_button: TouchButton = $"../UI/JumpButton"
@onready var run_button: TouchButton = $"../UI/RunButton"
@onready var model: Node3D = $Model
@onready var animation: AnimationPlayer = $Model/Sheru/AnimationPlayer
@onready var camera_arm: CameraArm = $CameraArm

var _state := State.GROUND
var _state_time := 0.0
var _off_floor_time := 0.0
var _jump_wish := 0.0
var _clip := ""
var _start_position := Vector3.ZERO


func _ready() -> void:
	_start_position = global_position
	for clip: String in ["idle", "walk", "run", "fall"]:
		animation.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	_play("idle", 0.0)


func _physics_process(delta: float) -> void:
	var input := joystick.value
	var moving := not input.is_zero_approx()
	if not moving and run_button.active and not run_button.is_held():
		run_button.active = false
	if jump_button.take_press():
		_jump_wish = 0.15
	_state_time += delta
	_jump_wish -= delta

	var direction := Vector3(input.x, 0.0, input.y).rotated(Vector3.UP, camera_arm.yaw)
	var speed := run_speed if run_button.active else walk_speed

	match _state:
		State.GROUND:
			_steer(direction * speed, acceleration if moving else braking, delta)
			_turn(direction, body_turn_speed, delta)
			if _jump_wish > 0.0 and is_on_floor():
				_enter(State.JUMP_START)
				_play("jump_start", 0.06)
			elif _off_floor_time > 0.12:
				_enter(State.AIR)
				_play("fall", 0.25)
			else:
				_animate_ground(moving)
		State.JUMP_START:
			if not moving:
				_steer(Vector3.ZERO, braking, delta)
			if _state_time >= TAKE_OFF_TIME:
				velocity.y = jump_velocity
				_enter(State.AIR)
				_play("jump_air", 0.05)
		State.AIR:
			if moving:
				_steer(direction * speed, air_control, delta)
				_turn(direction, body_turn_speed * 0.4, delta)
			if _clip == "jump_air" and _state_time > AIR_CLIP_TIME:
				_play("fall", 0.25)
			if is_on_floor() and _state_time > 0.1:
				_enter(State.LAND)
				_play("land", 0.06)
		State.LAND:
			_steer(direction * speed * 0.6, braking, delta)
			_turn(direction, body_turn_speed, delta)
			if _state_time > LAND_CLIP_TIME or (moving and _state_time > LAND_MOVING_TIME):
				_enter(State.GROUND)
				_animate_ground(moving, 0.25)

	if not is_on_floor():
		velocity += get_gravity() * delta
	move_and_slide()
	_off_floor_time = 0.0 if is_on_floor() else _off_floor_time + delta

	if global_position.y < fall_limit:
		_return_to_start()


func _enter(state: State) -> void:
	_state = state
	_state_time = 0.0
	if state == State.JUMP_START:
		_jump_wish = 0.0


## Changes the walking velocity smoothly and leaves falling speed alone.
func _steer(target: Vector3, rate: float, delta: float) -> void:
	var flat := Vector3(velocity.x, 0.0, velocity.z).move_toward(target, rate * delta)
	velocity.x = flat.x
	velocity.z = flat.z


func _turn(direction: Vector3, rate: float, delta: float) -> void:
	if direction.length_squared() < 0.0001:
		return
	var facing := atan2(-direction.x, -direction.z)
	model.rotation.y = lerp_angle(model.rotation.y, facing, 1.0 - exp(-rate * delta))


func _animate_ground(moving: bool, blend := 0.2) -> void:
	var speed := Vector2(velocity.x, velocity.z).length()
	if not moving:
		_play("idle", blend)
	elif speed > (2.1 if _clip == "run" else 2.5):
		_play("run", blend)
		animation.speed_scale = clampf(speed / RUN_CLIP_SPEED, 0.7, 1.2)
	else:
		_play("walk", blend)
		animation.speed_scale = clampf(speed / WALK_CLIP_SPEED, 0.5, 1.6)


func _play(clip: String, blend: float) -> void:
	if clip == _clip:
		return
	# Walk and run keep the same foot in front when one changes into the other.
	var step := -1.0
	if clip in ["walk", "run"] and _clip in ["walk", "run"]:
		step = animation.current_animation_position / animation.current_animation_length
	_clip = clip
	animation.speed_scale = 1.0
	animation.play(clip, blend)
	if step >= 0.0:
		animation.seek(step * animation.current_animation_length)


func _return_to_start() -> void:
	global_position = _start_position
	velocity = Vector3.ZERO
	_enter(State.GROUND)
	_play("idle", 0.0)
	reset_physics_interpolation()
	camera_arm.snap_to_player()
