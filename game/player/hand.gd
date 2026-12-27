extends Node3D
## Carries one thing in the lower right corner of the view. When the view turns,
## the thing follows a moment later, as if it was held by a person.

const Item := preload("res://items/item.gd")
const TouchControls := preload("res://player/touch_controls.gd")

## How fast the thing follows the view.
@export var follow_speed := 10.0
## It never stays further behind than this.
@export_range(5.0, 60.0, 1.0) var max_lag_angle := 35.0

@export_group("Dropping")
## Where a dropped thing appears, seen from the camera.
@export var drop_from := Vector3(0.055, 0.0, -0.3)
## Speed in the direction the player looks, metres per second.
@export var drop_speed := 2.35

var item: Item

var _look := Quaternion.IDENTITY

@onready var _camera: Camera3D = get_parent()
@onready var _controls: TouchControls = owner.get_node("HUD/TouchControls")


func _ready() -> void:
	_look = _camera.global_basis.get_rotation_quaternion()
	_controls.drop_pressed.connect(drop)


func _process(delta: float) -> void:
	var view := _camera.global_basis.get_rotation_quaternion()
	_look = _look.slerp(view, 1.0 - exp(-follow_speed * delta))
	var lag := _look.angle_to(view)
	if lag > deg_to_rad(max_lag_angle):
		_look = view.slerp(_look, deg_to_rad(max_lag_angle) / lag)
	if item != null:
		quaternion = view.inverse() * _look


## Takes a thing. What was in the hand before is dropped.
func take(thing: Item) -> void:
	drop()
	item = thing
	item.pick_up(self)
	_controls.drop_shown = true


func drop() -> void:
	if item == null or owner.hiding_place != null:
		return
	var thing := item
	item = null
	_controls.drop_shown = false
	var from := _camera.global_position
	var way := _camera.global_basis * drop_from
	var upright := Basis(Vector3.UP, owner.rotation.y)
	thing.add_collision_exception_with(owner)
	thing.let_go(owner.get_parent(), Transform3D(upright, from + way * _free_way(thing, Transform3D(upright, from), way)),
			-_camera.global_basis.z * drop_speed)


## How far a thing can be held out before it touches a wall, 0 to 1.
func _free_way(thing: Item, at: Transform3D, way: Vector3) -> float:
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = thing.get_node("Shape").shape
	query.transform = at
	query.motion = way
	query.collision_mask = Item.SOLID
	query.exclude = [owner.get_rid()]
	return get_world_3d().direct_space_state.cast_motion(query)[0]
