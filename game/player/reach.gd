extends RayCast3D
## Looks for something to use behind the aiming dot and shows the hand button
## while there is one within reach. This is a thing to pick up, or something
## whose body, or the node above the body, has a function called use().

const Item := preload("res://items/item.gd")
const Arm := preload("res://player/arm/arm.gd")
const TouchControls := preload("res://player/touch_controls.gd")

## Seconds without the hand after it was pressed.
@export var pause_after_use := 0.41

var _pause := 0.0

@onready var _arm: Arm = get_node("../Arm")
@onready var _controls: TouchControls = owner.get_node("HUD/TouchControls")


func _ready() -> void:
	add_exception(owner)
	_controls.hand_pressed.connect(_on_hand_pressed)


func _physics_process(delta: float) -> void:
	_pause = maxf(_pause - delta, 0.0)
	var thing := _find() if _pause == 0.0 else null
	_controls.hand_shown = thing != null
	_controls.aimed_name = thing.name_picture if thing is Item else null
	_controls.aimed_title = thing.title if thing is Item else ""


func _find() -> Node:
	# Somebody who hides can only come out again.
	if owner.hiding_place != null:
		return owner.hiding_place if owner.hiding_place.can_use() else null
	var body := get_collider() as Node
	if body == null or body is Item:
		return body
	# The open doorway of the lift: a thing that lies behind it comes first.
	if body.has_method("is_doorway"):
		var query := PhysicsRayQueryParameters3D.create(global_position, to_global(target_position), collision_mask,
				[owner.get_rid(), body.get_rid()])
		var behind := get_world_3d().direct_space_state.intersect_ray(query)
		if not behind.is_empty() and behind.collider is Item:
			return behind.collider
	var thing := body if body.has_method("use") else body.get_parent()
	if thing == null or not thing.has_method("use"):
		return null
	return thing if not thing.has_method("can_use") or thing.can_use() else null


func _on_hand_pressed() -> void:
	var thing := _find()
	if thing == null:
		return
	if thing is Item:
		_arm.take(thing)
	elif _arm.can_reach(thing):
		_arm.use(thing, get_collision_point() if is_colliding() else to_global(target_position * 0.4))
	else:
		thing.call("use")
	_pause = pause_after_use
	_controls.hand_shown = false
	_controls.aimed_name = null
	_controls.aimed_title = ""
