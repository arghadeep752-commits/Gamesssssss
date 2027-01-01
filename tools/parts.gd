extends Node
## What the parts of a picture cost. Everything is drawn two and four times more, so
## that the limit of 30 pictures a second does not matter. Only for tests.

const PLACES := {"lobby2": [0, 0.01, -3, 180, 0], "stairs": [0, 2.2, -8.9, 180, -10], "west": [-26, -0.45, 20, 60, 0], "garden": [3.5, -0.45, 38, 22, 5]}
@export var fresh := false
@export var variants := false
var hotel: Node
var player: Node3D
var views := []


func _ready() -> void:
	if fresh:
		_clear("user://shader_cache")
	hotel = load("res://hotel/hotel.tscn").instantiate()
	add_child(hotel)
	var hunt := hotel.get_node("Enemies")
	hunt._loading.tell = true
	while not hunt._ready_to_hunt:
		await get_tree().process_frame
	player = hotel.get_node("Player")
	player.set_physics_process(false)
	hunt.set_physics_process(false)
	for i in 4:
		var view := SubViewport.new()
		view.size = get_viewport().size
		add_child(view)
		var camera := Camera3D.new()
		camera.fov = 55.0
		camera.far = 170.0
		view.add_child(camera)
		views.append(view)
	await row("all")
	if variants:
		await shader("res://hotel/surfaces.gdshader", "rooms not anisotropic", "_anisotropic", "")
		await shader("res://hotel/surfaces.gdshader", "rooms without grade", "ALBEDO = night_grade(mix(night_air, result, clear_), SCREEN_UV, OUTPUT_IS_SRGB)", "ALBEDO = mix(night_air, result, clear_)")
		await shader("res://hotel/surfaces.gdshader", "rooms in one colour", "ALBEDO = night_grade(mix(night_air, result, clear_), SCREEN_UV, OUTPUT_IS_SRGB)", "ALBEDO = tint * 0.2", true)
		await shader("res://hotel/outside/ground.gdshader", "ground not anisotropic", "_anisotropic", "")
		await shader("res://hotel/outside/plant.gdshader", "plants not cut out", "discard;", "")
		await shader("res://hotel/outside/glass.gdshader", "sky in one colour", "night_grade(night_photo_light(texture(photo, UV).rgb), SCREEN_UV, false)", "vec3(0.1)")
		await row("all again")
	var out: Node = hotel.get_node("Outside")
	var all := hotel.find_children("*", "GeometryInstance3D", true, false)
	await without("no things", all.filter(func(n: Node) -> bool: return n.get_parent() is RigidBody3D or n.get_parent().name == "Highlight"))
	await without("no enemies", hotel.get_node("Enemies").find_children("*", "GeometryInstance3D", true, false))
	await without("no halos and beams", all.filter(func(n: Node) -> bool: return n.name.begins_with("Halo") or n.name.begins_with("Beam")))
	await without("no firs", all.filter(func(n: Node) -> bool: return "firs" in n.name))
	await without("no grass, ferns", all.filter(func(n: Node) -> bool: return "grass" in n.name or "ferns" in n.name))
	await without("no trees, ivy", all.filter(func(n: Node) -> bool: return n.name.begins_with("Own") and not n.get_parent().name.ends_with("ground") and not n.get_parent().name.ends_with("far")))
	await without("no sky", [hotel.get_node("Sky")])
	await without("no ground", all.filter(func(n: Node) -> bool: return n.name.begins_with("Own")))
	await without("no gate, doors, lift", hotel.get_node("Mission")._gate.find_children("*", "GeometryInstance3D", true, false) + hotel.get_node("Doors").find_children("*", "GeometryInstance3D", true, false) + hotel.get_node("Lift").find_children("*", "GeometryInstance3D", true, false))
	await without("no outside", out.find_children("*", "GeometryInstance3D", true, false))
	await without("nothing", all)
	print("parts end")


func shader(path: String, title: String, old: String, new: String, whole := false) -> void:
	var made: Shader = load(path)
	var before := made.code
	made.code = before.replace(old, new)
	if whole:
		var a := before.find("void fragment() {") + 17
		made.code = before.substr(0, a) + "\n\t" + new + ";\n}\n"
	await row(title)
	made.code = before


func without(title: String, nodes: Array) -> void:
	for node: GeometryInstance3D in nodes:
		node.transparency = 0.0
		node.scale = Vector3.ONE * 0.0001
		node.extra_cull_margin = 0.0
		node.custom_aabb = AABB(Vector3(0, -900000, 0), Vector3.ONE)
	await row(title)


func row(title: String) -> void:
	var line := ""
	for place: String in PLACES:
		var p: Array = PLACES[place]
		player.global_position = Vector3(p[0], p[1], p[2])
		player.rotation.y = deg_to_rad(p[3])
		player.get_node("Head").rotation = Vector3(deg_to_rad(p[4]), 0, 0)
		var times := []
		for many: int in [2, 4]:
			for i in 4:
				views[i].render_target_update_mode = SubViewport.UPDATE_ALWAYS if i < many else SubViewport.UPDATE_DISABLED
				views[i].get_child(0).global_transform = get_viewport().get_camera_3d().global_transform
			for i in 5:
				await get_tree().process_frame
			var from := Time.get_ticks_usec()
			var pictures := 0
			while Time.get_ticks_usec() - from < 1000000 or pictures < 5:
				await get_tree().process_frame
				pictures += 1
			times.append((Time.get_ticks_usec() - from) / 1000.0 / pictures)
		line += "  %s %5.1f" % [place, (times[1] - times[0]) / 2.0]
	print("%-22s%s" % [title, line])


func _clear(path: String) -> void:
	var folder := DirAccess.open(path)
	if folder == null:
		print("no cache at ", path)
		return
	for file in folder.get_files():
		folder.remove(file)
	for sub in folder.get_directories():
		_clear(path.path_join(sub))
