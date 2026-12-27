extends SceneTree
# Grass and ferns of the garden as MultiMesh files, one per side.
func _init() -> void:
	var all: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("TOOLS") + "/tufts.json"))
	for kind: String in all:
		var mesh := grass() if kind == "grass" else fern()
		mesh.resource_name = kind
		for side: String in all[kind]:
			var many := MultiMesh.new()
			many.transform_format = MultiMesh.TRANSFORM_3D
			many.mesh = mesh
			var places: Array = all[kind][side]
			many.instance_count = places.size()
			for i in places.size():
				var p: Array = places[i]
				many.set_instance_transform(i, Transform3D(Basis(Vector3.UP, p[3]).scaled(Vector3.ONE * p[4]), Vector3(p[0], p[1], p[2])))
			print(kind, " ", side, " ", places.size(), " ", ResourceSaver.save(many, "res://hotel/outside/%s_%s.res" % [kind, side], ResourceSaver.FLAG_COMPRESS))
	quit()

# Three crossed cards, each with another tuft of the picture.
func grass() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in 3:
		var turn := Basis(Vector3.UP, k * PI / 3.0 + 0.2 * k)
		var wide := 0.31 - 0.03 * k
		var high := 0.30 - 0.025 * k
		var lean := Vector3(0, 0, 0.05 * (k - 1))
		var c := [Vector3(-wide, 0, 0), Vector3(wide, 0, 0), Vector3(wide, high, 0) + lean, Vector3(-wide, high, 0) + lean]
		var u := [Vector2(k + 0.01, 1), Vector2(k + 0.99, 1), Vector2(k + 0.99, 0.01), Vector2(k + 0.01, 0.01)]
		for i: int in [0, 1, 2, 0, 2, 3]:
			tool.set_uv(u[i])
			tool.add_vertex(turn * c[i])
	return tool.commit()

# Fronds that rise from the middle and bend down to the ground.
func fern() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var r := RandomNumberGenerator.new()
	r.seed = 12
	const FRONDS := 8
	for k in FRONDS:
		var turn := Basis(Vector3.UP, TAU * k / FRONDS + r.randf_range(-0.25, 0.25))
		var length := r.randf_range(0.50, 0.74)
		var steep := r.randf_range(0.75, 1.15)
		var line := []
		var at := Vector3.ZERO
		var angle := steep
		for i in 5:
			line.append(at)
			at += Vector3(cos(angle), sin(angle), 0) * length * 0.25
			angle -= r.randf_range(0.30, 0.46)
		for i in 4:
			var a: Vector3 = line[i]
			var b: Vector3 = line[i + 1]
			var w := Vector3(0, 0, 0.082 * length / 0.62)
			var c := [a - w, a + w, b + w, b - w]
			var u := [Vector2(0, 1 - i * 0.25), Vector2(1, 1 - i * 0.25), Vector2(1, 0.75 - i * 0.25), Vector2(0, 0.75 - i * 0.25)]
			for q: int in [0, 1, 2, 0, 2, 3]:
				tool.set_uv(u[q])
				tool.add_vertex(turn * c[q])
	return tool.commit()
