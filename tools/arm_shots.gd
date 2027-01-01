extends SceneTree
# Pictures of the arm in every pose. OUT: folder
var hotel: Node
var wait := 0
var n := -1
var poses := ["knob", "grab", "pinch", "point", "push"]

func _initialize() -> void:
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)

func _process(_delta: float) -> bool:
	# The game is still loading.
	if hotel != null and is_instance_valid(hotel.get_node("Enemies").get("_loading")):
		return false
	wait += 1
	if wait < 14:
		return false
	var player: CharacterBody3D = hotel.get_node("Player")
	var hunt := hotel.get_node("Enemies")
	var arm := player.get_node("Head/Camera3D/Arm")
	if n < 0:
		hunt._wake._head = Node3D.new()
		hunt._wake.process_mode = Node.PROCESS_MODE_DISABLED
		hunt.process_mode = Node.PROCESS_MODE_DISABLED
		for child in hunt.get_children():
			if child is CanvasLayer:
				child.hide()
			for sub in child.get_children():
				if sub is CanvasLayer:
					sub.hide()
		player.set_physics_process(false)
		player.get_node("Head/Camera3D/TurnBlur").process_mode = Node.PROCESS_MODE_DISABLED
		player.global_position = Vector3(1.4, 4.41, 1.92)
		player.rotation = Vector3(0, deg_to_rad(-50), 0)
		player.get_node("Head").transform = Transform3D(Basis.IDENTITY, Vector3(0, 1.58, 0))
	else:
		root.get_texture().get_image().save_jpg("%s/%s.jpg" % [OS.get_environment("OUT"), poses[n]], 0.92)
	n += 1
	if n >= poses.size():
		return true
	arm._put_away()
	arm._start(poses[n], func() -> Vector3: return player.get_node("Head/Camera3D").global_transform * Vector3(0.02, -0.06, -0.42), Callable(), n == 3)
	arm._time = arm.go_time
	arm._process(0.0)
	arm._process(0.0)
	arm.set_process(false)
	wait = 9
	return false
