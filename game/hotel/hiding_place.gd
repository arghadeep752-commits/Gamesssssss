extends StaticBody3D
## A place where the player can hide: a wardrobe, the shed in the garden or the
## space below a bed. The hand button lets him in and out again. Inside he can
## look around a little. Nobody finds him there, unless somebody saw him go in.

const SOUND := "res://mission/sounds/%s.wav"
## Breath and heart are heard while he hides. The heart only when somebody is as
## near as this.
const NEAR := 7.5

var player: CharacterBody3D
## His eyes while he hides, and while he stands in front of the place. Both look
## away from it.
var inside: Transform3D
var front: Transform3D
## How far he can look to the sides, up and down, in degrees.
var look_range := Vector3(34.0, 20.0, 26.0)
## [hinge, angle when open, angle while he hides]
var doors: Array[Array] = []
var materials: Array[ShaderMaterial] = []
## "wardrobe", "shed" or "bed": how it sounds.
var kind := "wardrobe"
## True when somebody saw him going in.
var seen := false

var _moving := false
var _open := 0.0
var _hidden_open := 0.0
var _look := Vector2.ZERO
var _eyes: Transform3D
var _tween: Tween
var _door_tween: Tween
var _sound := AudioStreamPlayer3D.new()
## His own noises: moving in and out, breath, heart.
var _moves := AudioStreamPlayer.new()
var _breath := AudioStreamPlayer.new()
var _heart := AudioStreamPlayer.new()
var _beat := 0.0

@onready var _hunt: Node = player.get_parent().get_node("Enemies")
@onready var _controls: Control = player.get_node("HUD/TouchControls")


func _ready() -> void:
	collision_layer = 2
	collision_mask = 0
	_sound.unit_size = 2.5
	_sound.max_distance = 25.0
	add_child(_sound)
	_sound.position = Vector3(0.0, 1.0, 0.3)
	_moves.volume_db = -8.0
	_breath.stream = load(SOUND % "breath")
	_heart.stream = load(SOUND % "heart")
	for player_: AudioStreamPlayer in [_moves, _breath, _heart]:
		add_child(player_)
	set_process(false)
	_controls.look_dragged.connect(_on_look_dragged)
	if not doors.is_empty():
		_hidden_open = doors[0][2] / doors[0][1]


func hides_player() -> bool:
	return player.hiding_place == self


## Where a hand takes hold of the door, on the side where it aims at.
func handle(at: Vector3, _eye: Vector3) -> Vector3:
	var best := at
	var nearest := INF
	for door in doors:
		var box: AABB = door[0].get_child(0).mesh.get_aabb()
		var far := box.end.x if absf(box.end.x) > absf(box.position.x) else box.position.x
		var place: Vector3 = door[0].to_global(Vector3(far * 0.93, 1.0, box.end.z))
		if place.distance_to(at) < nearest:
			nearest = place.distance_to(at)
			best = place
	return best


func can_use() -> bool:
	return not _moving and (player.hiding_place == null or player.hiding_place == self)


func use() -> void:
	if player.hiding_place == self:
		_leave()
	else:
		_enter()


func _enter() -> void:
	_moving = true
	seen = _hunt.is_watched()
	player.hiding_place = self
	player.stop()
	var head: Node3D = player.get_node("Head")
	head.get_node("Camera3D/Hand").hide()
	_controls.drop_shown = false
	_look = Vector2.ZERO
	_eyes = head.global_transform.orthonormalized()
	set_process(true)
	# In front of it he turns to the place, then he goes in backwards.
	var facing := front * Transform3D(Basis(Vector3.UP, PI), Vector3.ZERO)
	_swing_doors(1.0, 0.55, 0.05)
	_move_sound("bed_in" if kind == "bed" else "wardrobe_in", 0.35 if kind == "bed" else 0.50)
	_tween = create_tween()
	if doors.is_empty():
		var kneeling := facing.translated(Vector3.DOWN * 1.0) * Transform3D(Basis(Vector3.RIGHT, -0.35), Vector3.ZERO)
		_go(_tween, kneeling, 0.55)
		_go(_tween, Transform3D(inside.basis.rotated(Vector3.UP, 0.6), inside.origin.lerp(front.origin, 0.45) * Vector3(1, 0, 1) + Vector3.UP * (inside.origin.y + 0.05)), 0.50)
		_go(_tween, inside, 0.45)
	else:
		_go(_tween, facing, 0.55)
		_go(_tween, inside, 0.85)
	await _tween.finished
	if player.hiding_place != self:
		return
	_place_body()
	_breath.volume_db = -16.0
	_breath.play()
	_beat = 0.0
	_swing_doors(_hidden_open, 0.45, 0.0)
	await get_tree().create_timer(0.5).timeout
	_moving = false


func _leave() -> void:
	_moving = true
	_swing_doors(1.0, 0.50, 0.0)
	_eyes = player.get_node("Head").global_transform.orthonormalized()
	_look = Vector2.ZERO
	_quiet()
	_move_sound("bed_out" if kind == "bed" else "wardrobe_in", 0.05 if kind == "bed" else 0.22)
	_tween = create_tween()
	_tween.tween_interval(0.28 if not doors.is_empty() else 0.05)
	if doors.is_empty():
		_go(_tween, Transform3D(front.basis, front.origin.lerp(inside.origin, 0.25) * Vector3(1, 0, 1) + Vector3.UP * (inside.origin.y + 0.18)), 0.55)
		_go(_tween, front, 0.60)
	else:
		_go(_tween, front, 0.80)
	await _tween.finished
	if player.hiding_place != self:
		return
	_free()
	_swing_doors(0.0, 0.55, 0.0)
	await get_tree().create_timer(0.55).timeout
	_moving = false


## Somebody who saw him pulls him out: at once in front of the place again.
func throw_out() -> void:
	for tween: Tween in [_tween, _door_tween]:
		if tween != null:
			tween.kill()
	_swing_doors(1.0, 0.30, 0.0)
	_free()
	player.set_physics_process(false)
	_moving = false
	get_tree().create_timer(5.0).timeout.connect(func() -> void: _swing_doors(0.0, 0.6, 0.0))


## He is on his feet in front of it.
func _free() -> void:
	set_process(false)
	_quiet()
	_place_body()
	player.stand()
	player.rotation.y = front.basis.get_euler().y
	player.get_node("Head").transform = Transform3D(Basis.IDENTITY, Vector3(0.0, player.eye_height(), 0.0))
	player.get_node("Head/Camera3D/Hand").show()
	player.hiding_place = null
	_controls.drop_shown = player.get_node("Head/Camera3D/Hand").item != null
	seen = false
	player.set_physics_process(true)


## While he hides, his body waits in front, where the others would find him.
func _place_body() -> void:
	player.global_position = front.origin - Vector3.UP * (player.stand_height - 0.13)


func _go(tween: Tween, to: Transform3D, seconds: float) -> void:
	tween.tween_callback(func() -> void:
		var from := _eyes
		create_tween().tween_method(func(k: float) -> void:
			if player.hiding_place == self:
				_eyes = Transform3D(Basis(from.basis.get_rotation_quaternion().slerp(to.basis.get_rotation_quaternion(), k)), from.origin.lerp(to.origin, k)), 0.0, 1.0, seconds) \
				.set_trans(Tween.TRANS_SINE))
	tween.tween_interval(seconds)


func _move_sound(title: String, wait: float) -> void:
	await get_tree().create_timer(wait).timeout
	_moves.stream = load(SOUND % title)
	_moves.pitch_scale = randf_range(0.96, 1.04)
	_moves.play()


func _quiet() -> void:
	_breath.stop()
	_heart.stop()


## He breathes quietly. When somebody comes near he holds his breath, and hears
## his heart beating faster.
func _listen(delta: float) -> void:
	if _moving:
		return
	var near: float = _hunt.nearest_to(player.global_position)
	if not _breath.playing and near > NEAR:
		_breath.pitch_scale = randf_range(0.97, 1.05)
		_breath.play()
	_breath.volume_db = move_toward(_breath.volume_db, -16.0 if near > NEAR else -46.0, delta * 40.0)
	_beat -= delta
	if near < NEAR and _beat <= 0.0:
		var fear := 1.0 - clampf((near - 1.5) / (NEAR - 1.5), 0.0, 1.0)
		_beat = lerpf(1.0, 0.62, fear)
		_heart.volume_db = lerpf(-16.0, -4.0, fear)
		_heart.play()


func _process(delta: float) -> void:
	_listen(delta)
	player.get_node("Head").global_transform = _eyes * Transform3D(Basis.IDENTITY.rotated(Vector3.UP, _look.x), Vector3.ZERO) \
			* Transform3D(Basis(Vector3.RIGHT, _look.y), Vector3.ZERO)


func _on_look_dragged(relative: Vector2) -> void:
	if player.hiding_place != self or _moving:
		return
	_look.x = clampf(_look.x - deg_to_rad(relative.x * player.turn_sensitivity), -deg_to_rad(look_range.x), deg_to_rad(look_range.x))
	_look.y = clampf(_look.y - deg_to_rad(relative.y * player.tilt_sensitivity), -deg_to_rad(look_range.z), deg_to_rad(look_range.y))


func _swing_doors(to: float, seconds: float, wait: float) -> void:
	if doors.is_empty() or absf(to - _open) < 0.01:
		return
	_door_tween = create_tween()
	if wait > 0.0:
		_door_tween.tween_interval(wait)
	var opening := to > _open
	_door_tween.tween_callback(func() -> void:
		_sound.stream = load(SOUND % ("%s_%s" % [kind, "open" if opening else "close"]))
		if opening:
			_sound.pitch_scale = randf_range(0.95, 1.05)
			_sound.play()
		else:
			_sound.pitch_scale = 1.0
			get_tree().create_timer(maxf(seconds - 0.20, 0.0)).timeout.connect(_sound.play))
	_door_tween.tween_method(_turn_doors, _open, to, seconds).set_trans(Tween.TRANS_SINE)


func _turn_doors(amount: float) -> void:
	_open = amount
	for door in doors:
		door[0].rotation.y = deg_to_rad(door[1]) * amount
	for material in materials:
		material.set_shader_parameter("open", amount)
