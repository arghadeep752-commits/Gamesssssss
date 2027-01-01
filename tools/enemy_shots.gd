extends SceneTree
# Pictures of Granny and Grandpa in every animation. OUT: folder
var hotel: Node
var wait := 0
var n := -1
var list := []

func _initialize() -> void:
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)
	for who in ["Granny", "Grandpa"]:
		for clip in ["idle", "walk", "look", "hit"]:
			list.append([who, clip])

func _process(_delta: float) -> bool:
	# The game is still loading.
	if hotel != null and is_instance_valid(hotel.get_node("Enemies").get("_loading")):
		return false
	wait += 1
	if wait < 12:
		return false
	var player: CharacterBody3D = hotel.get_node("Player")
	var hunt := hotel.get_node("Enemies")
	if n < 0:
		hunt._wake._head = Node3D.new()
		hunt._wake.process_mode = Node.PROCESS_MODE_DISABLED
		hunt.set_physics_process(false)
		for child in hunt.get_children():
			if child is CanvasLayer:
				child.hide()
			for sub in child.get_children():
				if sub is CanvasLayer:
					sub.hide()
		player.set_physics_process(false)
		player.get_node("Head/Camera3D").rotation = Vector3.ZERO
		player.get_node("Head/Camera3D/TurnBlur").process_mode = Node.PROCESS_MODE_DISABLED
		player.get_node("Head/Camera3D/TurnBlur").hide()
		player.global_position = Vector3(-14, 4.41, -3.4)
		player.rotation = Vector3(0, deg_to_rad(-90), 0)
		player.get_node("Head").transform = Transform3D(Basis(Vector3.RIGHT, deg_to_rad(-14)), Vector3(0, 1.58, 0))
	else:
		root.get_texture().get_image().save_jpg("%s/%s_%s.jpg" % [OS.get_environment("OUT"), list[n][0], list[n][1]], 0.92)
	n += 1
	if n >= list.size():
		return true
	var clips := {"idle": "idle_clip", "walk": "walk_clip", "look": "look_clip", "hit": "hit_clip"}
	for who in ["Granny", "Grandpa"]:
		var enemy := hunt.get_node(who)
		enemy.global_position = Vector3(-12.2, 4.4, -3.4) if who == list[n][0] else Vector3(0, -3.6, 8)
		enemy.rotation.y = deg_to_rad(70)
		if who == list[n][0]:
			enemy._animation.play(enemy.get(clips[list[n][1]]))
			enemy._animation.speed_scale = 0.0
			enemy._animation.seek(0.62, true)
			enemy.state = enemy.State.WAIT
			enemy._light.clear()
			enemy._light_clock = 0.0
			if enemy.has_method("_show_up"):
				enemy._show_up(true)
			enemy._update_light(0.1)
	wait = 7
	return false
