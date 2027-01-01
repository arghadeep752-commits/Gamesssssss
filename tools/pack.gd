extends SceneTree
# Packs the models for cheap phones: run with a screen (xvfb) and OpenGL
#   godot --path <game with the original .glb files> -s pack.gd
# - All photos of the surfaces become the layers of one picture. What made the
#   surfaces different (colour, size of the photo and so on) is written on their
#   corners, so that a whole room is drawn with one or two calls.
# - Rooms are cut into pieces with simpler versions for far away.
# Results: res://hotel/model/*.scn and photos.res
const OUT := "res://hotel/model/"
# Metres of one piece of a room.
const PIECE := 6.0
const PIECE_OUTSIDE := 14.0
## Smaller pieces join the nearest other one on the same floor.
const CRUMB := 260
# Triangles with an edge longer than this are walls, floors and ceilings.
const LARGE := 2.6
const SIZE := 1024

var hotel_script: GDScript = load("res://hotel/hotel.gd")
var layers: Array = []
var total := [0, 0]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(OUT)
	_photos()
	_rooms()
	_singles("res://hotel/doors.glb", "doors")
	_singles("res://hotel/wardrobes.glb", "wardrobes")
	_singles("res://hotel/outside/gate.glb", "shed", ["Shed_body", "Shed_door"])
	_outside()
	_lights()
	_sky()
	_outlines()
	_plants()
	_enemy("granny")
	_enemy("grandpa")
	_enemy("arm", "res://player/arm/arm.glb")
	print("triangles ", total[0], ", in the simplest versions ", total[1])
	quit()


func _photos() -> void:
	var images: Array[Image] = []
	for title: String in hotel_script.AVERAGE:
		layers.append(title)
		var image := Image.load_from_file(ProjectSettings.globalize_path("res://hotel/textures/%s.jpg" % title))
		image.convert(Image.FORMAT_RGB8)
		if image.get_size() != Vector2i(SIZE, SIZE):
			image.resize(SIZE, SIZE, Image.INTERPOLATE_LANCZOS)
		images.append(image)
	layers.append("")
	var white := Image.create_empty(SIZE, SIZE, false, Image.FORMAT_RGB8)
	white.fill(Color.WHITE)
	images.append(white)
	for image in images:
		image.generate_mipmaps()
		image.compress(Image.COMPRESS_ETC2, Image.COMPRESS_SOURCE_SRGB)
	# A finished Texture2DArray would be unpacked when it is saved on a computer.
	var all := Resource.new()
	all.set_meta("images", images)
	ResourceSaver.save(all, OUT + "photos.res", ResourceSaver.FLAG_COMPRESS)
	print("photos ", layers.size(), " ", images[0].get_format())


# How a surface is drawn, apart from its numbers.
func _class(surface: String, light: String) -> String:
	var settings: Dictionary = hotel_script.MATERIALS.get(surface, ["", 1.0, Vector3.ONE, {}])[3]
	var two_layers := light in ["Z_base2", "Z_cor"]
	if light == "Lift_Cabin" or (surface == "linen" and not two_layers):
		return "both"
	if not settings.has("metal") and settings.get("polish", 0.0) >= 0.15 and surface in ["marble_floor", "parquet", "tile_floor", "x_cobble"]:
		return "polish"
	return "plain"


# The colours and numbers of a surface: [colour for COLOR, numbers for CUSTOM0, size, turned, shift]
func _numbers(surface: String, kind: String) -> Array:
	var info: Array = hotel_script.MATERIALS.get(surface, ["", 1.0, Vector3(0.5, 0.5, 0.5), {}])
	var settings: Dictionary = info[3]
	var tint: Vector3 = info[2]
	if info[0] != "":
		var average: Vector3 = hotel_script.AVERAGE[info[0]]
		var gray := Vector3.ONE * average.dot(Vector3(0.3, 0.59, 0.11))
		tint /= average.lerp(gray, settings.get("recolor", 0.0))
	assert(tint.x < 8.0 and tint.y < 8.0 and tint.z < 8.0)
	var color := Color(sqrt(tint.x / 8.0), sqrt(tint.y / 8.0), sqrt(tint.z / 8.0), 1.0)
	var special: float = settings.get("polish" if kind == "polish" else "metal", 0.0)
	var numbers := PackedByteArray([layers.find(info[0]), roundi(settings.get("recolor", 0.0) * 255.0), roundi(special * 255.0), roundi(settings.get("glow", 0.0) / 4.0 * 255.0)])
	return [color, numbers, float(info[1]), settings.get("turn_photo", false), settings.get("photo_shift", Vector2.ZERO)]


# mesh: a mesh from Blender. Returns {piece: {class: [vertices, normals, uv, uv2, colours, custom, indices]}}
func _sort(mesh: Mesh, light: String, cut: bool) -> Dictionary:
	var result := {}
	var size := PIECE_OUTSIDE if light.begins_with("Z_out") else PIECE
	var names := _names(mesh, size) if cut else {}
	for s in mesh.get_surface_count():
		var surface := mesh.surface_get_material(s).resource_name
		var kind := _class(surface, light)
		var numbers := _numbers(surface, kind)
		var from := mesh.surface_get_arrays(s)
		var points: PackedVector3Array = from[Mesh.ARRAY_VERTEX]
		var normals: PackedVector3Array = from[Mesh.ARRAY_NORMAL]
		var uvs: PackedVector2Array = from[Mesh.ARRAY_TEX_UV]
		var lights: PackedVector2Array = from[Mesh.ARRAY_TEX_UV2] if from[Mesh.ARRAY_TEX_UV2] != null else PackedVector2Array()
		var corners: PackedInt32Array = from[Mesh.ARRAY_INDEX]
		# The photo may start at any whole number: small numbers are kept more exactly.
		var known := {}
		for i in range(0, corners.size(), 3):
			var a := points[corners[i]]
			var b := points[corners[i + 1]]
			var c := points[corners[i + 2]]
			var piece := "all"
			if cut:
				piece = names[_cell(a, b, c, size)]
			var parts: Dictionary = result.get_or_add(piece, {})
			if not parts.has(kind):
				parts[kind] = [PackedVector3Array(), PackedVector3Array(), PackedVector2Array(), PackedVector2Array(), PackedColorArray(), PackedByteArray(), PackedInt32Array()]
			var to: Array = parts[kind]
			var seen: Dictionary = known.get_or_add(piece, {})
			if not seen.has("shift"):
				var start := _uv(uvs[corners[i]], numbers)
				seen["shift"] = Vector2(floorf(start.x), floorf(start.y))
			for k in 3:
				var at := corners[i + k]
				if not seen.has(at):
					seen[at] = to[0].size()
					to[0].append(points[at])
					to[1].append(normals[at])
					to[2].append(_uv(uvs[at], numbers) - seen["shift"])
					to[3].append(lights[at] if not lights.is_empty() else Vector2.ZERO)
					to[4].append(numbers[0])
					to[5].append_array(numbers[1])
				to[6].append(seen[at])
			if kind == "both":
				# Seen from behind as well.
				to[6].append_array([to[6][-3], to[6][-1], to[6][-2]])
	return _join_both(result)


# What is seen from both sides is drawn together with the rest.
func _join_both(pieces: Dictionary) -> Dictionary:
	for piece: String in pieces:
		var parts: Dictionary = pieces[piece]
		if not parts.has("both"):
			continue
		var more: Array = parts["both"]
		parts.erase("both")
		if not parts.has("plain"):
			parts["plain"] = more
			continue
		var to: Array = parts["plain"]
		var first: int = to[0].size()
		for corner: int in more[6]:
			to[6].append(first + corner)
		for k in 6:
			to[k].append_array(more[k])
	return pieces


func _cell(a: Vector3, b: Vector3, c: Vector3, size: float) -> Vector4i:
	if maxf(a.distance_to(b), maxf(b.distance_to(c), c.distance_to(a))) > LARGE and size == PIECE:
		return Vector4i(0, 0, 0, 1)
	var middle := (a + b + c) / 3.0
	return Vector4i(floori(middle.x / size), floori(middle.y / 4.4 + 0.02), floori(middle.z / size), 0)


## cell: name of the piece it belongs to
func _names(mesh: Mesh, size: float) -> Dictionary:
	var counts := {}
	for s in mesh.get_surface_count():
		var from := mesh.surface_get_arrays(s)
		var points: PackedVector3Array = from[Mesh.ARRAY_VERTEX]
		var corners: PackedInt32Array = from[Mesh.ARRAY_INDEX]
		for i in range(0, corners.size(), 3):
			var cell := _cell(points[corners[i]], points[corners[i + 1]], points[corners[i + 2]], size)
			counts[cell] = counts.get(cell, 0) + 1
	var full := counts.keys().filter(func(cell: Vector4i) -> bool: return counts[cell] >= CRUMB and cell.w == 0)
	var names := {}
	for cell: Vector4i in counts:
		var home := cell
		if cell.w == 0 and counts[cell] < CRUMB and not full.is_empty():
			var best := INF
			for other: Vector4i in full:
				var away := Vector3(other.x - cell.x, (other.y - cell.y) * 4.0, other.z - cell.z).length()
				if away < best:
					best = away
					home = other
		names[cell] = "large" if home.w == 1 else "%d_%d_%d" % [home.x, home.y, home.z]
	return names


func _uv(uv: Vector2, numbers: Array) -> Vector2:
	return (Vector2(uv.y, uv.x) if numbers[3] else uv) / numbers[2] + numbers[4]


func _mesh(parts: Dictionary, simpler := true) -> ArrayMesh:
	var made := ImporterMesh.new()
	for kind: String in ["plain", "polish"]:
		if not parts.has(kind):
			continue
		var from: Array = parts[kind]
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = from[0]
		arrays[Mesh.ARRAY_NORMAL] = from[1]
		arrays[Mesh.ARRAY_TEX_UV] = from[2]
		arrays[Mesh.ARRAY_TEX_UV2] = from[3]
		arrays[Mesh.ARRAY_COLOR] = from[4]
		arrays[Mesh.ARRAY_CUSTOM0] = from[5]
		arrays[Mesh.ARRAY_INDEX] = from[6]
		made.add_surface(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, null, kind, Mesh.ARRAY_FLAG_COMPRESS_ATTRIBUTES)
		total[0] += from[6].size() / 3
	if simpler:
		made.generate_lods(25.0, 60.0, [])
	for s in made.get_surface_count():
		var lods := made.get_surface_lod_count(s)
		total[1] += (made.get_surface_lod_indices(s, lods - 1).size() if lods > 0 else made.get_surface_arrays(s)[Mesh.ARRAY_INDEX].size()) / 3
	var mesh := made.get_mesh()
	return mesh


func _save(root: Node, title: String) -> void:
	for node in root.find_children("*", "", true, false):
		node.owner = root
	var packed := PackedScene.new()
	packed.pack(root)
	ResourceSaver.save(packed, OUT + title + ".scn", ResourceSaver.FLAG_COMPRESS)
	print(title, " ", FileAccess.get_file_as_bytes(OUT + title + ".scn").size() / 1000, " kB")


func _instance(title: String, mesh: Mesh, at: Transform3D) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.name = title
	node.mesh = mesh
	node.transform = at
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node


# A room, or a part of the outside: a node with its pieces below it.
func _cut(title: String, mesh: Mesh, at: Transform3D) -> Node3D:
	var frame := Node3D.new()
	frame.name = title
	frame.transform = at
	var pieces := _sort(mesh, title, true)
	for piece: String in pieces:
		var made := _mesh(pieces[piece])
		frame.add_child(_instance("P_" + piece.replace("-", "m"), made, Transform3D.IDENTITY))
		print("  ", title, " ", piece, " ", made.surface_get_array_index_len(0) / 3)
	return frame


func _rooms() -> void:
	var scene: Node = load("res://hotel/hotel.glb").instantiate()
	var root := Node3D.new()
	root.name = "Model"
	for node: Node3D in scene.get_children():
		if node is StaticBody3D:
			var body := StaticBody3D.new()
			body.name = "Collision"
			root.add_child(body)
			for shape: CollisionShape3D in node.find_children("*", "CollisionShape3D", true, false):
				var copy := CollisionShape3D.new()
				copy.shape = shape.shape
				copy.transform = node.transform * shape.transform
				body.add_child(copy)
		elif node is MeshInstance3D and String(node.name).begins_with("Z_"):
			root.add_child(_cut(String(node.name), node.mesh, node.transform))
			if node.name == "Z_r103":
				_blanket(root, node)
		elif node is MeshInstance3D:
			root.add_child(_instance(String(node.name), _mesh(_sort(node.mesh, String(node.name), false)["all"], false), node.transform))
	_save(root, "hotel")


# The blanket of the bed the player wakes up in, wake_up.gd needs its corners.
func _blanket(root: Node3D, room: MeshInstance3D) -> void:
	for i in room.mesh.get_surface_count():
		if room.mesh.surface_get_material(i).resource_name == "blanket":
			var arrays := room.mesh.surface_get_arrays(i)
			var few := []
			few.resize(Mesh.ARRAY_MAX)
			for k: int in [Mesh.ARRAY_VERTEX, Mesh.ARRAY_NORMAL, Mesh.ARRAY_TEX_UV, Mesh.ARRAY_TEX_UV2, Mesh.ARRAY_INDEX]:
				few[k] = arrays[k]
			var mesh := ArrayMesh.new()
			mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, few)
			var node := _instance("Blanket", mesh, room.transform)
			node.visible = false
			root.add_child(node)


func _singles(file: String, title: String, only := []) -> void:
	var scene: Node = load(file).instantiate()
	var root := Node3D.new()
	root.name = "Model"
	for node in scene.find_children("*", "MeshInstance3D", true, false):
		if only.is_empty() or String(node.name) in only:
			root.add_child(_instance(String(node.name), _mesh(_sort(node.mesh, title, false)["all"]), node.transform))
	_save(root, title)


func _outside() -> void:
	var scene: Node = load("res://hotel/outside/outside.glb").instantiate()
	var root := Node3D.new()
	root.name = "Model"
	for node: Node3D in scene.get_children():
		var title := String(node.name)
		if node is StaticBody3D:
			var body := StaticBody3D.new()
			body.name = "Out"
			root.add_child(body)
			for shape: CollisionShape3D in node.find_children("*", "CollisionShape3D", true, false):
				var copy := CollisionShape3D.new()
				copy.shape = shape.shape
				copy.transform = node.transform * shape.transform
				body.add_child(copy)
		elif node is MeshInstance3D and title.begins_with("Leaf_"):
			root.add_child(_instance(title, _mesh(_sort(node.mesh, title, false)["all"]), node.transform))
		elif node is MeshInstance3D and title.begins_with("Z_out_"):
			root.add_child(_outside_part(title, node))
		elif node is MeshInstance3D:
			# The firs.
			root.add_child(_instance(title, _plain(node.mesh), node.transform))
		else:
			var mark := Node3D.new()
			mark.name = title
			mark.transform = node.transform
			root.add_child(mark)
	_save(root, "outside")


# Panes, water, ground and plants keep their own materials, the rest is packed.
func _outside_part(title: String, node: MeshInstance3D) -> Node3D:
	var own := ["x_ground", "x_far", "x_pane", "x_paneoff", "x_water", "x_twig", "x_ivy"]
	var light := "Z_out_house" if title[6] == "h" else "Z_out_yard"
	var frame := Node3D.new()
	frame.name = title
	frame.transform = node.transform
	var packed := ArrayMesh.new()
	var others := ArrayMesh.new()
	for s in node.mesh.get_surface_count():
		var material := node.mesh.surface_get_material(s)
		var keep: bool = material.resource_name in own or (material.resource_name == "x_bark" and title[6] == "t")
		var to := others if keep else packed
		to.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, node.mesh.surface_get_arrays(s))
		to.surface_set_material(to.get_surface_count() - 1, material)
	if packed.get_surface_count() > 0:
		for piece in _cut(title, packed, Transform3D.IDENTITY).get_children():
			piece.get_parent().remove_child(piece)
			frame.add_child(piece)
	if others.get_surface_count() > 0:
		var number := 0
		for mesh in _split(others) if title[6] == "t" else [others]:
			frame.add_child(_instance("Own" if number == 0 else "Own%d" % number, _plain(mesh, title[6] == "t"), Transform3D.IDENTITY))
			number += 1
	return frame


# A mesh with many trees, cut into pieces.
func _split(mesh: ArrayMesh) -> Array:
	var made := {}
	for s in mesh.get_surface_count():
		var from := mesh.surface_get_arrays(s)
		var corners: PackedInt32Array = from[Mesh.ARRAY_INDEX]
		var points: PackedVector3Array = from[Mesh.ARRAY_VERTEX]
		var lists := {}
		for i in range(0, corners.size(), 3):
			var middle := (points[corners[i]] + points[corners[i + 1]] + points[corners[i + 2]]) / 3.0
			var list: PackedInt32Array = lists.get(Vector2i(floori(middle.x / PIECE_OUTSIDE), floori(middle.z / PIECE_OUTSIDE)), PackedInt32Array())
			list.append_array(corners.slice(i, i + 3))
			lists[Vector2i(floori(middle.x / PIECE_OUTSIDE), floori(middle.z / PIECE_OUTSIDE))] = list
		for cell: Vector2i in lists:
			var tool := SurfaceTool.new()
			var part := from.duplicate()
			part[Mesh.ARRAY_INDEX] = lists[cell]
			var whole := ArrayMesh.new()
			whole.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, part)
			tool.create_from(whole, 0)
			# Only the points that are used.
			tool.deindex()
			tool.index()
			var to: ArrayMesh = made.get_or_add(cell, ArrayMesh.new())
			tool.commit(to)
			to.surface_set_material(to.get_surface_count() - 1, mesh.surface_get_material(s))
	return made.values()


# The same mesh in small numbers. The names of the materials stay.
func _plain(mesh: Mesh, _tree := false) -> ArrayMesh:
	var made := ImporterMesh.new()
	for s in mesh.get_surface_count():
		var material := StandardMaterial3D.new()
		material.resource_name = mesh.surface_get_material(s).resource_name
		var arrays := mesh.surface_get_arrays(s)
		arrays[Mesh.ARRAY_TANGENT] = null
		made.add_surface(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, material, material.resource_name, Mesh.ARRAY_FLAG_COMPRESS_ATTRIBUTES)
		total[0] += arrays[Mesh.ARRAY_INDEX].size() / 3
		total[1] += arrays[Mesh.ARRAY_INDEX].size() / 3
	if _tree:
		made.generate_lods(25.0, 60.0, [])
	return made.get_mesh()


# ---- Light in the air ----

func _lights() -> void:
	var lights: Node3D = load("res://hotel/night_lights.gd").new()
	var root := Node3D.new()
	root.name = "Lights"
	for room: String in lights.WINDOWS:
		root.add_child(_instance("Beam_" + room, _beams(lights.WINDOWS[room]), Transform3D.IDENTITY))
	for room: String in lights.LAMPS:
		root.add_child(_instance("Halo_" + room, _halos(lights.LAMPS[room], lights.KINDS), Transform3D.IDENTITY))
	lights.free()
	# The light around the things to find, see items/glow.gdshader.
	var glow := _disc([0.0, 0.08, 0.17, 0.27, 0.38, 0.5, 0.63, 0.78, 0.94], 16, func(r: float) -> float:
		return exp(-r * r * 5.0) * (1.0 - smoothstep(0.75, 1.0, r)) if r < 0.93 else 0.0)
	ResourceSaver.save(glow, "res://items/glow.res", ResourceSaver.FLAG_COMPRESS)
	# The light around an eye, see enemies/enemy.gd.
	var eye := _disc([0.0, 0.06, 0.12, 0.19, 0.27, 0.37, 0.5, 0.7, 1.0], 12, func(r: float) -> float:
		return pow(1.0 - r, 2.0) * 0.35 + exp(-r * r * 22.0))
	ResourceSaver.save(eye, "res://enemies/eye_glow.res", ResourceSaver.FLAG_COMPRESS)
	_save(root, "lights")


# A round disc in the size of a 1 x 1 quad. How bright it is stands in its colour.
func _disc(rings: Array, parts: int, light: Callable) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for ring: float in rings:
		for k in parts:
			tool.set_color(Color.WHITE * light.call(ring))
			tool.set_normal(Vector3.BACK)
			tool.add_vertex(Vector3(cos(TAU * k / parts), sin(TAU * k / parts), 0.0) * ring * 0.5)
	for i in rings.size() - 1:
		for k in parts:
			var a := i * parts + k
			var b := i * parts + (k + 1) % parts
			for corner: int in [a, b, b + parts, a, b + parts, a + parts]:
				tool.add_index(corner)
	return tool.commit()


# All halos of a room. Every point is in the middle of its lamp, UV says how far it
# has to be moved on the screen, in metres.
func _halos(lamps: Dictionary, kinds: Dictionary) -> ArrayMesh:
	const PARTS := 14
	var rings := [0.0, 0.05, 0.11, 0.18, 0.27, 0.38, 0.52, 0.76]
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var first := 0
	for kind: String in lamps:
		for at: Array in lamps[kind]:
			for r: float in rings:
				# A bright heart and a wide, weak ring of haze.
				var light := pow(1.0 - r, 2.0) * (0.45 + 1.9 * exp(-r * r * 14.0)) / 2.35 if r < 0.75 else 0.0
				for k in PARTS:
					tool.set_color(kinds[kind][1] * light)
					tool.set_normal(Vector3.BACK)
					tool.set_uv(Vector2(cos(TAU * k / PARTS), sin(TAU * k / PARTS)) * r * 0.5 * kinds[kind][0])
					tool.add_vertex(_to_godot(Vector3(at[0], at[1], at[2])))
			for i in rings.size() - 1:
				for k in PARTS:
					var a := first + i * PARTS + k
					var b := first + i * PARTS + (k + 1) % PARTS
					for corner: int in [a, b, b + PARTS, a, b + PARTS, a + PARTS]:
						tool.add_index(corner)
			first += rings.size() * PARTS
	return tool.commit()


const SHEETS := 3


func _beams(groups: Array) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var count := [0]
	for group: Array in groups:
		var ground: float = group[0]
		var way: Vector3 = group[1].normalized()
		for window: Array in group[2]:
			var middle := Vector3(window[2], window[1], ground)
			var wide := Vector3(window[3] * 0.5, 0, 0)
			if window[0] in ["W", "E"]:
				middle = Vector3(window[1], window[2], ground)
				wide = Vector3(0, window[3] * 0.5, 0)
			var bottom: float = window[4]
			var top: float = window[5]
			for i in SHEETS:
				# Upright sheets, seen from the side, and lying ones, seen from the front.
				var share := (i + 0.5) / SHEETS
				var foot := middle + wide * (share * 2.0 - 1.0) * 0.9 + Vector3(0, 0, bottom)
				_sheet(tool, count, foot, foot + Vector3(0, 0, top - bottom), way, bottom / -way.z, top / -way.z, top / -way.z)
				var height := lerpf(bottom, top, share)
				var side := middle + Vector3(0, 0, height)
				_sheet(tool, count, side - wide, side + wide, way, height / -way.z, height / -way.z, top / -way.z)
	return tool.commit()


# One sheet from the window along the light until it reaches the floor. It is
# soft at the sides, weaker with every metre, gone before it meets the floor.
func _sheet(tool: SurfaceTool, count: Array, a: Vector3, b: Vector3, way: Vector3, far_a: float, far_b: float, whole: float) -> void:
	var normal := (_to_godot(b) - _to_godot(a)).cross(_to_godot(way)).normalized()
	var along := [0.0, 0.05, 0.11, 0.2, 0.32, 0.45, 0.6, 0.78, 1.0]
	var across := [0.0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 1.0]
	var lights := []
	for v: float in across:
		lights.append([])
		for u: float in along:
			var x := lerpf(far_a, far_b, v) * u
			var soft := smoothstep(0.0, 0.42, v) * smoothstep(1.0, 0.58, v)
			var light := smoothstep(0.0, 0.35, x) * exp(-x * 0.42) * (1.0 - smoothstep(whole * 0.45, whole * 0.96, x))
			lights[-1].append(soft * light)
			tool.set_color(Color.WHITE * soft * light)
			tool.set_normal(normal)
			tool.add_vertex(_to_godot(a.lerp(b, v) + way * x))
	for j in across.size() - 1:
		for i in along.size() - 1:
			var first: int = count[0] + j * along.size() + i
			# The faintest parts would not change any pixel, but cost as much as the others.
			if maxf(maxf(lights[j][i], lights[j][i + 1]), maxf(lights[j + 1][i], lights[j + 1][i + 1])) < 0.17:
				continue
			for corner: int in [0, 1, along.size() + 1, 0, along.size() + 1, along.size()]:
				tool.add_index(first + corner)
	count[0] += along.size() * across.size()


func _to_godot(at: Vector3) -> Vector3:
	return Vector3(at.x, at.z, -at.y)


# ---- The sky ----

# A round dome around the camera. UV: where in the photo, as in night_photo.gdshaderinc.
func _sky() -> void:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	const AROUND := 72
	const MOON_AT := 0.60034
	const COVERS := 0.59375
	var moon := atan2(-0.26, 0.82)
	var rows := []
	for i in 23:
		rows.append(i / 22.0 * 0.999)
	rows.append(1.25)
	for row: float in rows:
		for k in AROUND + 1:
			# The edge of the photo is at the edge of the mesh.
			var u := float(k) / AROUND
			var turn := (MOON_AT - u) * TAU + moon
			var down := row * COVERS * PI
			tool.set_uv(Vector2(u, minf(row, 0.999)))
			tool.set_normal(Vector3.UP)
			tool.add_vertex(Vector3(sin(turn) * sin(down), cos(down), cos(turn) * sin(down)))
	for j in rows.size() - 1:
		for k in AROUND:
			var first := j * (AROUND + 1) + k
			for corner: int in [0, 1, AROUND + 2, 0, AROUND + 2, AROUND + 1]:
				tool.add_index(first + corner)
	ResourceSaver.save(tool.commit(), "res://sky/dome.res", ResourceSaver.FLAG_COMPRESS)


# ---- Lines around things ----

# The same shape without hard edges, so that the line around it has no gaps.
func _outlines() -> void:
	var scene: Node = load("res://mission/props.glb").instantiate()
	var root := Node3D.new()
	root.name = "Outlines"
	for node in scene.find_children("Item_*", "MeshInstance3D", true, false):
		var points := PackedVector3Array()
		var normals := PackedVector3Array()
		var corners := PackedInt32Array()
		var known := {}
		var middle: Vector3 = node.mesh.get_aabb().get_center()
		for surface in node.mesh.get_surface_count():
			var from: Array = node.mesh.surface_get_arrays(surface)
			for corner: int in from[Mesh.ARRAY_INDEX]:
				var at: Vector3 = from[Mesh.ARRAY_VERTEX][corner]
				var key := at.snapped(Vector3.ONE * 0.0004)
				if not known.has(key):
					known[key] = points.size()
					points.append(at)
					normals.append(Vector3.ZERO)
				corners.append(known[key])
			for i in from[Mesh.ARRAY_VERTEX].size():
				var key: Vector3 = from[Mesh.ARRAY_VERTEX][i].snapped(Vector3.ONE * 0.0004)
				if known.has(key):
					normals[known[key]] += from[Mesh.ARRAY_NORMAL][i]
		for i in points.size():
			normals[i] = normals[i].normalized() if normals[i].length() > 0.1 else (points[i] - middle).normalized()
		var kept := PackedInt32Array()
		for i in range(0, corners.size(), 3):
			if corners[i] != corners[i + 1] and corners[i + 1] != corners[i + 2] and corners[i] != corners[i + 2]:
				kept.append_array(corners.slice(i, i + 3))
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = points
		arrays[Mesh.ARRAY_NORMAL] = normals
		arrays[Mesh.ARRAY_INDEX] = kept
		var made := ImporterMesh.new()
		made.add_surface(Mesh.PRIMITIVE_TRIANGLES, arrays)
		made.generate_lods(60.0, 60.0, [])
		print("  outline ", node.name, " ", kept.size() / 3, " ", range(made.get_surface_lod_count(0)).map(func(l: int) -> String: return "%.4f/%d" % [made.get_surface_lod_size(0, l), made.get_surface_lod_indices(0, l).size() / 3]))
		root.add_child(_instance(String(node.name), made.get_mesh(), Transform3D.IDENTITY))
	_save(root, "outlines")


# ---- Grass, ferns and firs ----

# In pieces, and with the light at their place as the colour of every point.
# CUSTOM0: from the root to the point, so that far tufts can shrink.
func _plants() -> void:
	var light := Image.load_from_file(ProjectSettings.globalize_path("res://hotel/light_night/Z_out_ground.png"))
	var root := Node3D.new()
	root.name = "Plants"
	var outside: Node = load("res://hotel/outside/outside.glb").instantiate()
	for side: String in ["s", "n", "w", "e"]:
		for kind: String in ["grass", "ferns"]:
			var file := "res://hotel/outside/%s_%s.res" % [kind, side]
			if not ResourceLoader.exists(file):
				continue
			var all: MultiMesh = load(file)
			var cells := {}
			for i in all.instance_count:
				var at := all.get_instance_transform(i)
				cells.get_or_add(Vector2i(floori(at.origin.x / PIECE_OUTSIDE), floori(at.origin.z / PIECE_OUTSIDE)), []).append(at)
			for cell: Vector2i in cells:
				var tufts := _points()
				for at: Transform3D in cells[cell]:
					var below := _light_below(light, at.origin)
					_add_plant(tufts, all.mesh.surface_get_arrays(0), at, func(point: Vector3, _old: Color) -> Color:
						return below * lerpf(0.66, 1.06, clampf(point.y * 3.0, 0.0, 1.0)))
				root.add_child(_plant_node("%s_%s_%d_%d" % [side, kind, cell.x + 10, cell.y + 10], [tufts], ["x_" + kind]))
	# The firs of the wood. How much moon they get depends on the side.
	var moon := Vector3(-0.26, 0.50, 0.82).normalized()
	var moon_flat := Vector3(moon.x, 0.0, moon.z).normalized()
	var woods := {}
	for node in outside.get_children():
		if not node.name.begins_with("FirAt_"):
			continue
		var at: Transform3D = node.transform
		var side := "w" if at.origin.x < 0.0 else "e"
		if at.origin.z > 17.0 and absf(at.origin.x) < at.origin.z + 12.0:
			side = "s"
		elif at.origin.z < -17.0 and absf(at.origin.x) < -at.origin.z + 12.0:
			side = "n"
		var wood: Array = woods.get_or_add("%s_firs_%d_%d" % [side, floori(at.origin.x / 30.0) + 10, floori(at.origin.z / 30.0) + 10], [_points(), _points()])
		var mesh: Mesh = outside.get_node("Fir_" + node.name.get_slice("_", 1)).mesh
		for s in mesh.get_surface_count():
			var needles := mesh.surface_get_material(s).resource_name == "x_fir"
			_add_plant(wood[1 if needles else 0], mesh.surface_get_arrays(s), at, func(point: Vector3, old: Color) -> Color:
				var outward := (at.basis * Vector3(point.x, 0.0, point.z) + Vector3.ONE * 0.0001).normalized()
				var turned := 0.55 + 0.45 * outward.dot(moon_flat)
				var seen := (Vector3(0.046, 0.064, 0.110) * 0.7 + Vector3(0.52, 0.69, 0.95) * 0.40 * turned * old.r) * old.r / 2.5
				return Color(pow(seen.x, 1.0 / 3.0), pow(seen.y, 1.0 / 3.0), pow(seen.z, 1.0 / 3.0)))
	for title: String in woods:
		root.add_child(_plant_node(title, woods[title], ["x_bark", "x_fir"]))
	_save(root, "plants")


func _points() -> Array:
	return [PackedVector3Array(), PackedVector3Array(), PackedVector2Array(), PackedColorArray(), PackedFloat32Array(), PackedInt32Array()]


func _light_below(light: Image, at: Vector3) -> Color:
	var x := (at.x + 37.0) / 74.0 * light.get_width() - 0.5
	var y := (at.z + 29.0) / 76.0 * light.get_height() - 0.5
	var a := Vector2i(floori(x), floori(y))
	var sum := Color(0, 0, 0, 0)
	for k: Array in [[0, 0], [1, 0], [0, 1], [1, 1]]:
		sum += light.get_pixel(clampi(a.x + k[0], 0, light.get_width() - 1), clampi(a.y + k[1], 0, light.get_height() - 1)) * (1.0 - absf(x - a.x - k[0])) * (1.0 - absf(y - a.y - k[1]))
	return sum


func _add_plant(to: Array, from: Array, at: Transform3D, lit: Callable) -> void:
	var first: int = to[0].size()
	for i in from[Mesh.ARRAY_VERTEX].size():
		var point: Vector3 = from[Mesh.ARRAY_VERTEX][i]
		var place := at * point
		to[0].append(place)
		to[1].append(Vector3.UP)
		to[2].append(from[Mesh.ARRAY_TEX_UV][i])
		var color: Color = lit.call(point, from[Mesh.ARRAY_COLOR][i] if from[Mesh.ARRAY_COLOR] != null else Color.WHITE)
		to[3].append(color.clamp())
		var up := place - at.origin
		to[4].append_array([up.x, up.y, up.z])
	if from[Mesh.ARRAY_INDEX] != null:
		for corner: int in from[Mesh.ARRAY_INDEX]:
			to[5].append(first + corner)
	else:
		for i in from[Mesh.ARRAY_VERTEX].size():
			to[5].append(first + i)


func _plant_node(title: String, surfaces: Array, names: Array) -> MeshInstance3D:
	var made := ImporterMesh.new()
	for s in surfaces.size():
		var from: Array = surfaces[s]
		if from[0].is_empty():
			continue
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = from[0]
		arrays[Mesh.ARRAY_NORMAL] = from[1]
		arrays[Mesh.ARRAY_TEX_UV] = from[2]
		arrays[Mesh.ARRAY_COLOR] = from[3]
		arrays[Mesh.ARRAY_CUSTOM0] = from[4]
		arrays[Mesh.ARRAY_INDEX] = from[5]
		var material := StandardMaterial3D.new()
		material.resource_name = names[s]
		made.add_surface(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, material, names[s], Mesh.ARRAY_FLAG_COMPRESS_ATTRIBUTES | (Mesh.ARRAY_CUSTOM_RGB_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT))
		total[0] += from[5].size() / 3
		total[1] += from[5].size() / 3
	return _instance(title, made.get_mesh(), Transform3D.IDENTITY)


# ---- Granny and Grandpa ----

# Their skin follows the bones in enemies/enemy.gdshader and not by the engine,
# which is very slow on some cheap phones. The same for the arm of the player.
func _enemy(title: String, file := "res://enemies/%s_model.scn") -> void:
	var scene: Node = load(file % title if "%" in file else file).instantiate()
	for node in scene.find_children("*", "MeshInstance3D", true, false):
		if node.skin == null:
			continue
		var skin: Skin = node.skin
		var skeleton: Skeleton3D = node.get_parent()
		var bones := PackedInt32Array()
		var binds: Array[Transform3D] = []
		for i in skin.get_bind_count():
			bones.append(skeleton.find_bone(skin.get_bind_name(i)) if skin.get_bind_name(i) != "" else skin.get_bind_bone(i))
			binds.append(skin.get_bind_pose(i))
		var from: Array = node.mesh.surface_get_arrays(0)
		var count: int = from[Mesh.ARRAY_VERTEX].size()
		var which := PackedByteArray()
		var weights := PackedByteArray()
		which.resize(count * 4)
		weights.resize(count * 4)
		for i in count:
			var left := 255
			var best := 0
			for k in 4:
				which[i * 4 + k] = from[Mesh.ARRAY_BONES][i * 4 + k]
				var share := roundi(from[Mesh.ARRAY_WEIGHTS][i * 4 + k] * 255.0)
				weights[i * 4 + k] = share
				left -= share
				if share > weights[i * 4 + best]:
					best = k
			weights[i * 4 + best] += left
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		for k: int in [Mesh.ARRAY_VERTEX, Mesh.ARRAY_NORMAL, Mesh.ARRAY_TANGENT, Mesh.ARRAY_TEX_UV, Mesh.ARRAY_INDEX]:
			if k != Mesh.ARRAY_TANGENT or title == "arm":
				arrays[k] = from[k]
		arrays[Mesh.ARRAY_CUSTOM0] = which
		arrays[Mesh.ARRAY_CUSTOM1] = weights
		var made := ArrayMesh.new()
		made.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		made.surface_set_material(0, node.mesh.surface_get_material(0))
		node.mesh = made
		node.skin = null
		node.skeleton = NodePath()
		node.set_meta("bones", bones)
		node.set_meta("binds", binds)
	for node in scene.find_children("*", "", true, false):
		if node.owner == null:
			node.owner = scene
	var packed := PackedScene.new()
	packed.pack(scene)
	ResourceSaver.save(packed, OUT + title + ".scn", ResourceSaver.FLAG_COMPRESS)
	print(title, " ", FileAccess.get_file_as_bytes(OUT + title + ".scn").size() / 1000, " kB")
