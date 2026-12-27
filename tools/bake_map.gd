extends SceneTree
# The map on which Granny and Grandpa walk, made from everything solid in the running game.
var hotel: Node3D
var wait := 0

func _initialize() -> void:
	hotel = load("res://hotel/hotel.tscn").instantiate()
	hotel.get_node("Enemies").set_script(null)
	for enemy in hotel.get_node("Enemies").get_children():
		enemy.free()
	root.add_child(hotel)

func _physics_process(_delta: float) -> bool:
	wait += 1
	if wait < 6:
		return false
	var map := NavigationMesh.new()
	map.geometry_parsed_geometry_type = NavigationMesh.PARSED_GEOMETRY_STATIC_COLLIDERS
	map.cell_size = 0.1
	map.cell_height = 0.05
	map.agent_height = 1.85
	map.agent_radius = 0.3
	map.agent_max_climb = 0.3
	map.agent_max_slope = 46.0
	map.region_min_size = 8.0
	map.region_merge_size = 20.0
	map.edge_max_length = 0.0
	map.edge_max_error = 1.3
	map.vertices_per_polygon = 6.0
	map.detail_sample_distance = 6.0
	map.detail_sample_max_error = 1.0
	var source := NavigationMeshSourceGeometryData3D.new()
	var count := 0
	for body in hotel.find_children("*", "StaticBody3D", true, false):
		if body is AnimatableBody3D or (body.collision_layer & 1) == 0:
			continue
		for shape: CollisionShape3D in body.find_children("*", "CollisionShape3D", false, false):
			var faces := PackedVector3Array()
			if shape.shape is ConcavePolygonShape3D:
				faces = shape.shape.get_faces()
				# The slopes of the upper stairs look down in the model, but are walked on.
				for i in range(0, faces.size(), 3):
					var normal := (faces[i + 2] - faces[i]).cross(faces[i + 1] - faces[i]).normalized()
					var at := (faces[i] + faces[i + 1] + faces[i + 2]) / 3.0
					if absf(at.x) < 4.8 and at.z > -9.5 and at.z < -4.8 and at.y > 2.0 and at.y < 4.5 and normal.y < -0.5 and normal.y > -0.97:
						faces.append_array([faces[i], faces[i + 2], faces[i + 1]])
						print("turned ", at.snapped(Vector3.ONE * 0.01), " ", snappedf(normal.y, 0.01))
			elif shape.shape is BoxShape3D:
				var box := BoxMesh.new()
				box.size = shape.shape.size
				faces = box.get_faces()
			else:
				print("other shape ", shape.shape)
				continue
			source.add_faces(faces, shape.global_transform)
			count += 1
	NavigationServer3D.bake_from_source_geometry_data(map, source)
	print("shapes ", count, " polygons ", map.get_polygon_count())
	keep_reachable(map)
	print("polygons that can be reached ", map.get_polygon_count(), " save ", ResourceSaver.save(map, "res://enemies/walk_map.res", ResourceSaver.FLAG_COMPRESS))
	return true

## Table tops and roofs go: only what is joined to the lobby, the garden, or the basement stays.
func keep_reachable(map: NavigationMesh) -> void:
	var points := map.get_vertices()
	var polygons := []
	var owner := {}
	var parent := []
	for i in map.get_polygon_count():
		polygons.append(map.get_polygon(i))
		parent.append(i)
	var find := func(a: int) -> int:
		while parent[a] != a:
			parent[a] = parent[parent[a]]
			a = parent[a]
		return a
	for i in polygons.size():
		var p: PackedInt32Array = polygons[i]
		for k in p.size():
			var e := Vector2i(mini(p[k], p[(k + 1) % p.size()]), maxi(p[k], p[(k + 1) % p.size()]))
			if owner.has(e):
				parent[find.call(i)] = find.call(owner[e])
			else:
				owner[e] = i
	var area := {}
	var middle := {}
	for i in polygons.size():
		var p: PackedInt32Array = polygons[i]
		var a := 0.0
		for k in range(1, p.size() - 1):
			a += (points[p[k]] - points[p[0]]).cross(points[p[k + 1]] - points[p[0]]).length() * 0.5
		var r: int = find.call(i)
		area[r] = area.get(r, 0.0) + a
		middle[r] = points[p[0]]
	for i in polygons.size():
		var c := Vector3.ZERO
		for v in polygons[i]:
			c += points[v]
		c /= polygons[i].size()
		if absf(c.x) < 4.8 and c.z > -11.2 and c.z < -3.8 and c.y > 0.15 and area[find.call(i)] > 20.0:
			print("stairs ", c.snapped(Vector3.ONE * 0.05), " in piece ", snappedf(area[find.call(i)], 0.1))
	map.clear_polygons()
	for r: int in area:
		if area[r] > 20.0:
			print("piece ", snappedf(area[r], 0.1), " at ", middle[r].snapped(Vector3.ONE * 0.1))
	for i in polygons.size():
		var r: int = find.call(i)
		if area[r] > 100.0:
			map.add_polygon(polygons[i])
