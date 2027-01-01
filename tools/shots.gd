extends SceneTree
# Pictures of the running game from chosen places. SHOTS: list of [name, x, y, z, yaw, pitch] as JSON.
var hotel: Node
var list: Array
var n := -1
var wait := 0
var out := ""
var cam: Camera3D

func _initialize() -> void:
	list = JSON.parse_string(OS.get_environment("SHOTS"))
	out = OS.get_environment("OUT")
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)

func _process(_delta: float) -> bool:
	# The game is still loading.
	if hotel != null and is_instance_valid(hotel.get_node("Enemies").get("_loading")):
		return false
	wait += 1
	if wait < 12:
		return false
	var player: CharacterBody3D = hotel.get_node("Player")
	var enemies := hotel.get_node("Enemies")
	if n < 0:
		enemies.process_mode = Node.PROCESS_MODE_DISABLED
		enemies._wake._head = Node3D.new()
		for child in enemies.get_children():
			if child is CanvasLayer:
				child.hide()
			for sub in child.get_children():
				if sub is CanvasLayer:
					sub.hide()
		player.set_physics_process(false)
		player.get_node("Head/Camera3D").rotation = Vector3.ZERO
		player.get_node("HUD/TouchControls").show()
		player.get_node("Head/Camera3D/TurnBlur").process_mode = Node.PROCESS_MODE_DISABLED
		player.get_node("Head/Camera3D/TurnBlur").hide()
	if n >= 0:
		root.get_texture().get_image().save_jpg("%s/%s.jpg" % [out, list[n][0]], 0.92)
	n += 1
	if n >= list.size():
		return true
	var s: Array = list[n]
	player.global_position = Vector3(s[1], s[2], s[3])
	player.rotation = Vector3(0, deg_to_rad(s[4]), 0)
	player.get_node("Head").transform = Transform3D(Basis(Vector3.RIGHT, deg_to_rad(s[5])), Vector3(0, 1.58, 0))
	if s.size() > 6:
		hotel.get_node("Doors/" + s[6])._turn(1.0)
		hotel.get_node("Doors").changed.emit()
	wait = 8
	return false
