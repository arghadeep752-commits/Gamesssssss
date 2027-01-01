extends SceneTree
# Draw calls and triangles at chosen places. SHOTS as in shots.gd.
var hotel: Node
var list: Array
var n := -1
var wait := 0
var start := Time.get_ticks_msec()

func _initialize() -> void:
	list = JSON.parse_string(OS.get_environment("SHOTS"))
	hotel = load("res://hotel/hotel.tscn").instantiate()
	print("load ", Time.get_ticks_msec() - start)
	start = Time.get_ticks_msec()
	root.add_child(hotel)
	print("ready ", Time.get_ticks_msec() - start)

func _process(_delta: float) -> bool:
	# The game is still loading.
	if hotel != null and is_instance_valid(hotel.get_node("Enemies").get("_loading")):
		return false
	wait += 1
	if wait < 10:
		return false
	var player: CharacterBody3D = hotel.get_node("Player")
	if n < 0:
		player.set_physics_process(false)
		hotel.get_node("Enemies")._wake._head = Node3D.new()
		if OS.get_environment("NOENEMY") != "":
			for enemy in hotel.get_node("Enemies").get_children():
				if enemy is Node3D: enemy.hide()
	if n >= 0:
		var v := root.get_viewport_rid()
		print("%-9s draws %4d  triangles %4dk  objects %4d" % [list[n][0],
				RenderingServer.viewport_get_render_info(v, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME),
				RenderingServer.viewport_get_render_info(v, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME) / 1000,
				RenderingServer.viewport_get_render_info(v, RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_OBJECTS_IN_FRAME)])
		if OS.get_environment("KINDS") != "":
			by_kind()
	n += 1
	if n >= list.size():
		print("textures %d MB, buffers %d MB" % [RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TEXTURE_MEM_USED) >> 20, RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_BUFFER_MEM_USED) >> 20])
		return true
	var s: Array = list[n]
	player.global_position = Vector3(s[1], s[2], s[3])
	player.rotation = Vector3(0, deg_to_rad(s[4]), 0)
	player.get_node("Head").transform = Transform3D(Basis(Vector3.RIGHT, deg_to_rad(s[5])), Vector3(0, 1.58, 0))
	wait = 5
	return false


# What is in the picture, by part of the game (boxes against the view, full detail).
func by_kind() -> void:
	var planes := root.get_camera_3d().get_frustum()
	var sums := {}
	for node: GeometryInstance3D in hotel.find_children("*", "GeometryInstance3D", true, false):
		if not node.is_visible_in_tree() or node.layers == 0:
			continue
		var box: AABB = node.global_transform * node.get_aabb()
		var out := false
		for plane in planes:
			var near := box.position + Vector3(box.size.x if plane.normal.x < 0 else 0.0, box.size.y if plane.normal.y < 0 else 0.0, box.size.z if plane.normal.z < 0 else 0.0)
			if plane.is_point_over(near):
				out = true
		if out:
			continue
		var path := String(hotel.get_path_to(node)).split("/")
		var key := path[0]
		if key in ["Model", "Outside"]:
			key += "/" + (path[1] if path[0] == "Model" else path[1] + "/" + ("Own" if path[-1] == "Own" else ("P" if path[-1].begins_with("P_") else path[-1]))).left(40)
		elif key == "Enemies" and path.size() > 1:
			key += "/" + path[1]
		if node is MultiMeshInstance3D:
			key += " multi"
		if node is VisualInstance3D and not (node is MeshInstance3D or node is MultiMeshInstance3D):
			key += " " + node.get_class()
		var mesh: Mesh = node.mesh if node is MeshInstance3D else (node.multimesh.mesh if node is MultiMeshInstance3D else null)
		var tris := 0
		var draws := 1
		if mesh != null:
			draws = mesh.get_surface_count()
			for i in draws:
				tris += (mesh.surface_get_array_index_len(i) if mesh is ArrayMesh and mesh.surface_get_array_index_len(i) > 0 else mesh.surface_get_arrays(i)[0].size()) / 3
			if node is MultiMeshInstance3D:
				tris *= node.multimesh.instance_count
		var sum: Array = sums.get_or_add(key, [0, 0])
		sum[0] += draws
		sum[1] += tris
	var keys := sums.keys()
	keys.sort_custom(func(a: String, b: String) -> bool: return sums[a][1] > sums[b][1])
	for key: String in keys.slice(0, 26):
		print("      draws %-46s %3d  %6d" % [key, sums[key][0], sums[key][1]])
