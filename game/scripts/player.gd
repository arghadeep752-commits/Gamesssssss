class_name Player
extends CharacterBody3D
## The first-person girl, made for a touch screen.
## - Walk with the stick; push it all the way forward to sprint while you have breath (stamina).
##   Sprinting is loud: Moulika ma'am hears it from far away. Crouching is silent.
## - The view follows the thumb, smoothed over a few hundredths of a second; turning and walking update every
##   rendered frame, so they stay smooth on phones that render slower than 60 fps.
## - The camera moves like a person's head: a gentle bob with a footstep at the bottom of each step, a slight
##   lean into sideways steps, a wider view and a harder bob when sprinting, slow breathing when standing still.
## - A hand-held torch: its beam trails the view a little, like a real hand, and stutters when she is near.

signal noise(pos: Vector3, radius: float)

var cam: Camera3D
var hud: Hud
var torch: SpotLight3D
var yaw := 0.0
var pitch := 0.0
var sensitivity := 1.0
var crouched := false
var hidden := false
var frozen := false
var eye := 1.55
var audio = null
var bob := 0.0
var stamina := 1.0
var sprinting := false
var torch_on := false
var danger := 0.0                    # 0..1, how close Moulika is (set by the game)
var _look_left := Vector2.ZERO      # drag not yet turned into rotation
var _bob_amp := 0.0
var _bob_low := false
var _rest_t := 0.0
var _lean := 0.0
var _fov := 70.0
var _beam := Vector3.FORWARD
var _breath := 0.0
var _flick := 1.0
var _flick_t := 0.0
var _kick := 0.0                     # a quick jolt of the view (scares)
const WALK := 3.0
const SPRINT := 5.3
const CROUCH := 1.6
const ACCEL := 14.0                 # m/s² speeding up
const DECEL := 22.0                 # m/s² slowing down or changing direction
const LOOK := 0.0042                # radians per pixel of drag on a 720-pixel-high screen
const STAND_H := 1.65
const CROUCH_H := 1.0
const FOV := 70.0
const STAMINA_USE := 0.2            # per second of sprinting (5 s of sprint)
const STAMINA_BACK := 0.17          # per second, after a short rest


func _ready() -> void:
	collision_layer = 2
	collision_mask = 1
	floor_snap_length = 0.3
	floor_constant_speed = true
	safe_margin = 0.01
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.27
	cap.height = STAND_H
	cs.shape = cap
	cs.position.y = STAND_H / 2
	cs.name = "Shape"
	add_child(cs)
	cam = Camera3D.new()
	cam.fov = FOV
	cam.near = 0.05
	cam.far = 120
	cam.position.y = eye
	add_child(cam)
	var hold := Node3D.new()
	hold.name = "Hold"
	hold.position = Vector3(0.3, -0.24, -0.55)
	cam.add_child(hold)
	# the torch: a real light for Moulika and the held things; the school's surfaces read the same numbers
	torch = SpotLight3D.new()
	torch.light_color = Color(1.0, 0.9, 0.76)
	torch.light_energy = 0.0
	torch.spot_range = 15.0
	torch.spot_angle = 27.0
	torch.spot_attenuation = 1.2
	torch.shadow_enabled = false
	torch.position = Vector3(0.18, -0.16, -0.1)
	cam.add_child(torch)


func head() -> Vector3:
	return cam.global_position


func forward() -> Vector3:
	return -cam.global_transform.basis.z


func set_crouch(c: bool) -> void:
	if crouched and not c and test_move(global_transform, Vector3(0, STAND_H - CROUCH_H + 0.05, 0)):
		if hud:
			hud.show_message("No room to stand up", 1.5)
		return
	crouched = c
	var cs: CollisionShape3D = $Shape
	(cs.shape as CapsuleShape3D).height = CROUCH_H if c else STAND_H
	cs.position.y = (CROUCH_H if c else STAND_H) / 2


func face(target: Vector3) -> void:
	var d := target - global_position
	yaw = atan2(-d.x, -d.z)
	pitch = 0.0
	_look_left = Vector2.ZERO
	_beam = forward()


func set_torch(on: bool) -> void:
	torch_on = on
	if audio:
		audio.play("sfx_torch" if audio.has("sfx_torch") else "pickup", -8.0, 1.4)


func kick(amount: float) -> void:
	_kick = maxf(_kick, amount)


func _process(dt: float) -> void:
	dt = minf(dt, 0.1)                  # a long hitch must not throw the player through a wall
	_turn(dt)
	eye = lerpf(eye, 0.85 if crouched else 1.55, 1.0 - exp(-dt * 10.0))
	if frozen or hidden or hud == null:
		velocity = Vector3.ZERO
		_bob_amp = lerpf(_bob_amp, 0.0, 1.0 - exp(-dt * 6.0))
		sprinting = false
		_rest(dt)
		_camera(dt, 0.0)
	else:
		_walk(dt)
		_camera(dt, Vector2(velocity.x, velocity.z).length())
	_torch(dt)


func _turn(dt: float) -> void:
	if hud:
		if not frozen:
			_look_left += hud.look
		hud.look = Vector2.ZERO
	if frozen:
		_look_left = Vector2.ZERO
	var take := _look_left * (1.0 - exp(-dt * 26.0))
	_look_left -= take
	var k := LOOK * sensitivity * 720.0 / maxf(get_viewport().get_visible_rect().size.y, 1.0)
	yaw -= take.x * k
	pitch = clampf(pitch - take.y * k, -1.35, 1.35)
	rotation.y = yaw


func _walk(dt: float) -> void:
	var m := hud.move
	if m.length() > 1.0:
		m = m.normalized()
	# sprint: stick pushed all the way, mostly forward, standing up, with breath left
	var want_sprint: bool = hud.sprint and not crouched and m.y < -0.55
	if want_sprint and stamina > 0.0 and (sprinting or stamina > 0.15):
		sprinting = true
	else:
		sprinting = false
	var top := CROUCH if crouched else (SPRINT if sprinting else WALK)
	var want := global_transform.basis * Vector3(m.x, 0.0, m.y) * top
	want.y = 0.0
	var cur := Vector3(velocity.x, 0.0, velocity.z)
	var speeding_up := want.length() > cur.length() and (cur.length() < 0.2 or want.normalized().dot(cur.normalized()) > 0.8)
	cur = cur.move_toward(want, (ACCEL if speeding_up else DECEL) * dt)
	velocity.x = cur.x
	velocity.z = cur.z
	velocity.y = -0.5 if is_on_floor() else maxf(velocity.y - 20.0 * dt, -25.0)
	move_and_slide()
	if sprinting and cur.length() > 3.5:
		stamina = maxf(0.0, stamina - STAMINA_USE * dt)
		_rest_t = 0.0
	else:
		_rest(dt)
	_lean = lerpf(_lean, -m.x * (0.035 if not sprinting else 0.05), 1.0 - exp(-dt * 5.0))


func _rest(dt: float) -> void:
	_rest_t += dt
	if _rest_t > 1.0:
		stamina = minf(1.0, stamina + STAMINA_BACK * dt * (1.4 if hidden or crouched else 1.0))


func _camera(dt: float, hv: float) -> void:
	_bob_amp = lerpf(_bob_amp, clampf(hv / WALK, 0.0, 1.6), 1.0 - exp(-dt * 7.0))
	if hv > 0.3:
		bob += dt * (4.6 + hv * 1.9) * (0.8 if crouched else 1.0)
	var s := sin(bob)
	# a footstep every time the head reaches the bottom of a step
	if s < -0.92 and not _bob_low and hv > 0.6:
		_bob_low = true
		if audio:
			var v := -17.0 if crouched else (-5.0 if sprinting else -10.0)
			audio.play("footstep_%d" % randi_range(1, 6), v, randf_range(0.9, 1.08) * (1.08 if sprinting else 1.0))
		if sprinting:
			noise.emit(global_position, 10.0)
		elif not crouched:
			noise.emit(global_position, 2.2)
	elif s > 0.0:
		_bob_low = false
	# breathing: slow when still, fast when out of breath
	_breath += dt * lerpf(1.6, 4.2, 1.0 - stamina)
	var breath := sin(_breath) * (0.004 + (1.0 - stamina) * 0.01)
	var amp := 0.03 if not sprinting else 0.052
	_kick = move_toward(_kick, 0.0, dt * 2.5)
	var shake := Vector2(randf_range(-1, 1), randf_range(-1, 1)) * _kick * 0.05
	cam.position.y = eye + s * amp * _bob_amp + breath + shake.y
	cam.position.x = cos(bob * 0.5) * 0.016 * _bob_amp + shake.x
	cam.rotation.x = pitch + shake.y * 0.4
	cam.rotation.z = _lean + cos(bob * 0.5) * 0.006 * _bob_amp
	_fov = lerpf(_fov, FOV + (7.0 if sprinting else 0.0) + _kick * 6.0, 1.0 - exp(-dt * 6.0))
	cam.fov = _fov
	if audio:
		var out_of_breath := 1.0 - stamina
		var want_db := -60.0
		if out_of_breath > 0.45:
			want_db = lerpf(-22.0, -9.0, (out_of_breath - 0.45) / 0.55)
		elif hidden and danger > 0.4:
			want_db = -16.0
		if want_db > -59.0:
			audio.loop("sfx_breath", want_db)
		else:
			audio.set_vol("sfx_breath", -60.0)


func _torch(dt: float) -> void:
	# the beam trails the view a little and settles, like a torch held in the hand
	_beam = _beam.slerp(forward(), 1.0 - exp(-dt * 11.0)).normalized()
	torch.look_at(torch.global_position + _beam, Vector3.UP)
	# when she is close the light stutters
	_flick_t -= dt
	if _flick_t <= 0.0:
		_flick_t = randf_range(0.04, 0.12)
		var dip := randf() < danger * 0.35
		_flick = randf_range(0.05, 0.4) if dip else 1.0
	var on := (1.0 if torch_on and not hidden else 0.0) * _flick
	torch.light_energy = on * 1.15
	var p := torch.global_position
	RenderingServer.global_shader_parameter_set("torch_pos", Vector4(p.x, p.y, p.z, on))
	RenderingServer.global_shader_parameter_set("torch_dir", Vector4(_beam.x, _beam.y, _beam.z, cos(deg_to_rad(27.0))))
	RenderingServer.global_shader_parameter_set("torch_col", Vector4(1.0 * 2.4, 0.9 * 2.4, 0.76 * 2.4, 16.0))
