class_name Ragini
extends RodinActor
## Moulika ma'am, the school's ghost (a Hyper3D Rodin character, rigged and animated by Rodin).
## She patrols the school, follows noises, notices a torch shone at her, and chases you when she sees you.
## She talks while she hunts (Hindi voice-overs by ElevenLabs).

const MODEL := "res://assets/models/moulika.glb"
const HEIGHT := 1.68
# which Rodin animation plays as which move: [clip, from s, to s] (to = 0: the whole clip)
const CLIPS := {
	"idle": ["human_000050", 0.0, 0.0],      # sad idle, head bowed
	"walk": ["human_000089", 0.0, 0.0],      # walking
	"jog": ["human_000029", 0.0, 0.0],       # jogging, between walking and running
	"run": ["human_000029", 0.0, 0.0],       # replaced by the sprint below when the girl's model is there
	"attack": ["human_000064", 0.35, 1.25],  # raising a hand and striking down
	"scream": ["human_000041", 1.3, 3.2],    # raising her arm and pointing at you
}
const LOOPS := ["idle", "walk", "jog", "run"]
# her chase run: a real sprint (Rodin's "two-cycle sprint"), taken from the girl's rig, which has the same skeleton
const SPRINT_FROM := "res://assets/models/girl.glb"
const SPRINT_CLIP := "human_000067"

signal caught
signal spotted

enum { PATROL, INVESTIGATE, CHASE, SEARCH, ATTACK, FROZEN }

var level: Level
var player: Player
var audio = null
var voice: VoiceOver = null
var state := PATROL
var path: Array = []
var path_i := 0
var repath_t := 0.0
var wait_t := 0.0
var see_t := 99.0               # time since she last saw the player
var last_seen := Vector3.ZERO
var step_t := 0.0
var walk_speed := 1.9
var chase_speed := 3.3
var hearing := 1.0
var sight := 13.0
var taunt_t := 14.0
var eyes_light: OmniLight3D
var eye_h := HEIGHT - 0.12
var beam_t := 0.0


func setup(mode: int) -> void:
	walk_speed = [1.5, 1.9, 2.4][mode]
	chase_speed = [3.5, 3.9, 4.4][mode]       # the sprint's legs match the ground at these speeds
	hearing = [0.6, 1.0, 1.5][mode]
	sight = [10.0, 13.0, 17.0][mode]


func build() -> bool:
	if not load_model(MODEL, HEIGHT, CLIPS, LOOPS):
		return false
	borrow(SPRINT_FROM, SPRINT_CLIP, "run", true, Girl.HEIGHT)
	native["walk"] = speed_of("walk", 1.25)
	native["jog"] = speed_of("jog", 1.75)
	native["run"] = speed_of("run", 5.4)
	# a faint cold glow, so she can be made out in the dark corridors
	eyes_light = OmniLight3D.new()
	eyes_light.light_color = Color(0.72, 0.8, 1.0)
	eyes_light.light_energy = 0.35
	eyes_light.omni_range = 2.2
	eyes_light.position = Vector3(0, 1.35, -0.55)
	add_child(eyes_light)
	play("idle")
	return true


func eyes() -> Vector3:
	return global_position + Vector3(0, eye_h, 0)


func _move_anim(speed: float) -> void:
	## walk; jog when walking would look rushed; sprint when she is really after you
	if speed / native["walk"] <= 1.45:
		play("walk", 0.3, speed / native["walk"])
	elif speed < 3.0:
		play("jog", 0.3, speed / native["jog"])
	else:
		play("run", 0.25, speed / native["run"])


func _clear(from: Vector3, to: Vector3) -> bool:
	var q := PhysicsRayQueryParameters3D.create(from, to, 1)
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func can_see_player() -> bool:
	if player == null or player.hidden:
		return false
	var to := player.head() - eyes()
	var d := to.length()
	var rng := sight * (0.5 if player.crouched else 1.0) * (1.3 if player.torch_on else 1.0)
	if d > rng:
		return false
	var flat := Vector3(to.x, 0, to.z).normalized()
	if d > 1.8 and face_dir().dot(flat) < 0.25:
		return false
	return _clear(eyes(), player.head() - Vector3(0, 0.15, 0))


func _beam_on_me() -> bool:
	## the torch shone into her face from not too far away
	if player == null or not player.torch_on or player.hidden:
		return false
	var to := eyes() - player.head()
	var d := to.length()
	if d > 14.0 or d < 0.5:
		return false
	return player.forward().dot(to / d) > 0.94 and _clear(player.head(), eyes())


func hear(pos: Vector3, radius: float) -> void:
	if state == CHASE or state == ATTACK or state == FROZEN:
		return
	if global_position.distance_to(pos) > radius * hearing * 2.2:
		return
	if state != INVESTIGATE and randf() < 0.4:
		_say("m_hear")
	state = INVESTIGATE
	_go(pos)
	wait_t = 0.0


func _say(id: String, interrupt := false) -> void:
	if voice and player and global_position.distance_to(player.global_position) < 26.0:
		voice.say(id, eyes() + Vector3(0, 0.1, 0), 0.0, interrupt)


func _go(pos: Vector3) -> void:
	path = level.find_path(global_position, pos)
	path_i = 0
	repath_t = 0.6


func _pick_patrol() -> void:
	var pts: Array = level.meta["patrol"]
	var best := Vector3.ZERO
	# prefer points nearer the player a little, so the school never feels empty
	var best_d := 1e9
	for k in 3:
		var p = pts[randi() % pts.size()]
		var v := Vector3(p[0], 0, p[2])
		var d := v.distance_to(player.global_position) if player else 0.0
		if d < best_d and v.distance_to(global_position) > 5.0:
			best_d = d
			best = v
	if best == Vector3.ZERO:
		var p2 = pts[randi() % pts.size()]
		best = Vector3(p2[0], 0, p2[2])
	_go(best)


func _follow(dt: float, speed: float) -> bool:
	## moves along the path; returns true when the end is reached
	if path_i >= path.size():
		return true
	var tgt: Vector3 = path[path_i]
	var to := tgt - global_position
	to.y = 0
	var d := to.length()
	if d < 0.25:
		path_i += 1
		return path_i >= path.size()
	var dir := to / d
	global_position += dir * minf(speed * dt, d)
	global_position.y = 0.0
	var want := atan2(-dir.x, -dir.z)
	rotation.y = lerp_angle(rotation.y, want, clampf(dt * 7.0, 0, 1))
	_open_doors()
	step_t += dt * speed
	if step_t > 1.5:
		step_t = 0.0
		if audio:
			audio.play3d("payal", global_position + Vector3(0, 0.2, 0), -2.0, randf_range(0.95, 1.05))
			audio.play3d("footstep_%d" % randi_range(1, 6), global_position, -6.0, randf_range(0.78, 0.86))
	return false


func _open_doors() -> void:
	for k in level.doors:
		var d: Dictionary = level.doors[k]
		if d["open"] or d["lock"] == "main":
			continue
		var p: Vector3 = d["pos"]
		if Vector2(p.x - global_position.x, p.z - global_position.z).length() < 1.4:
			level.toggle_door(d, true)


func freeze(on: bool) -> void:
	state = FROZEN if on else PATROL
	if not on:
		path = []
		path_i = 0
		see_t = 99.0


func _process(dt: float) -> void:
	if level == null or player == null or state == FROZEN:
		return
	var sees := can_see_player()
	if sees:
		see_t = 0.0
		last_seen = player.global_position
	else:
		see_t += dt
	var dist := global_position.distance_to(player.global_position)
	# a torch shone at her: she comes to look
	if state in [PATROL, SEARCH] and _beam_on_me():
		beam_t += dt
		if beam_t > 0.35:
			beam_t = 0.0
			state = INVESTIGATE
			_go(player.global_position)
			wait_t = 0.0
	else:
		beam_t = maxf(0.0, beam_t - dt)
	match state:
		PATROL:
			if sees:
				_start_chase()
			elif _follow(dt, walk_speed):
				wait_t += dt
				play("idle")
				if wait_t > 2.5:
					wait_t = 0.0
					_pick_patrol()
			else:
				_move_anim(walk_speed)
			taunt_t -= dt
			if taunt_t < 0.0:
				taunt_t = randf_range(18.0, 34.0)
				if dist < 22.0:
					if voice and randf() < 0.75:
						_say(["m_patrol1", "m_patrol2", "m_patrol3", "m_patrol4", "m_patrol5"][randi() % 5])
					elif audio:
						audio.play3d(["laugh", "whisper"][randi() % 2], global_position + Vector3(0, 1.5, 0), -4.0)
		INVESTIGATE:
			if sees:
				_start_chase()
			elif _follow(dt, walk_speed * 1.25):
				play("idle")
				wait_t += dt
				rotation.y += dt * 1.2
				if wait_t > 3.5:
					wait_t = 0.0
					state = PATROL
					_pick_patrol()
			else:
				_move_anim(walk_speed * 1.25)
		CHASE:
			_move_anim(chase_speed)
			repath_t -= dt
			if repath_t <= 0.0:
				_go(player.global_position if (sees or see_t < 1.5) else last_seen)
				repath_t = 0.35
			var hidden_seen := player.hidden and see_t < 2.0
			if dist < 1.35 and (sees or hidden_seen or see_t < 0.6):
				_attack()
				return
			var done := _follow(dt, chase_speed)
			if see_t > 5.0 or (done and see_t > 1.5):
				state = SEARCH
				wait_t = 0.0
				if randf() < 0.6:
					_say(["m_search1", "m_search2"][randi() % 2])
		SEARCH:
			play("idle")
			rotation.y += dt * 1.6
			wait_t += dt
			if sees:
				_start_chase()
			elif wait_t > 4.0:
				state = PATROL
				_pick_patrol()
		ATTACK:
			pass


func _start_chase() -> void:
	if state != CHASE:
		spotted.emit()
		if audio:
			audio.play3d("spotted", eyes(), 2.0)
	state = CHASE
	repath_t = 0.0


func _attack() -> void:
	state = ATTACK
	var to := player.global_position - global_position
	rotation.y = atan2(-to.x, -to.z)
	play("attack", 0.1, 1.3)
	caught.emit()
