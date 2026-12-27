extends "res://play_base.gd"
# Pictures of moments of the game: OUT=dir godot --path . --fixed-fps 60 -s film.gd
var out := OS.get_environment("OUT")

func picture(title: String) -> void:
	root.disable_3d = false
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_jpg("%s/%s.jpg" % [out, title], 0.92)
	root.disable_3d = true

func until(time: float) -> void:
	while clock < time:
		await process_frame

func run() -> void:
	await process_frame
	player = hotel.get_node("Player")
	head = player.get_node("Head")
	controls = player.get_node("HUD/TouchControls")
	hand = head.get_node("Camera3D/Hand")
	hunt = hotel.get_node("Enemies")
	mission = hotel.get_node("Mission")
	root.disable_3d = true
	var began := clock
	while hunt._bedroom_door == null:
		await physics_frame
	began = clock
	for t: Array in [[1.5, "wake1"], [3.5, "wake2"], [5.4, "wake3"], [7.2, "wake4"], [8.6, "wake5"]]:
		await until(began + t[0])
		await picture(t[1])
	while not hunt._ready_to_hunt:
		await physics_frame
	await seconds(1.2)
	await picture("tell")
	hunt._ready_to_hunt = false
	for enemy in hunt._enemies:
		enemy.global_position = Vector3(0, 40, 0)
	var door := hotel.get_node("Doors/Door103")
	var hold: Vector3 = door._leaves[0][0].to_global(Vector3(0.88, 1.05, 0.0))
	await at(Vector3(hold.x + 0.1, 4.41, hold.z + 1.0), hold)
	await picture("door1")
	controls.hand_pressed.emit()
	await seconds(0.35)
	await picture("door2")
	await seconds(0.45)
	await picture("door3")
	await seconds(1.5)
	await at(Vector3(7.0, 0.01, -3.9), Vector3(7.0, 1.1, -5.6))
	await picture("lift1")
	controls.hand_pressed.emit()
	await seconds(2.5)
	await at(Vector3(7.0, 0.01, -6.3), Vector3(6.3, 1.3, -5.1))
	await seconds(0.3)
	await picture("lift2")
	var wardrobe: Node3D = hotel.get_node("Hiding/Wardrobe_lobby")
	await at(wardrobe.front.origin + Vector3.DOWN * 1.55, wardrobe.inside.origin + Vector3.DOWN * 0.4)
	await picture("ward1")
	wardrobe.use()
	await seconds(1.0)
	await picture("ward2")
	await seconds(2.0)
	await picture("ward3")
	wardrobe.use()
	await seconds(3.0)
	await fetch("note", true)
	await seconds(0.5)
	await picture("note")
	await fetch("crowbar", true)
	await seconds(0.5)
	await picture("crowbar")
	await at(Vector3(0.0, -0.42, 43.6), Vector3(0.0, 0.7, 46.0))
	await picture("gate1")
	await lock("plank_1")
	await seconds(0.5)
	await picture("gate2")
	await seconds(3.0)
	mission._power = true
	mission._show_digits()
	mission._digits.set_shader_parameter("strength", 1.0)
	mission._locks["plank_2"].finish()
	mission._locks["plank_3"].finish()
	mission._parts["plank_2"].hide()
	mission._parts["plank_3"].hide()
	await seconds(0.3)
	mission._start_typing()
	await seconds(1.2)
	mission._press("4")
	await seconds(0.4)
	await picture("code")
	mission.stop_typing()
	# Granny comes
	await at(Vector3(0, 0.01, 1.0), Vector3(0, 1.4, 8))
	for enemy in hunt._enemies:
		enemy.reset()
	hunt._ready_to_hunt = true
	var granny: Node3D = hunt._enemies[0]
	granny.global_position = Vector3(0, 0, 6)
	granny.rotation.y = 0.0
	hunt._enemies[1].global_position = Vector3(1.2, 0, 7)
	hunt._enemies[1].rotation.y = 0.0
	await seconds(1.2)
	await picture("chase")
	while hunt._ready_to_hunt:
		await physics_frame
	await seconds(0.6)
	await picture("hit")
	await seconds(1.0)
	await picture("fall")
	await seconds(1.2)
	await picture("floor")
	while not hunt._ready_to_hunt:
		await physics_frame
	# The end
	await at(Vector3(0.0, -0.42, 44.6), Vector3(0.0, 1.0, 46.0))
	mission._left = 1
	for title: String in mission._parts:
		if title in ["chain", "padlock", "shackle", "cover"]:
			mission._parts[title].hide()
	mission._broken()
	await seconds(0.95 + 1.1 + 1.8)
	await picture("end1")
	await seconds(4.5)
	await picture("end2")
	await seconds(10.4)
	await picture("end3")
	await seconds(4.5)
	await picture("end4")
	print("END")
	quit()
