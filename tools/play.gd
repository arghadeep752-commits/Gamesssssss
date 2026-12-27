extends SceneTree
# Plays the whole game by itself and checks every step. Run without a screen:
# godot --headless --fixed-fps 60 --path <game> -s play.gd ; PART=mission|enemies
var hotel: Node
var player: CharacterBody3D
var head: Node3D
var controls: Control
var hand: Node3D
var hunt: Node
var mission: Node
var bad := 0
var clock := 0.0

func _initialize() -> void:
	seed(int(OS.get_environment("SEED")) if OS.has_environment("SEED") else 1)
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)
	current_scene = hotel
	run()

func _process(delta: float) -> bool:
	clock += delta
	return false

func check(what: String, good: bool, more: Variant = "") -> void:
	if not good:
		bad += 1
	print("%7.2f %s %s %s" % [clock, "ok  " if good else "BAD ", what, more])

func seconds(s: float) -> void:
	var until := clock + s
	while clock < until:
		await physics_frame

func at(place: Vector3, look: Vector3) -> void:
	player.global_position = place
	player.velocity = Vector3.ZERO
	await physics_frame
	aim(look)
	await physics_frame
	await physics_frame
	aim(look)
	await physics_frame
	await physics_frame

func aim(look: Vector3) -> void:
	var way := look - head.global_position
	player.rotation.y = atan2(-way.x, -way.z)
	head.rotation = Vector3(atan2(way.y, Vector2(way.x, way.z).length()), 0, 0)

func floor_below(p: Vector3) -> float:
	var ray := PhysicsRayQueryParameters3D.create(p + Vector3.UP * 0.25, p + Vector3.DOWN * 5.0, 1, [player.get_rid()])
	var hit := player.get_world_3d().direct_space_state.intersect_ray(ray)
	return hit.position.y if not hit.is_empty() else p.y

func run() -> void:
	await process_frame
	player = hotel.get_node("Player")
	head = player.get_node("Head")
	controls = player.get_node("HUD/TouchControls")
	hand = head.get_node("Camera3D/Hand")
	hunt = hotel.get_node("Enemies")
	mission = hotel.get_node("Mission")
	await wake()
	match OS.get_environment("PART"):
		"enemies":
			await enemies()
		_:
			await things()
			await places()
			await locks()
	print("END bad=", bad, " time=", snappedf(clock, 0.1))
	quit()

func wake() -> void:
	var highest := 0.0
	while not hunt._ready_to_hunt and clock < 40.0:
		await physics_frame
		highest = maxf(highest, head.global_position.y)
	check("woke up", hunt._ready_to_hunt, "eyes %s feet %s yaw %.0f" % [head.global_position.snapped(Vector3.ONE * 0.01), player.global_position.snapped(Vector3.ONE * 0.01), rad_to_deg(player.rotation.y)])
	check("controls shown", controls.visible and controls.process_mode == Node.PROCESS_MODE_INHERIT)
	await seconds(0.5)
	check("message", mission._messages.is_shown())

func things() -> void:
	hunt._ready_to_hunt = false
	for enemy in hunt._enemies:
		enemy.global_position = Vector3(0, 40, 0)
	# Walking
	await at(Vector3(4.0, 4.41, 4.0), Vector3(4.0, 5.9, -3.0))
	var from := player.global_position
	controls.move = Vector2(0, -1)
	await seconds(1.0)
	controls.move = Vector2.ZERO
	check("walks", absf(from.distance_to(player.global_position) - 2.44) < 0.25, from.distance_to(player.global_position))
	await seconds(0.3)
	player._on_crouch_pressed()
	await seconds(0.4)
	check("crouches", player.is_crouching, head.position.y)
	player._on_crouch_pressed()
	await seconds(0.4)
	check("stands", not player.is_crouching, head.position.y)
	# Every door from both sides
	for door in hotel.get_node("Doors").get_children():
		var mid := Vector3.ZERO
		for leaf in door._leaves:
			var body: Node3D = leaf[0]
			mid += body.to_global(Vector3(leaf[3] * 0.85, 1.0, 0.0)) / door._leaves.size()
		var hold: Vector3 = door._leaves[0][0].to_global(Vector3(door._leaves[0][3] * 0.8, 1.05, 0.0))
		var out: Vector3 = door._leaves[0][0].global_basis.z
		for side: float in [1.0, -1.0]:
			await at(Vector3(hold.x, mid.y - 1.0, hold.z) + out * side * 1.15, hold)
			check("%s hand %d" % [door.name, side], controls.hand_shown)
			var was: float = door.open
			controls.hand_pressed.emit()
			await seconds(1.9)
			check("%s moves %d" % [door.name, side], absf(door.open - was) > 0.99, door.open)
	# Lift
	var lift := hotel.get_node("Lift")
	await at(Vector3(7.0, 0.01, -3.9), Vector3(7.0, 1.1, -5.6))
	await seconds(0.5)
	if lift.open < 0.5:
		check("lift hand", controls.hand_shown)
		controls.hand_pressed.emit()
		await seconds(2.4)
	check("lift open", lift.open > 0.99, lift.open)
	controls.move = Vector2(0, -1)
	await seconds(1.0)
	controls.move = Vector2.ZERO
	check("in the lift", lift.is_inside(player.global_position), player.global_position)
	for floor_index: int in [2, 0, 1]:
		lift._on_button(floor_index)
		await seconds(12.0)
		check("lift to %d" % floor_index, lift.current == floor_index and absf(player.global_position.y - lift.FLOORS[floor_index]) < 0.1 and lift.open > 0.9, "%s open %.2f" % [player.global_position, lift.open])

func places() -> void:
	for place in hotel.get_node("Hiding").get_children():
		if not place.has_method("hides_player"):
			continue
		var feet: Vector3 = place.front.origin
		feet.y -= 1.56
		await at(feet + Vector3.UP * 0.02, place.to_global(Vector3(0, 0.0, 0)) if place.kind == "bed" else place.inside.origin + Vector3.DOWN * 0.5)
		var shown: bool = controls.hand_shown
		if not shown:
			for y: float in [-0.6, -0.3, 0.0, 0.3, 0.6, 0.9, 1.2]:
				aim(place.global_position + Vector3.UP * y)
				await seconds(0.1)
				shown = shown or controls.hand_shown
				if shown:
					break
		check("hide %s hand" % place.name, shown, "%s look %s" % [player.global_position.snapped(Vector3.ONE * 0.01), place.kind])
		controls.hand_pressed.emit()
		await seconds(3.2)
		check("hide %s in" % place.name, place.hides_player() and controls.hand_shown, head.global_position.snapped(Vector3.ONE * 0.01))
		controls.hand_pressed.emit()
		await seconds(3.2)
		check("hide %s out" % place.name, player.hiding_place == null and player.is_physics_processing(), player.global_position.snapped(Vector3.ONE * 0.01))

func fetch(kind: String) -> void:
	var item: Node3D = null
	for node in hotel.find_children("*", "RigidBody3D", true, false):
		if "kind" in node and node.kind == kind and not node.carried:
			item = node
	if item == null:
		check("find " + kind, false)
		return
	var box: AABB = item.get_node("Mesh").mesh.get_aabb()
	var mid: Vector3 = item.to_global(box.get_center())
	for i in 24:
		var way := Vector3(sin(i * TAU / 12.0), 0, cos(i * TAU / 12.0)) * (0.95 if i < 12 else 1.4)
		var feet := mid + way
		var level := 4.4 if mid.y > 3.0 else (-3.6 if mid.y < -1.0 else (0.0 if absf(mid.x) < 22.0 and absf(mid.z) < 15.0 else -0.45))
		var space := player.get_world_3d().direct_space_state
		var query := PhysicsShapeQueryParameters3D.new()
		query.shape = player._capsule
		query.transform = Transform3D(Basis.IDENTITY, Vector3(feet.x, level + 0.95, feet.z))
		query.collision_mask = 1
		query.exclude = [player.get_rid()]
		if not space.intersect_shape(query, 1).is_empty():
			continue
		await at(Vector3(feet.x, level + 0.05, feet.z), mid)
		if controls.hand_shown and controls.aimed_title == item.title:
			controls.hand_pressed.emit()
			await seconds(1.3)
			check("take " + kind, hand.item == item, item.global_position.snapped(Vector3.ONE * 0.01))
			return
	check("reach " + kind, false, "%s" % mid)

func lock(part: String) -> void:
	var gate_lock: Node3D = mission._locks[part]
	var target: Vector3 = gate_lock.to_global(gate_lock.place_on_gate())
	await at(Vector3(clampf(target.x, -0.5, 0.5), -0.42, 44.75), target)
	if not controls.hand_shown:
		check("lock %s hand" % part, false)
		return
	controls.hand_pressed.emit()

func locks() -> void:
	check("without a tool", true)
	await lock("chain")
	await seconds(1.0)
	check("needs", mission._messages.is_shown() and mission._left == 5)
	await fetch("crowbar")
	for i in 3:
		await lock("plank_%d" % (i + 1) if i > 0 else "plank_1")
		await seconds(2.5)
	check("planks", mission._planks == 0 and mission._left == 4, mission._left)
	await fetch("cutter")
	await lock("chain")
	await seconds(3.0)
	check("chain", mission._left == 3)
	await fetch("small_key")
	await lock("padlock")
	await seconds(4.0)
	check("padlock", mission._left == 2)
	await fetch("battery")
	await lock("code")
	await seconds(2.5)
	check("battery in", mission._power)
	await fetch("note")
	await lock("code")
	await seconds(1.2)
	check("typing", mission._typing, mission.code)
	for wrong: bool in [true, false]:
		for i in 4:
			var digit: int = mission.code[i]
			if wrong:
				digit = (digit + 1) % 10
			await tap_key(str(digit))
			await seconds(0.35)
		await seconds(1.3 if wrong else 2.6)
	check("code", mission._left == 1 and not mission._typing, mission._left)
	await fetch("wrench")
	await lock("case")
	await seconds(4.5)
	check("plate off", mission._nuts.is_empty())
	await fetch("big_key")
	await lock("case")
	await seconds(4.0)
	check("all locks", mission._left == 0)
	var film: Node = null
	for child in mission.get_children():
		if child.has_method("hermite"):
			film = child
	check("film starts", film != null)
	if film == null:
		return
	await seconds(17.0)
	print("   camera ", head.global_position.snapped(Vector3.ONE * 0.01), " fov ", head.get_node("Camera3D").fov, " enemies ", hunt._enemies.map(func(e: Node3D) -> Vector3: return e.global_position.snapped(Vector3.ONE * 0.01)))
	await seconds(8.0)
	check("film ended", film._ended, head.global_position)

func tap_key(key: String) -> void:
	var camera: Camera3D = head.get_node("Camera3D")
	var touch := InputEventScreenTouch.new()
	touch.pressed = true
	for row in 4:
		for column in 3:
			if mission.KEYS[row][column] == key:
				touch.position = camera.unproject_position(mission._gate.to_global(mission.PAD + Vector3(-(column - 1) * 0.034, 0.030 - row * 0.0285, -0.079)))
	mission._input(touch)
	await process_frame

func enemies() -> void:
	for enemy in hunt._enemies:
		print("start ", enemy.name, " ", enemy.global_position)
	# Out of sight, in a corner of the basement of the garden
	player.global_position = Vector3(0, 60, 0)
	player.set_physics_process(false)
	var last := {}
	var still := {}
	var walked := {}
	var floors := {}
	var rides := 0
	var riding := false
	for enemy in hunt._enemies:
		last[enemy] = enemy.global_position
		still[enemy] = 0.0
		walked[enemy] = 0.0
		floors[enemy] = {}
	var until := clock + 900.0
	var worst := 0.0
	while clock < until:
		await physics_frame
		for enemy in hunt._enemies:
			var step: float = enemy.global_position.distance_to(last[enemy])
			walked[enemy] += step
			still[enemy] = 0.0 if step > 0.002 else still[enemy] + 1.0 / 60.0
			if still[enemy] > worst:
				worst = still[enemy]
			if still[enemy] > 25.0 and fmod(still[enemy], 25.0) < 0.02:
				print("   still ", enemy.name, " ", enemy.global_position, " state ", enemy.state)
			last[enemy] = enemy.global_position
			var key := "%d%s" % [hunt.floor_of(enemy.global_position), "o" if enemy.global_position.y < -0.3 and enemy.global_position.y > -0.6 else ""]
			floors[enemy][key] = floors[enemy].get(key, 0.0) + 1.0 / 60.0
		var now: bool = hunt._lift_user != null
		if now and not riding:
			rides += 1
		riding = now
	for enemy in hunt._enemies:
		check(enemy.name + " patrols", walked[enemy] > 300.0, "%.0f m, floors %s" % [walked[enemy], floors[enemy]])
	print("   longest still ", worst, " lift users ", rides)
	# Chase
	hunt._enemies[1].hold()
	var granny: Node3D = hunt._enemies[0]
	granny.reset()
	granny.global_position = Vector3(0, 0, 8)
	granny.rotation.y = 0.0
	player.set_physics_process(true)
	await at(Vector3(0, 0.01, 1.0), Vector3(0, 1.6, 8))
	var began := clock
	while not granny.is_chasing() and clock < began + 8.0:
		await physics_frame
	check("Granny sees him", granny.is_chasing(), clock - began)
	while hunt._ready_to_hunt and clock < began + 30.0:
		await physics_frame
	check("caught", not hunt._ready_to_hunt, clock - began)
	var lowest := 9.0
	while not hunt._ready_to_hunt and clock < began + 60.0:
		await physics_frame
		lowest = minf(lowest, head.global_position.y)
	check("woke up again", hunt._ready_to_hunt and player.global_position.y > 4.0, "%.1f s, head was at %.2f, now %s" % [clock - began, lowest, player.global_position])
	# He escapes into a wardrobe
	for place in hotel.get_node("Hiding").get_children():
		if place.has_method("hides_player") and place.kind == "wardrobe":
			player.global_position = place.front.origin - Vector3.UP * 1.56
			granny.global_position = NavigationServer3D.map_get_closest_point(hunt._map, player.global_position + place.front.basis * Vector3(0, 0, -5.0))
			place.use()
			await seconds(20.0)
			print("   hidden in ", place.name, " still there: ", player.hiding_place == place, " granny ", granny.global_position.snapped(Vector3.ONE * 0.1), " state ", granny.state)
			break
