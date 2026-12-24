extends Node
## Plays the game with simulated fingers and checks what happens.
## Only for the build, never part of the APK.

const JOYSTICK := Vector2(204.75, 449.1)
const UP := Vector2(0, -125)

var player: CharacterBody3D
var arm: SpringArm3D
var skeleton: Skeleton3D
var run_button: Control
var joystick: Control
var failed := 0
var shots := "user://"
var last_drag := {}


func _ready() -> void:
	shots = OS.get_environment("SHOTS") + "/"
	var main: Node = (load("res://main.tscn") as PackedScene).instantiate()
	get_tree().root.add_child.call_deferred(main)
	await get_tree().create_timer(0.5).timeout
	player = main.get_node("Player")
	arm = player.get_node("CameraArm")
	joystick = main.get_node("UI/Joystick")
	run_button = main.get_node("UI/RunButton")
	skeleton = player.find_children("*", "Skeleton3D", true, false)[0]
	print("SCREEN ", get_viewport().get_visible_rect().size, " window ", get_window().size)
	await _play()
	print("RESULT ", "ALL OK" if failed == 0 else "%d FAILED" % failed)
	get_tree().quit(0 if failed == 0 else 1)


func _play() -> void:
	await wait(0.7)
	check("stands on the platform", player.is_on_floor() and absf(player.position.y) < 0.02, player.position)
	check("idle clip", player._clip == "idle", player._clip)
	shot("01_idle")

	# walk
	finger(1, JOYSTICK, true)
	await wait(0.05)
	drag(1, JOYSTICK + UP)
	await wait(1.0)
	var from := player.position
	var slide := await planted_foot_speed(2.06)
	var speed := from.distance_to(player.position) / 2.06
	check("walk speed", absf(speed - 1.45) < 0.1, speed)
	check("walk clip", player._clip == "walk", player._clip)
	check("walks away from the camera", player.position.z < from.z - 2.0, player.position)
	check("shoes do not slide (walk)", slide < 0.3, slide)
	shot("02_walk")
	await wait(0.5)
	shot("03_walk")

	# run while the joystick is held
	await tap(2, button_center("RunButton"))
	await wait(1.0)
	from = player.position
	slide = await planted_foot_speed(1.06)
	speed = from.distance_to(player.position) / 1.06
	check("run speed", absf(speed - 4.3) < 0.2, speed)
	check("run clip", player._clip == "run", player._clip)
	check("shoes do not slide (run)", slide < 0.9, slide)
	shot("04_run")
	await wait(0.13)
	shot("05_run")

	# turn the camera with a third finger while running
	var yaw_before: float = arm.yaw
	await swipe(3, Vector2(900, 200), Vector2(1220, 200), 0.6)
	check("camera turns while running", absf(arm.yaw - yaw_before) > 1.0, arm.yaw - yaw_before)
	check("still running", player._clip == "run", player._clip)
	await wait(0.4)
	var heading := Vector2(player.velocity.x, player.velocity.z).normalized()
	var look := Vector2(0, -1).rotated(-arm.yaw)
	check("runs where the camera looks", heading.dot(look) > 0.98, heading.dot(look))
	shot("06_run_turned")

	# running jump
	var jump := await jump_and_watch()
	check("running jump height", jump.height > 0.75 and jump.height < 1.1, jump.height)
	check("jump clips in order", jump.clips.begins_with("run>jump_start>jump_air>land"), jump.clips)
	check("runs on after landing", player._clip == "run", player._clip)

	# let go
	finger(1, JOYSTICK + UP, false)
	await wait(0.8)
	check("stops", player.velocity.length() < 0.05 and player._clip == "idle", [player.velocity, player._clip])
	check("run switched off", not run_button.active, run_button.active)

	# standing jump, filmed from the front
	await swipe(3, Vector2(1300, 200), Vector2(1300 - 180.0 / 0.28, 200), 0.5)
	await wait(0.6)
	jump = await jump_and_watch(true)
	check("standing jump height", jump.height > 0.75 and jump.height < 1.1, jump.height)
	check("standing jump clips", jump.clips == "idle>jump_start>jump_air>land>idle", jump.clips)
	check("lands in the same place", jump.drift < 0.1, jump.drift)

	# hold to run
	finger(1, JOYSTICK, true)
	drag(1, JOYSTICK + UP)
	finger(2, button_center("RunButton"), true)
	var until := Time.get_ticks_msec() + 450
	while Time.get_ticks_msec() < until:
		await get_tree().process_frame
	await wait(0.7)
	check("hold to run", player._clip == "run", player._clip)
	finger(2, button_center("RunButton"), false)
	await wait(0.8)
	check("release walks again", player._clip == "walk", player._clip)

	# half push is slower
	drag(1, JOYSTICK + UP * 0.45)
	await wait(0.6)
	speed = Vector2(player.velocity.x, player.velocity.z).length()
	check("half push walks slower", speed > 0.3 and speed < 1.1, speed)

	# app loses focus with a finger down
	joystick.notification(NOTIFICATION_APPLICATION_FOCUS_OUT)
	await wait(0.6)
	check("stops when the app loses focus", player._clip == "idle", player._clip)
	finger(1, JOYSTICK, false)

	# wild input
	seed(7)
	finger(1, JOYSTICK, true)
	for i in 40:
		drag(1, JOYSTICK + Vector2.from_angle(randf() * TAU) * randf_range(0, 160))
		if i % 3 == 0:
			await tap(2, button_center("JumpButton"))
		if i % 5 == 0:
			await tap(4, button_center("RunButton"))
		await wait(randf_range(0.02, 0.3))
		if absf(player.position.x) > 15.0 or absf(player.position.z) > 15.0:
			player._return_to_start()
	finger(1, JOYSTICK, false)
	await wait(2.0)
	check("calm after wild input", player._clip == "idle" and player.is_on_floor() and absf(player.position.y) < 0.02, [player._clip, player.position])

	# camera all the way round, three times, and to both limits
	for i in 9:
		await swipe(3, Vector2(1400, 200), Vector2(950, 200), 0.15)
	await wait(0.5)
	check("camera keeps turning", is_equal_approx(arm._target_yaw, arm.yaw) or absf(arm._target_yaw - arm.yaw) < 0.02, [arm._target_yaw, arm.yaw])
	await swipe(3, Vector2(900, 100), Vector2(900, 600), 0.3)
	await swipe(3, Vector2(900, 100), Vector2(900, 600), 0.3)
	await wait(0.4)
	check("looks down to the limit", rad_to_deg(arm.rotation.x) > -66.0 and rad_to_deg(arm.rotation.x) < -60.0, rad_to_deg(arm.rotation.x))
	shot("20_from_above")
	await swipe(3, Vector2(900, 600), Vector2(900, 60), 0.3)
	await wait(0.4)
	var camera: Camera3D = arm.get_node("Camera")
	check("camera stays above the floor", camera.global_position.y > 0.1, camera.global_position.y)
	shot("21_from_below")

	# off the edge
	player.global_position = Vector3(0, 0.01, -19.0)
	player.reset_physics_interpolation()
	arm._target_yaw = 0.0
	arm._target_pitch = deg_to_rad(-12.0)
	await wait(0.5)
	finger(1, JOYSTICK, true)
	drag(1, JOYSTICK + UP)
	var fell := false
	for i in 300:
		await get_tree().process_frame
		if player._clip == "fall" and not fell:
			fell = true
			await wait(0.3)
			shot("22_falling")
		if fell and player.global_position.z > -5.0:
			break
	finger(1, JOYSTICK, false)
	await wait(0.6)
	check("falls off the edge and comes back", fell and player.is_on_floor() and player.global_position.length() < 2.5, [fell, player.global_position])


func jump_and_watch(film := false) -> Dictionary:
	var start := player.position
	var height := 0.0
	var clips: String = player._clip
	var time := 0.0
	var moments := [0.1, 0.2, 0.35, 0.6, 0.85, 1.0, 1.15, 1.3]
	await tap(5, button_center("JumpButton"))
	while time < 2.0:
		if film and not moments.is_empty() and time >= moments[0]:
			shot("1%d_jump" % (8 - moments.size()))
			moments.pop_front()
		await get_tree().process_frame
		time += get_process_delta_time()
		height = maxf(height, player.position.y - start.y)
		if not clips.ends_with(player._clip) or clips.ends_with("jump_" + player._clip):
			clips += ">" + player._clip
	return {"height": height, "clips": clips, "drift": Vector2(player.position.x - start.x, player.position.z - start.z).length()}


## Middle value of the ground speed of whichever foot is standing.
func planted_foot_speed(seconds: float) -> float:
	var speeds: Array[float] = []
	var before := {}
	var time := 0.0
	while time < seconds:
		await get_tree().process_frame
		var delta := get_process_delta_time()
		time += delta
		for bone: String in ["LFoot", "RFoot"]:
			var at := skeleton.global_transform * skeleton.get_bone_global_pose(skeleton.find_bone(bone)).origin
			if before.has(bone) and at.y < 0.115 and before[bone].y < 0.115:
				speeds.append(Vector2(at.x - before[bone].x, at.z - before[bone].z).length() / delta)
			before[bone] = at
	speeds.sort()
	return speeds[speeds.size() / 2] if not speeds.is_empty() else 99.0


func button_center(button: String) -> Vector2:
	return (player.get_node("../UI/" + button) as Control).get_global_rect().get_center()


func wait(seconds: float) -> void:
	await get_tree().create_timer(seconds).timeout


func finger(index: int, at: Vector2, down: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = at * get_window().size.y / 648.0
	event.pressed = down
	last_drag[index] = at
	Input.parse_input_event(event)


func drag(index: int, to: Vector2) -> void:
	var factor := get_window().size.y / 648.0
	var event := InputEventScreenDrag.new()
	event.index = index
	event.position = to * factor
	event.relative = (to - last_drag.get(index, to)) * factor
	last_drag[index] = to
	Input.parse_input_event(event)


func tap(index: int, at: Vector2) -> void:
	finger(index, at, true)
	await get_tree().process_frame
	await get_tree().process_frame
	finger(index, at, false)
	await get_tree().process_frame


func swipe(index: int, from: Vector2, to: Vector2, seconds: float) -> void:
	finger(index, from, true)
	var steps := maxi(int(seconds * 60.0), 1)
	for i in steps:
		await get_tree().process_frame
		drag(index, from.lerp(to, (i + 1.0) / steps))
	await get_tree().process_frame
	finger(index, to, false)


func shot(title: String) -> void:
	get_viewport().get_texture().get_image().save_jpg(shots + title + ".jpg", 0.85)


func check(title: String, fine: bool, value: Variant) -> void:
	if not fine:
		failed += 1
	print("CHECK ", "ok   " if fine else "FAIL ", title, ": ", value)
