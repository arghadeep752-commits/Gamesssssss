extends SceneTree
# Does anything vanish because of seen.res? Random places, with and without it.
var hotel: Node

func _initialize() -> void:
	seed(7)
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)
	_run()

func _run() -> void:
	while hotel.get_node("Enemies")._loading == null or is_instance_valid(hotel.get_node("Enemies")._loading):
		await process_frame
	for i in 10:
		await process_frame
	var player: CharacterBody3D = hotel.get_node("Player")
	var hunt := hotel.get_node("Enemies")
	hunt._wake._head = Node3D.new()
	hunt.process_mode = Node.PROCESS_MODE_DISABLED
	for enemy in hunt.get_children():
		if enemy is Node3D:
			enemy.hide()
	for layer in root.find_children("*", "CanvasLayer", true, false):
		layer.hide()
	for node in hotel.get_children():
		if node is RigidBody3D:
			node.hide()
	player.set_physics_process(false)
	hotel.set_process(false)
	for door in hotel.get_node("Doors").get_children():
		door._turn(1.0)
		door.open = 1.0
	hotel.get_node("Doors").changed.emit()
	var found := {}
	for i in 2:
		found.merge(load("/tmp/seen_%d.res" % i).get_meta("found"))
	var spots := found.keys()
	var bad := 0
	var head: Node3D = player.get_node("Head")
	var space: PhysicsDirectSpaceState3D = player.get_world_3d().direct_space_state
	var count := int(OS.get_environment("COUNT"))
	var draws := [0, 0]
	for n in count:
		var spot: Vector3 = spots.pick_random()
		var at := spot + Vector3(randf_range(-0.5, 0.5), 0.0, randf_range(-0.5, 0.5))
		if not space.intersect_ray(PhysicsRayQueryParameters3D.create(spot, at + (at - spot).normalized() * 0.3, 1)).is_empty():
			at = spot
		var ground := space.intersect_ray(PhysicsRayQueryParameters3D.create(at, at - Vector3.UP * 2.2, 1))
		if ground.is_empty():
			continue
		player.global_position = ground.position
		player.rotation = Vector3(0, randf() * TAU, 0)
		head.transform = Transform3D(Basis(Vector3.RIGHT, randf_range(-0.5, 0.4)), Vector3(0, at.y - ground.position.y, 0))
		player.get_node("Head/Camera3D").transform = Transform3D.IDENTITY
		var pictures := []
		var cell: Vector3i
		for k in 2:
			hotel._cell = Vector3i(999, 0, 0)
			hotel._process(0.0)
			hotel._process(0.0)
			hotel.get_node("Outside")._process(0.0)
			if k == 1:
				cell = hotel._cell
				for piece in hotel._pieces:
					piece.layers = 1
			await RenderingServer.frame_post_draw
			draws[k] += RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)
			pictures.append(root.get_texture().get_image())
		var a: Image = pictures[0]
		var b: Image = pictures[1]
		a.convert(Image.FORMAT_RGB8)
		b.convert(Image.FORMAT_RGB8)
		var da := a.get_data()
		var db := b.get_data()
		var wrong := 0
		for i in range(0, da.size(), 3):
			if absi(da[i] - db[i]) + absi(da[i + 1] - db[i + 1]) + absi(da[i + 2] - db[i + 2]) > 24:
				wrong += 1
		if wrong > 4:
			bad += 1
			if OS.get_environment("ALL") != "" or bad <= 30: print("%d wrong points at %s yaw %.0f area %s cell %s" % [wrong, at, player.rotation_degrees.y, hotel._area, cell])
			if wrong > 400:
				a.save_png("/tmp/big_%d_a.png" % n)
				b.save_png("/tmp/big_%d_b.png" % n)
	print("LOOK %d of %d places wrong, triangles %d k instead of %d k" % [bad, count, draws[0] / count / 1000, draws[1] / count / 1000])
	quit()
