extends Node
## What the player sees after he was hit: the blow throws his head aside, his
## knees give way, he drops to the floor on his side, his head hits the floor and
## rolls, and he sees the one who hit him standing above him.

## Every curve is a list of [second, value].
## Height of the eyes, 1 is standing, 0 lies on the floor.
const HEIGHT := [[0.0, 1.0], [0.10, 0.985], [0.32, 0.90], [0.62, 0.56], [0.90, 0.115], [0.985, 0.0], [1.08, 0.045], [1.20, 0.0]]
## How far he is thrown back, 0 to 1.
const BACK := [[0.0, 0.0], [0.12, 0.10], [0.45, 0.48], [0.95, 0.96], [1.20, 1.0]]
## Head to the side, degrees.
const ROLL := [[0.0, 0.0], [0.09, 13.0], [0.30, 9.0], [0.65, 34.0], [0.97, 79.0], [1.10, 70.0], [1.45, 75.0], [2.60, 78.0]]
## Up and down. The head is thrown up first, then he looks past his chest.
const PITCH := [[0.0, 0.0], [0.08, 11.0], [0.28, 4.0], [0.60, -20.0], [0.92, -9.0], [1.00, 5.0], [1.30, 1.0]]
const TURN := [[0.0, 0.0], [0.09, -14.0], [0.40, -7.0], [0.97, 9.0], [1.40, 4.0]]
## From here on his eyes look for the one who hit him.
const LOOK_FROM := 1.25
const LOOK_TIME := 0.95
const END := 2.35
const FLOOR_HEIGHT := 0.13
const THROWN := 0.62


## Returns when he lies still. attacker: where the one who hit him stands.
func play(player: CharacterBody3D, attacker: Vector3) -> void:
	var head: Node3D = player.get_node("Head")
	var start := head.global_transform
	var ground := _hit(player, player.global_position + Vector3.UP * 0.5, Vector3.DOWN * 1.5)
	var away := start.origin - attacker
	away.y = 0.0
	away = away.normalized() if away.length() > 0.01 else start.basis.z
	# He falls to the side where there is more room.
	var side := away.cross(Vector3.UP).normalized()
	var right := _room(player, start.origin, side)
	var left := _room(player, start.origin, -side)
	var lean := 1.0 if right >= left else -1.0
	var way := (away * 0.75 + side * lean * 0.65).normalized()
	var thrown := way * minf(THROWN, maxf(_room(player, ground + Vector3.UP * 0.3, way) - 0.25, 0.0))
	var euler := start.basis.get_euler()
	var time := 0.0
	var landed := false
	while time < END:
		await get_tree().process_frame
		time += minf(get_process_delta_time(), 0.05)
		var height := lerpf(ground.y + FLOOR_HEIGHT, start.origin.y, _curve(HEIGHT, time))
		var eyes := Vector3(start.origin.x, height, start.origin.z) + thrown * _curve(BACK, time)
		# In this view a positive roll leans the head to the left.
		var tilt := -lean if side.dot(start.basis.x) > 0.0 else lean
		var turned := Basis(Vector3.UP, euler.y + deg_to_rad(_curve(TURN, time)) * tilt) \
				* Basis(Vector3.RIGHT, euler.x * (1.0 - smoothstep(0.2, 0.9, time)) + deg_to_rad(_curve(PITCH, time))) \
				* Basis(Vector3.BACK, deg_to_rad(_curve(ROLL, time)) * tilt)
		if time > LOOK_FROM:
			# Slowly up to the face above him, the head stays on the floor.
			var face := attacker + Vector3.UP * 1.45 - eyes
			var aim := Basis.looking_at(face, Vector3.UP) * Basis(Vector3.BACK, deg_to_rad(58.0) * tilt)
			turned = Basis(turned.get_rotation_quaternion().slerp(aim.get_rotation_quaternion(), smoothstep(LOOK_FROM, LOOK_FROM + LOOK_TIME, time) * 0.86))
		head.global_transform = Transform3D(turned, eyes)
		if not landed and time > 0.95:
			landed = true
			player.get_node("Footsteps")._step(false)


## How far it is to the next wall in this direction, at most two metres.
func _room(player: CharacterBody3D, from: Vector3, way: Vector3) -> float:
	return _hit(player, from, way * 2.0).distance_to(from)


func _hit(player: CharacterBody3D, from: Vector3, way: Vector3) -> Vector3:
	var ray := PhysicsRayQueryParameters3D.create(from, from + way, 1, [player.get_rid()])
	var found := player.get_world_3d().direct_space_state.intersect_ray(ray)
	return from + way if found.is_empty() else found.position


func _curve(points: Array, time: float) -> float:
	for i in points.size() - 1:
		if time < points[i + 1][0]:
			return lerpf(points[i][1], points[i + 1][1], smoothstep(points[i][0], points[i + 1][0], time))
	return points.back()[1]
