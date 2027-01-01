extends Node3D
## One enemy: walks through the whole hotel, chases the player as soon as it
## sees him and hits him when it is close enough. It opens doors and rides the
## lift. hunt.gd, the node above, knows the map and decides where to go next.

enum State { PATROL, LOOK, CHASE, SEARCH, LIFT_CALL, LIFT_ENTER, LIFT_RIDE, LIFT_LEAVE, HIT, WAIT }

## Turns this far from the lift doors, and where it stands inside the cabin.
const LIFT_FRONT := Vector3(7.0, 0.0, -4.1)
const LIFT_INSIDE := Vector3(7.0, 0.0, -6.5)

const EYE_GLOW := preload("res://enemies/eye_glow.gdshader")
const SHADER := preload("res://enemies/enemy.gdshader")
const GRANDPA_HEAD := "head_06"
## Middle of his eyes, measured from the head bone.
const GRANDPA_EYES: Array[Vector3] = [Vector3(0.00137, 0.00496, -0.00211), Vector3(-0.00123, 0.00494, -0.00208)]

@export var model: PackedScene
@export_group("Moving")
@export var patrol_speed := 1.12
## The player walks 2.44, so he can escape.
@export var chase_speed := 2.08
@export_group("Seeing")
@export var sight := 13.0
## A crouching player is only seen from this part of the distance.
@export var sight_crouching := 0.65
## Half of the angle it can see, in degrees.
@export var view_angle := 55.0
## Seconds it has to see the player before it starts to run.
@export var slow_to_notice := 0.35
@export var eye_height := 1.6
## Closer than this it notices the player from every side.
@export var notice_distance := 1.2
## Seconds it still knows where the player went after losing sight of him.
@export var memory := 1.2
## Seconds it looks for him at the place where it saw him last.
@export var search_time := 7.0
## How often it takes the lift instead of the stairs, 0 to 1.
@export_range(0.0, 1.0) var likes_lift := 0.65
@export_group("Hitting")
@export var reach := 1.0
## Seconds from the start of the hit until it lands.
@export var hit_moment := 0.85
@export_group("Animations")
@export var idle_clip := "idle"
@export var walk_clip := "Walk"
@export var look_clip := "Look"
@export var hit_clip := "Hit"
## Metres per second that the feet of the walk animation cover.
@export var stride := 0.6
@export var fastest_steps := 2.0
@export_group("Eyes")
## How strongly the white eyes shine.
@export var eye_light := 6.0

var state := State.WAIT

var _hunt: Node3D
var _home: Transform3D
var _path := PackedVector3Array()
var _step := 0
var _goal := Vector3.ZERO
var _last_seen := Vector3.ZERO
var _unseen := 0.0
var _clock := 0.0
var _sight_clock := 0.0
var _path_clock := 0.0
var _sees := false
## How long it has the player in view.
var _noticed := 0.0
var _lift_from := 0
var _lift_to := 0
## Rides after the player, who got away with the lift.
var _following := false
## How long it stands in front of the shut lift.
var _waited := 0.0
## Places near the last one it still looks at before it gives up.
var _more_places := 0
var _light_clock := 0.0
var _light: Array[Vector3] = []
var _light_goal: Array[Vector3] = []
var _materials: Array[ShaderMaterial] = []
## Meshes that follow the bones: [skeleton, bones, how they were at first, material]
var _skins: Array[Array] = []
static var _skin_shader: Shader
var _animation: AnimationPlayer
var _eye_glow := ShaderMaterial.new()
var _head: Node3D
## Where the face looks, seen from the head. Zero until it is known.
var _face := Vector3.ZERO


func _ready() -> void:
	_hunt = get_parent()
	_home = global_transform
	var body := model.instantiate()
	add_child(body)
	_animation = body.find_children("*", "AnimationPlayer", true, false)[0]
	for mesh: MeshInstance3D in body.find_children("*", "MeshInstance3D", true, false):
		var material: ShaderMaterial = mesh.mesh.surface_get_material(0).duplicate()
		mesh.material_override = material
		_materials.append(material)
		if mesh.has_meta("bones"):
			if _skin_shader == null:
				_skin_shader = Shader.new()
				_skin_shader.code = SHADER.code.replace("// VARIANT\n", "#define SKIN\n")
			material.shader = _skin_shader
			_skins.append([mesh.get_parent(), mesh.get_meta("bones"), mesh.get_meta("binds"), material])
			var size := 2.4 / mesh.global_basis.get_scale().x
			mesh.custom_aabb = AABB(mesh.global_transform.affine_inverse() * (global_position + Vector3.UP) - Vector3.ONE * size * 0.5, Vector3.ONE * size)
	# The bones are ready when this runs.
	process_priority = 1
	_play(idle_clip)
	_light_eyes(body)


## Nothing of it is drawn or calculated while walls hide it from the player.
func _is_hidden() -> bool:
	return state != State.HIT and not _hunt.get_parent().may_see(global_position)


func _show_up(value: bool) -> void:
	visible = value
	_animation.active = value
	_light.clear()
	_light_clock = 0.0


## Bends the skin. The engine could do this as well, but on some cheap phones
## that takes longer than everything else together.
func _process(_delta: float) -> void:
	if visible and _is_hidden():
		_show_up(false)
	if not visible:
		return
	var camera := get_viewport().get_camera_3d()
	var way := global_position + Vector3.UP - camera.global_position
	if way.length() > 3.0 and way.dot(-camera.global_basis.z) < -1.5:
		return
	for skin: Array in _skins:
		var skeleton: Skeleton3D = skin[0]
		var bones: PackedInt32Array = skin[1]
		var binds: Array = skin[2]
		var rows := PackedVector4Array()
		rows.resize(bones.size() * 3)
		for i in bones.size():
			var at := skeleton.get_bone_global_pose(bones[i]) * (binds[i] as Transform3D)
			var x := at.basis.x
			var y := at.basis.y
			var z := at.basis.z
			var o := at.origin
			rows[i * 3] = Vector4(x.x, y.x, z.x, o.x)
			rows[i * 3 + 1] = Vector4(x.y, y.y, z.y, o.y)
			rows[i * 3 + 2] = Vector4(x.z, y.z, z.z, o.z)
		skin[3].set_shader_parameter("bones", rows)


## Both eyes shine white in the dark, with a little light around them.
func _light_eyes(body: Node) -> void:
	_eye_glow.shader = EYE_GLOW
	for mesh: MeshInstance3D in body.find_children("*", "MeshInstance3D", true, false):
		var material: ShaderMaterial = mesh.material_override
		var shine: Texture2D = material.get_shader_parameter("shine")
		var points: PackedVector3Array = mesh.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
		var eyes := []
		if "Eyes" in String(mesh.name):
			# Granny has eyeballs of their own: all of them shines.
			material.set_shader_parameter("shine", _white())
			_animation.advance(0.01)
			var up := mesh.global_basis.inverse() * Vector3.UP
			for side: float in [-1.0, 1.0]:
				var middle := Vector3.ZERO
				var many := 0
				for point in points:
					if point.x * side > 0.0:
						middle += point
						many += 1
				middle /= maxf(many, 1.0)
				# A little smaller and higher, or they would shine through her cheeks.
				for i in points.size():
					if points[i].x * side > 0.0:
						points[i] = middle + (points[i] - middle) * 0.93 + up * 0.003
				eyes.append(middle + up * 0.013)
			var arrays := mesh.mesh.surface_get_arrays(0)
			arrays[Mesh.ARRAY_VERTEX] = points
			mesh.mesh = ArrayMesh.new()
			mesh.mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			_head = mesh
		elif shine != null:
			# The eyes of Grandpa are a part of his skin and hang on this bone.
			_head = BoneAttachment3D.new()
			mesh.get_parent().add_child(_head)
			_head.bone_name = GRANDPA_HEAD
			eyes = GRANDPA_EYES
		else:
			continue
		material.set_shader_parameter("shine_strength", eye_light)
		for eye: Vector3 in eyes:
			var glow := MeshInstance3D.new()
			glow.mesh = QuadMesh.new()
			glow.material_override = _eye_glow
			glow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			glow.extra_cull_margin = 0.5
			_head.add_child(glow)
			glow.position = eye


func _white() -> Texture2D:
	var picture := Image.create_empty(4, 4, false, Image.FORMAT_RGB8)
	picture.fill(Color.WHITE)
	return ImageTexture.create_from_image(picture)


func set_home(at: Vector3) -> void:
	_home.origin = Vector3(at.x, _hunt.ground(at, at.y), at.z)


## Back to the first place, as if nothing had happened.
func reset() -> void:
	_hunt.free_lift(self)
	global_transform = _home
	_sees = false
	_noticed = 0.0
	_following = false
	_more_places = 0
	_path.clear()
	_play(idle_clip)
	state = State.LOOK
	_clock = 0.5


func is_chasing() -> bool:
	return state == State.CHASE


## Runs after the player and sees him right now.
func is_watching() -> bool:
	return state == State.CHASE and _unseen < 0.2


## Stands at a place and looks at a point, for the end of the game.
func stand_at(place: Vector3, at: Vector3) -> void:
	hold()
	global_position = place
	rotation.y = atan2(place.x - at.x, place.z - at.z)


## Stands still, for example while the other enemy hits the player.
func hold() -> void:
	_hunt.free_lift(self)
	state = State.WAIT
	_play(idle_clip)


func hit(at: Vector3) -> void:
	_hunt.free_lift(self)
	state = State.HIT
	var way := at - global_position
	rotation.y = atan2(-way.x, -way.z)
	_animation.play(hit_clip, 0.12)


func face_position() -> Vector3:
	return global_position + Vector3.UP * eye_height


## Called by hunt.gd in every physics step.
func act(delta: float) -> void:
	if not visible and not _is_hidden():
		_show_up(true)
	_update_light(delta)
	if state == State.HIT or state == State.WAIT:
		return
	_clock -= delta
	_look_for_player(delta)
	match state:
		State.PATROL:
			if _walk(delta, patrol_speed):
				state = State.LOOK
				_clock = _play(look_clip)
		State.LOOK:
			if _clock <= 0.0:
				if _more_places > 0:
					_more_places -= 1
					_goal = _hunt.place_near(_last_seen)
					_find_path(_goal)
					state = State.PATROL
				else:
					_next_place()
		State.CHASE:
			_chase(delta)
		State.SEARCH:
			if _hunt.left_by_lift(self):
				_follow()
			elif _clock > 0.0:
				# Runs to where the player was last, then looks around.
				if _walk(delta, chase_speed):
					state = State.LOOK
					_clock = _play(look_clip)
			else:
				_next_place()
		State.LIFT_CALL, State.LIFT_ENTER, State.LIFT_RIDE, State.LIFT_LEAVE:
			_use_lift(delta)


func _look_for_player(delta: float) -> void:
	_sight_clock -= delta
	if _sight_clock <= 0.0:
		_sight_clock = 0.08
		_sees = _can_see()
	var near := global_position.distance_to(_hunt.player.global_position) < notice_distance + 1.0
	_noticed = clampf(_noticed + (delta * (2.0 if near else 1.0) if _sees else -delta * 0.5), 0.0, slow_to_notice)
	if _sees and (state == State.CHASE or state == State.SEARCH or _noticed >= slow_to_notice):
		_unseen = 0.0
		_last_seen = _hunt.player.global_position
		var shut_in: bool = _in_cabin() and (_hunt.lift.moving or _hunt.lift.open < 0.8)
		if state != State.CHASE and not (shut_in and not _hunt.player_in_lift()):
			_hunt.free_lift(self)
			_following = false
			state = State.CHASE
			_path_clock = 0.0
	else:
		_unseen += delta


func _can_see() -> bool:
	var player: Node3D = _hunt.player
	if player.hiding_place != null:
		# It only knows where he hides when it saw him go in.
		return player.hiding_place.seen and state == State.CHASE
	var eye := global_position + Vector3.UP * eye_height
	var head: Vector3 = player.get_node("Head").global_position
	var way := head - eye
	var distance := way.length()
	if distance > sight * (sight_crouching if player.is_crouching else 1.0):
		return false
	if distance > notice_distance:
		var ahead := -global_basis.z
		var angle := Vector2(ahead.x, ahead.z).angle_to(Vector2(way.x, way.z))
		if absf(angle) > deg_to_rad(view_angle if state != State.CHASE else 100.0):
			return false
	return _hunt.is_free(eye, head) or _hunt.is_free(eye, player.global_position + Vector3.UP * 0.6)


func _chase(delta: float) -> void:
	var target: Vector3 = _hunt.player.global_position if _unseen < memory else _last_seen
	var way := target - global_position
	var flat := Vector2(way.x, way.z).length()
	if _sees and flat < reach and absf(way.y) < 1.2:
		_hunt.catch_player(self)
		return
	if _unseen >= memory:
		if _hunt.left_by_lift(self):
			_follow()
			return
		state = State.SEARCH
		_clock = search_time
		_more_places = 1
		_find_path(_last_seen)
		return
	# The last metres straight to him, also where the map has no way (the lift).
	if _sees and flat < 3.2 and absf(way.y) < 0.8 and _hunt.is_free(global_position + Vector3.UP * 0.4, target + Vector3.UP * 0.4):
		_step_towards(target, chase_speed, delta)
		return
	_path_clock -= delta
	if _path_clock <= 0.0:
		_path_clock = 0.25
		_find_path(target)
	if _walk(delta, chase_speed):
		_play(idle_clip)


## Chooses the next place of the patrol. The way to another part of the hotel
## leads through the lift, or over the stairs where there are some.
func _next_place() -> void:
	_goal = _hunt.next_place(self)
	_following = false
	_lift_from = _hunt.floor_of(global_position)
	_lift_to = _hunt.floor_of(_goal)
	if _hunt.is_basement(_goal) != _hunt.is_basement(global_position) or (_lift_from != _lift_to and randf() < likes_lift):
		_find_path(_front_of(_lift_from))
		state = State.LIFT_CALL
		_clock = 60.0
	else:
		_find_path(_goal)
		state = State.PATROL


## The player went away with the lift: it calls the lift back and rides after him.
func _follow() -> void:
	_following = true
	_waited = 0.0
	_lift_from = _hunt.floor_of(global_position)
	_find_path(_front_of(_lift_from))
	state = State.LIFT_CALL
	_clock = 28.0


func _find_path(to: Vector3) -> void:
	_path = _hunt.find_path(global_position, to)
	_step = 0


## Goes on along the path. True at its end.
func _walk(delta: float, speed: float) -> bool:
	while _step < _path.size():
		var way := _path[_step] - global_position
		if Vector2(way.x, way.z).length() > 0.12:
			break
		_step += 1
	if _step >= _path.size():
		return true
	_step_towards(_path[_step], speed, delta)
	return false


func _step_towards(target: Vector3, speed: float, delta: float) -> void:
	var way := target - global_position
	way.y = 0.0
	if way.length() < 0.001:
		return
	var direction := way.normalized()
	rotation.y = lerp_angle(rotation.y, atan2(-direction.x, -direction.z), 1.0 - exp(-9.0 * delta))
	# A shut door has to be opened first.
	var door: Node3D = _hunt.doors.in_the_way(global_position, global_position + direction * 0.9)
	if door != null:
		door.open_up()
		_play(idle_clip)
		return
	speed *= _hunt.pace(self, direction)
	var next := global_position + direction * minf(speed * delta, way.length())
	next.y = _hunt.ground(next, global_position.y)
	global_position = next
	_play(walk_clip, clampf(speed / stride, 0.6, fastest_steps))


func _front_of(floor_index: int) -> Vector3:
	return LIFT_FRONT + Vector3.UP * _hunt.lift.FLOORS[floor_index]


func _in_cabin() -> bool:
	return absf(global_position.x - 7.0) < 0.95 and global_position.z < -5.3 and global_position.z > -7.4


func _use_lift(delta: float) -> void:
	var lift: Node3D = _hunt.lift
	match state:
		State.LIFT_CALL:
			if _clock <= 0.0:
				# Somebody else needs the lift all the time.
				_hunt.free_lift(self)
				_next_place()
				return
			if not _walk(delta, chase_speed if _following else patrol_speed):
				return
			_turn(0.0, delta)
			_play(idle_clip)
			if not _hunt.take_lift(self) or lift.moving:
				return
			if _hunt.player_in_lift():
				# He stands in the cabin. After a while it opens the doors, if he is still here.
				_waited += delta
				if lift.current == _lift_from and lift.open == 0.0 and _waited > 3.0 and lift.can_use_door():
					lift.go_to(_lift_from)
				return
			if _following and _hunt.ride_floor() == _lift_from:
				# He came back, or never left.
				_hunt.free_lift(self)
				_following = false
				_last_seen = _hunt.ride_place()
				_find_path(_last_seen)
				state = State.SEARCH
				_clock = search_time
				return
			if lift.current != _lift_from or lift.open < 1.0:
				if lift.can_use_door():
					lift.go_to(_lift_from)
			else:
				state = State.LIFT_ENTER
		State.LIFT_ENTER:
			if lift.moving or lift.current != _lift_from:
				state = State.LIFT_RIDE if _in_cabin() else State.LIFT_CALL
				return
			if _go_straight(LIFT_INSIDE, delta):
				if _following:
					_lift_to = _hunt.ride_floor()
				state = State.LIFT_RIDE
				lift.go_to(_lift_to)
				_clock = 30.0
		State.LIFT_RIDE:
			global_position.y = _hunt.ground(global_position, global_position.y)
			_turn(PI, delta)
			_play(idle_clip)
			if lift.moving or lift.open < 1.0:
				return
			if lift.current == _lift_to or _clock <= 0.0:
				state = State.LIFT_LEAVE
			elif lift.can_use_door():
				lift.go_to(_lift_to)
		State.LIFT_LEAVE:
			if lift.moving and _in_cabin():
				state = State.LIFT_RIDE
				return
			if _go_straight(_front_of(lift.current), delta):
				_hunt.free_lift(self)
				if _following:
					# He looks for him where he went after the ride.
					_following = false
					_last_seen = _hunt.ride_place()
					_find_path(_last_seen)
					_more_places = 1
					state = State.SEARCH
					_clock = search_time + 5.0
				elif _hunt.is_basement(_goal) == _hunt.is_basement(global_position):
					_find_path(_goal)
					state = State.PATROL
				else:
					_next_place()


## Straight to a place that is not on the map, only used at the lift.
func _go_straight(target: Vector3, delta: float) -> bool:
	if Vector2(target.x - global_position.x, target.z - global_position.z).length() < 0.1:
		return true
	_step_towards(target, patrol_speed, delta)
	return false


func _turn(angle: float, delta: float) -> void:
	rotation.y = lerp_angle(rotation.y, angle, 1.0 - exp(-5.0 * delta))


## Starts an animation if it is not running yet and returns its length.
func _play(clip: String, pace := 1.0) -> float:
	if _animation.current_animation != clip:
		_animation.play(clip, 0.25)
	_animation.speed_scale = pace
	return _animation.get_animation(clip).length


func _update_light(delta: float) -> void:
	if not visible:
		return
	if _head != null:
		if _face == Vector3.ZERO and _animation.current_animation_position > 0.0:
			# While it stands still at the start, the face looks straight ahead.
			_face = _head.global_basis.inverse() * -global_basis.z
		_eye_glow.set_shader_parameter("ahead", (_head.global_basis * _face).normalized())
	_light_clock -= delta
	if _light_clock <= 0.0:
		_light_clock = 0.15
		_light_goal = _hunt.lamps.light_at(global_position + Vector3.UP * 1.2)
	if _light.is_empty():
		_light = _light_goal.duplicate()
	for i in 3:
		_light[i] = _light[i].lerp(_light_goal[i], minf(delta * 7.0, 1.0))
	for material in _materials:
		material.set_shader_parameter("light_from", _light[0].normalized())
		material.set_shader_parameter("light_color", _light[1])
		material.set_shader_parameter("light_around", _light[2])
