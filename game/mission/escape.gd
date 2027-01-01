extends Node
## The end of the game: the gate swings open, the player walks out, and when he
## turns around, Granny and Grandpa stand in front of the hotel and look at him.

const EYES := 1.58
const GROUND := -0.45
## Every curve is a list of [second, value]. z: how far he has gone.
const WAY := [[0.0, 44.45], [2.9, 44.45], [4.2, 46.0], [8.3, 53.2], [9.3, 53.9]]
const SIDE := [[0.0, 0.0], [3.0, 0.0], [6.0, 0.22], [9.3, 0.10]]
const PITCH := [[0.0, -1.0], [2.0, 2.0], [4.0, -3.0], [6.2, 9.0], [8.0, 6.0], [9.4, -1.0], [11.0, -2.0], [12.7, 1.5], [17.0, 1.2]]
## 0: away from the hotel, 180: back to it.
const YAW := [[0.0, 0.0], [2.8, 0.0], [4.6, -7.0], [6.6, 8.0], [8.6, -2.0], [10.1, 0.0], [12.6, 180.0]]
const ZOOM := [[12.8, 55.0], [16.6, 27.0]]
const SEEN := 17.4

var _hotel: Node3D
var _mission: Node
var _dark := ColorRect.new()
var _ended := false


func play(hotel: Node3D, mission: Node, leaves: Dictionary) -> void:
	_hotel = hotel
	_mission = mission
	var player: CharacterBody3D = hotel.player
	var head: Node3D = player.get_node("Head")
	var camera: Camera3D = head.get_node("Camera3D")
	var hunt: Node = hotel.get_node("Enemies")
	hunt.stop_for_good()
	head.get_node("Camera3D/Hand").hide()
	var screen := CanvasLayer.new()
	screen.layer = 5
	add_child(screen)
	_dark.color = Color(0, 0, 0, 0)
	_dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	_dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	screen.add_child(_dark)
	_dark.hide()

	# First he steps back to the middle of the way.
	var from := head.global_transform.orthonormalized()
	var start := Transform3D(Basis(Vector3.UP, PI) * Basis(Vector3.RIGHT, deg_to_rad(PITCH[0][1])), Vector3(0.0, GROUND + EYES, WAY[0][1]))
	var step := func(k: float) -> void:
		head.global_transform = from.interpolate_with(start, k)
	await create_tween().tween_method(step, 0.0, 1.0, 1.1).set_trans(Tween.TRANS_SINE).finished

	_mission.play_sound("gate_open", Vector3(0, 1, 46), 4.0)
	var swing := func(k: float) -> void:
		var angle := deg_to_rad(97.0) * k
		leaves["a"].rotation.y = -angle
		leaves["b"].rotation.y = angle * (0.90 + 0.10 * k)
	create_tween().tween_method(swing, 0.0, 1.0, 3.4).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	var time := 0.0
	var closed := false
	var stepped := -0.4
	var walked := WAY[0][1] as float
	while time < SEEN:
		await get_tree().process_frame
		time += minf(get_process_delta_time(), 0.05)
		var z := _curve(WAY, time)
		if z - walked - stepped > 0.80:
			stepped = z - walked
			player.get_node("Footsteps")._step(false)
		# The road outside is a little lower.
		player.global_position = Vector3(_curve(SIDE, time), GROUND - 0.05 * smoothstep(46.0, 48.0, z), z)
		player.rotation.y = PI + deg_to_rad(_curve(YAW, time))
		# He holds his breath in the end, before that he is not quite steady.
		var calm := 1.0 - 0.75 * smoothstep(12.4, 13.4, time)
		var pitch := _curve(PITCH, time) + (0.32 * sin(time * 1.7) + 0.14 * sin(time * 4.1 + 1.0)) * calm
		var roll := (0.30 * sin(time * 1.1 + 0.7) + 0.10 * sin(time * 3.3)) * calm
		head.transform = Transform3D(Basis(Vector3.RIGHT, deg_to_rad(pitch)) * Basis(Vector3.BACK, deg_to_rad(roll)), Vector3(0.0, EYES + 0.006 * sin(time * 1.9) * calm, 0.0))
		camera.fov = _curve(ZOOM, time)
		if time > 8.8 and not closed:
			closed = true
			hunt.stand_in_front([Vector3(-0.85, GROUND, 42.4), Vector3(0.95, GROUND, 42.1)], Vector3(0.1, 0.0, 54.0))
		hunt.keep_lit(get_process_delta_time())
	_dark.show()
	await create_tween().tween_property(_dark, "color", Color(0, 0, 0, 1), 1.0).finished
	await get_tree().create_timer(0.6).timeout
	_mission.play_sound("gate_stop", camera.global_position, -4.0)
	_mission.say("You escaped from the hotel", 1000.0, 58, 330.0)
	await get_tree().create_timer(2.4).timeout
	_mission.say("You escaped from the hotel.  Tap to play again", 1000.0, 46, 330.0)
	_ended = true


func _input(event: InputEvent) -> void:
	if _ended and event is InputEventScreenTouch and event.pressed:
		_ended = false
		get_tree().reload_current_scene()


## A smooth line through all points that never swings beyond them.
func _curve(points: Array, time: float) -> float:
	var last := points.size() - 1
	if time <= points[0][0]:
		return points[0][1]
	if time >= points[last][0]:
		return points[last][1]
	var i := 0
	while time > points[i + 1][0]:
		i += 1
	var width: float = points[i + 1][0] - points[i][0]
	return hermite(points[i][1], points[i + 1][1], _slope(points, i) * width, _slope(points, i + 1) * width, (time - points[i][0]) / width)


func hermite(from: float, to: float, slope_from: float, slope_to: float, t: float) -> float:
	return (2.0 * t * t * t - 3.0 * t * t + 1.0) * from + (t * t * t - 2.0 * t * t + t) * slope_from \
			+ (3.0 * t * t - 2.0 * t * t * t) * to + (t * t * t - t * t) * slope_to


func _slope(points: Array, i: int) -> float:
	if i == 0 or i == points.size() - 1:
		return 0.0
	var before: float = (points[i][1] - points[i - 1][1]) / (points[i][0] - points[i - 1][0])
	var after: float = (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0])
	return 0.0 if before * after <= 0.0 else 2.0 * before * after / (before + after)
