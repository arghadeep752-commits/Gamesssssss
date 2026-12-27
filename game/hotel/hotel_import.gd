@tool
extends EditorScenePostImport
## Runs whenever hotel.glb is imported. The model has door leaves that always
## stand open. They are taken out here, because doors.gd puts doors in their
## place that can move.

## [mesh, hinge, angle of the leaf in degrees, width, height]
const OLD_LEAVES := [
	["Z_r101", Vector3(-14.55, 4.406, -1.65), -98.0, 1.088, 2.238],
	["Z_r103", Vector3(3.45, 4.406, -1.65), -98.0, 1.088, 2.238],
	["Z_r106", Vector3(-9.55, 4.406, -5.15), 98.0, 1.088, 2.238],
	["Z_r107", Vector3(13.55, 4.406, -5.15), 82.0, 1.088, 2.238],
	["Z_kit", Vector3(-9.15, 0.006, -13.6), 190.0, 1.188, 2.188],
	["Z_lib", Vector3(9.15, 0.006, -13.6), 350.0, 1.188, 2.188],
	["Z_rest", Vector3(-15.75, 0.006, -3.15), 97.0, 0.74, 2.288],
	["Z_rest", Vector3(-14.25, 0.006, -3.15), 83.0, 0.74, 2.288],
	["Z_lib", Vector3(14.1, 0.006, -3.15), -97.0, 0.89, 2.388],
	["Z_lib", Vector3(15.9, 0.006, -3.15), 277.0, 0.89, 2.388],
	["Z_lobby", Vector3(-1.2, 0.006, 15.1), 0.0, 1.195, 2.89],
	["Z_lobby", Vector3(1.2, 0.006, 15.1), 180.0, 1.195, 2.89],
	# The black board that stood behind the front door.
	["Z_lobby", Vector3(-1.51, -0.11, 15.22), 0.0, 3.02, 3.22],
]
## The front door in the south wall of the lobby: half its width and its height.
const FRONT_DOOR := Vector2(1.2, 2.9)
const FRONT_WALL := 15.0
## Half the thickness of a leaf for each of its materials. Knobs stick out.
const DEPTH := {"wood_dark": 0.0235, "brass": 0.104, "black": 0.104}
const EDGE := 0.003
## The old wardrobes could not be opened: [place on the floor, turn in degrees].
## hiding.gd puts new ones there. The walls around them stay solid.
const OLD_WARDROBES := {
	"Z_r101": [Vector3(-18.9, 4.4, -1.17), 0.0], "Z_r103": [Vector3(8.6, 4.4, -1.17), 0.0],
	"Z_r106": [Vector3(-5.2, 4.4, -8.3), -90.0], "Z_r107": [Vector3(10.1, 4.4, -5.64), 180.0],
	"Z_base1": [Vector3(-7.65, -3.6, -1.2), 90.0],
}

var _removed := 0


func _post_import(scene: Node) -> Object:
	for node: MeshInstance3D in scene.find_children("*", "MeshInstance3D", true, false):
		var leaves := OLD_LEAVES.filter(func(leaf: Array) -> bool: return leaf[0] == String(node.name))
		if not leaves.is_empty():
			_clean_mesh(node.mesh, func(points: PackedVector3Array, surface: String) -> PackedByteArray:
				return _inside(points, leaves, DEPTH[surface]) if DEPTH.has(surface) else PackedByteArray())
		if OLD_WARDROBES.has(String(node.name)):
			var before := _removed
			_clean_mesh(node.mesh, _inside_wardrobe.bind(OLD_WARDROBES[String(node.name)]))
			scene.set_meta("old_wardrobe_" + String(node.name), _removed - before)
	var solid := 0
	for node: CollisionShape3D in scene.find_children("*", "CollisionShape3D", true, false):
		if node.shape is ConcavePolygonShape3D:
			solid += _clean_shape(node.shape)
	scene.set_meta("old_leaves_removed", [_removed, solid])
	return scene


## Which points lie inside one of the leaves.
func _inside(points: PackedVector3Array, leaves: Array, depth: float) -> PackedByteArray:
	var result := PackedByteArray()
	result.resize(points.size())
	for leaf: Array in leaves:
		var to_leaf := Transform3D(Basis(Vector3.UP, deg_to_rad(leaf[2])), leaf[1]).affine_inverse()
		for i in points.size():
			var at := to_leaf * points[i]
			if at.x > -EDGE and at.x < leaf[3] + EDGE and at.y > -EDGE and at.y < leaf[4] + EDGE and absf(at.z) < depth:
				result[i] = 1
	return result


## The same for an old wardrobe.
func _inside_wardrobe(points: PackedVector3Array, surface: String, wardrobe: Array) -> PackedByteArray:
	var result := PackedByteArray()
	if not surface in ["wood_dark", "brass"]:
		return result
	result.resize(points.size())
	var to_it := Transform3D(Basis(Vector3.UP, deg_to_rad(wardrobe[1])), wardrobe[0]).affine_inverse()
	for i in points.size():
		var at := to_it * points[i]
		var back := -at.z
		if absf(at.x) < 0.815 and back > -0.40 and at.y > -0.004 and at.y < 2.31 \
				and (back < 0.3012 or (back < 0.3105 and at.y < 0.1215) or (back < 0.326 and at.y > 2.17)):
			result[i] = 1
	return result


## Drops all triangles that "find" marks (points, name of the material) and leaves
## everything else as it was.
func _clean_mesh(mesh: ArrayMesh, find: Callable) -> void:
	var surfaces: Array = mesh.get("_surfaces")
	for i in surfaces.size():
		var material := mesh.surface_get_material(i)
		if material == null:
			continue
		var points: PackedVector3Array = mesh.surface_get_arrays(i)[Mesh.ARRAY_VERTEX]
		var inside: PackedByteArray = find.call(points, material.resource_name)
		if inside.is_empty():
			continue
		var surface: Dictionary = surfaces[i]
		var wide: bool = surface["vertex_count"] > 65536
		var before: int = surface["index_count"]
		surface["index_data"] = _keep(surface["index_data"], wide, inside)
		surface["index_count"] = surface["index_data"].size() / (4 if wide else 2)
		_removed += (before - surface["index_count"]) / 3
		var simpler := []
		for k in range(1, surface.get("lods", []).size(), 2):
			var kept := _keep(surface["lods"][k], wide, inside)
			if kept.is_empty():
				break
			simpler.append_array([surface["lods"][k - 1], kept])
		surface["lods"] = simpler
	# A surface that only belonged to a leaf goes completely.
	surfaces = surfaces.filter(func(surface: Dictionary) -> bool: return surface.get("index_count", 1) > 0)
	mesh.set("_surfaces", surfaces)
	mesh.shadow_mesh = null


func _keep(data: PackedByteArray, wide: bool, inside: PackedByteArray) -> PackedByteArray:
	var bytes := 4 if wide else 2
	var kept := PackedByteArray()
	for at in range(0, data.size(), bytes * 3):
		var all := true
		for k in 3:
			var index := data.decode_u32(at + k * 4) if wide else data.decode_u16(at + k * 2)
			all = all and inside[index] == 1
		if not all:
			kept.append_array(data.slice(at, at + bytes * 3))
	return kept


func _clean_shape(shape: ConcavePolygonShape3D) -> int:
	var faces := shape.get_faces()
	var inside := PackedByteArray()
	inside.resize(faces.size())
	for leaf: Array in OLD_LEAVES:
		var one := _inside(faces, [leaf], 0.042)
		for i in range(0, faces.size(), 3):
			if one[i] == 1 and one[i + 1] == 1 and one[i + 2] == 1:
				inside[i] = 1
	var kept := PackedVector3Array()
	var whole := Rect2()
	for i in range(0, faces.size(), 3):
		if inside[i] == 1:
			continue
		if _is_front_wall(faces, i):
			for k in 3:
				var point := Vector2(faces[i + k].x, faces[i + k].y)
				whole = Rect2(point, Vector2.ZERO) if whole.size == Vector2.ZERO and k == 0 and whole.position == Vector2.ZERO else whole.expand(point)
			continue
		kept.append_array(faces.slice(i, i + 3))
	var removed := (faces.size() - kept.size()) / 3
	if whole.size.x > 0.0:
		# The wall is put back in three pieces around the door.
		for part: Rect2 in [Rect2(whole.position, Vector2(-FRONT_DOOR.x - whole.position.x, whole.size.y)),
				Rect2(Vector2(FRONT_DOOR.x, whole.position.y), Vector2(whole.end.x - FRONT_DOOR.x, whole.size.y)),
				Rect2(Vector2(-FRONT_DOOR.x, FRONT_DOOR.y), Vector2(FRONT_DOOR.x * 2.0, whole.end.y - FRONT_DOOR.y))]:
			var a := Vector3(part.position.x, part.position.y, FRONT_WALL)
			var b := Vector3(part.end.x, part.position.y, FRONT_WALL)
			var c := Vector3(part.end.x, part.end.y, FRONT_WALL)
			var d := Vector3(part.position.x, part.end.y, FRONT_WALL)
			kept.append_array([a, b, c, a, c, d])
	shape.set_faces(kept)
	return removed


## A large triangle of the lobby's south wall that covers the front door.
func _is_front_wall(faces: PackedVector3Array, i: int) -> bool:
	var left := INF
	var right := -INF
	for k in 3:
		var point := faces[i + k]
		if absf(point.z - FRONT_WALL) > 0.02 or absf(point.x) > 9.1 or point.y < -0.1 or point.y > 4.1:
			return false
		left = minf(left, point.x)
		right = maxf(right, point.x)
	return left < -FRONT_DOOR.x - 0.1 and right > FRONT_DOOR.x + 0.1
