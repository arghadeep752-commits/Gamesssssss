extends RigidBody3D
## A thing the player can pick up, carry and drop. It needs a MeshInstance3D
## "Mesh" with the item shader, a CollisionShape3D and an AudioStreamPlayer3D
## "LandSound". A MeshInstance3D "Shadow" below it is shown while it lies still.
## "LandLayer" and "PickSound" are the sounds of what it is made of, and
## "Highlight" shows the player from far away where it lies.

## Physics layers: walls and floors are on the first one, things that the hand
## button can use are on the second one. The player walks through things.
const SOLID := 1
const USABLE := 2

## The name in white letters, shown while the player aims at the thing.
@export var name_picture: Texture2D
## Written instead when there is no such picture.
@export var title := ""
## What it is good for, mission.gd asks for this.
@export var kind := ""
## Where it is in the hand, seen from the camera.
@export var place_in_hand := Transform3D.IDENTITY
## Where the fingers hold it, seen from the thing.
@export var grip := Vector3.ZERO

## True: it stays exactly where it lies until the player takes it.
@export var lie_still := false

var carried := false
## False when the player does not need it any more.
var wanted := true:
	set(value):
		wanted = value
		_show_highlight()

var _home: Transform3D
var _touching := false
var _speed := 0.0
var _light_wait := 0.0
var _look_wait := 0.0
## Light now and light wanted: [direction, colour, colour from all around]
var _light: Array[Vector3] = []
var _light_goal: Array[Vector3] = []
var _material: ShaderMaterial

@onready var _shadow: Node3D = get_node_or_null("Shadow")
@onready var _lamps := get_tree().get_first_node_in_group("night_lights")


func _ready() -> void:
	collision_layer = USABLE
	collision_mask = SOLID
	continuous_cd = true
	contact_monitor = true
	max_contacts_reported = 4
	# It falls upright, without turning over.
	axis_lock_angular_x = true
	axis_lock_angular_y = true
	axis_lock_angular_z = true
	_home = global_transform
	_material = $Mesh.get_active_material(0).duplicate()
	$Mesh.material_override = _material
	if lie_still:
		freeze = true
		_show_shadow(true)
	_show_highlight()


## From the world into the hand.
func pick_up(hand: Node3D) -> void:
	carried = true
	$Mesh.visible = true
	freeze = true
	collision_layer = 0
	collision_mask = 0
	reparent(hand, false)
	transform = place_in_hand
	_touching = false
	_show_shadow(false)
	_show_highlight()
	if has_node("PickSound"):
		$PickSound.pitch_scale = randf_range(0.96, 1.05)
		$PickSound.play()
	_material.set_shader_parameter("in_hand", 1.0)


## Back into the world, flying with the given speed.
func let_go(world: Node, at: Transform3D, flight: Vector3) -> void:
	carried = false
	reparent(world, false)
	global_transform = at
	collision_layer = USABLE
	collision_mask = SOLID
	freeze = false
	linear_velocity = flight
	_speed = flight.length()
	_show_highlight()
	_material.set_shader_parameter("in_hand", 0.0)


func _physics_process(delta: float) -> void:
	if not carried and global_position.y < -12.0:
		# Fell out of the building.
		global_transform = _home
		linear_velocity = Vector3.ZERO
	_update_light(delta)
	# Behind walls only its bright line is seen.
	_look_wait -= delta
	if _look_wait <= 0.0 and _lamps != null:
		_look_wait = 0.2
		$Mesh.visible = carried or _lamps.get_parent().may_see(global_position)


func _integrate_forces(state: PhysicsDirectBodyState3D) -> void:
	if carried:
		return
	var on_floor := false
	for i in state.get_contact_count():
		if absf(state.get_contact_local_normal(i).y) > 0.6 and state.get_contact_collider_position(i).y < state.transform.origin.y:
			on_floor = true
			if _shadow != null:
				_shadow.global_position.y = state.get_contact_collider_position(i).y + 0.004
	# The knock of the first hit. It stays where it lands and does not slide.
	if state.get_contact_count() > 0 and not _touching and _speed > 1.2:
		$LandSound.play()
		if has_node("LandLayer"):
			$LandLayer.pitch_scale = randf_range(0.95, 1.05)
			$LandLayer.play()
	if on_floor:
		state.linear_velocity = Vector3(0.0, state.linear_velocity.y, 0.0)
	_touching = state.get_contact_count() > 0
	_speed = state.linear_velocity.length()
	_show_shadow(on_floor)


func _show_highlight() -> void:
	if has_node("Highlight"):
		$Highlight.visible = wanted and not carried


func _show_shadow(value: bool) -> void:
	if _shadow != null and _shadow.visible != value:
		_shadow.visible = value


func _update_light(delta: float) -> void:
	if _lamps == null or ((sleeping or freeze) and not carried and _light == _light_goal and not _light.is_empty()):
		return
	_light_wait -= delta
	if _light_wait <= 0.0:
		_light_wait = 0.12
		_light_goal = _lamps.light_at(global_position)
	if _light.is_empty():
		_light = _light_goal.duplicate()
	for i in 3:
		_light[i] = _light[i].lerp(_light_goal[i], minf(delta * 9.0, 1.0))
		if _light[i].distance_to(_light_goal[i]) < 0.001:
			_light[i] = _light_goal[i]
	_material.set_shader_parameter("light_from", _light[0].normalized())
	_material.set_shader_parameter("light_color", _light[1])
	_material.set_shader_parameter("light_around", _light[2])
