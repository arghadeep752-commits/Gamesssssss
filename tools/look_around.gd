extends SceneTree
# Finds out which pieces of the building can be seen from every place where the
# player can be: he looks into all directions, every piece has its own colour.
#   godot --path <game> -s look_around.gd     (with a screen and OpenGL)
# PART=0/2 does the first half of the work. Results: /tmp/seen_<part>.res, and with
# JOIN=2 they become res://hotel/model/seen.res
const SIZE := 176
const LEVELS := [-3.6, 0.0, 4.4]
const EYES: Array[float] = [1.58, 0.92]
const SIDES: Array[Vector3] = [Vector3(0, 0, 0), Vector3(0, 90, 0), Vector3(0, 180, 0), Vector3(0, 270, 0), Vector3(90, 0, 0), Vector3(-90, 0, 0)]
const SOLID := """shader_type spatial;
render_mode unshaded, %s, shadows_disabled, ambient_light_disabled, fog_disabled;
uniform vec3 mark;
void fragment() { ALBEDO = mark; }"""
const CUT := """shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
uniform vec3 mark;
uniform sampler2D photo : filter_linear_mipmap;
void fragment() { if (texture(photo, UV).a < 0.35) { discard; } ALBEDO = mark; }"""

var hotel: Node
var script_: GDScript
var pieces: Array
var cut_surfaces: Array[ShaderMaterial] = []
var views: Array[SubViewport] = []
var cameras: Array[Camera3D] = []
var shaders := {}


func _initialize() -> void:
	if OS.get_environment("JOIN") != "":
		hotel = load("res://hotel/hotel.tscn").instantiate()
		root.add_child(hotel)
		_join(int(OS.get_environment("JOIN")))
		return
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)
	_run()


func _run() -> void:
	while hotel.get_node("Enemies")._loading == null or is_instance_valid(hotel.get_node("Enemies")._loading):
		await process_frame
	for i in 12:
		await physics_frame
	script_ = hotel.get_script()
	pieces = hotel.pieces()
	hotel.set_process(false)
	hotel.get_node("Outside").set_process(false)
	hotel.get_node("Enemies").process_mode = Node.PROCESS_MODE_DISABLED
	hotel.get_node("Player").process_mode = Node.PROCESS_MODE_DISABLED
	hotel.get_node("Enemies")._wake._head = Node3D.new()
	_mark()
	print("pieces ", pieces.size())
	root.get_camera_3d().cull_mask = 0
	for side in SIDES:
		var view := SubViewport.new()
		view.size = Vector2i(SIZE, SIZE)
		view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		view.mesh_lod_threshold = 0.0
		root.add_child(view)
		var camera := Camera3D.new()
		camera.fov = 90.5
		camera.near = 0.05
		camera.far = 300.0
		camera.rotation_degrees = side
		view.add_child(camera)
		camera.current = true
		views.append(view)
		cameras.append(camera)
	var part := OS.get_environment("PART").split("/")
	var spots := _spots()
	var found := {}
	var start := Time.get_ticks_msec()
	var mine := range(spots.size()).filter(func(i: int) -> bool: return i % int(part[1]) == int(part[0]))
	if OS.get_environment("LIMIT") != "":
		mine = mine.slice(0, int(OS.get_environment("LIMIT")))
	for n: int in mine.size():
		var spot: Vector3 = spots[mine[n]]
		var seen := {}
		for camera in cameras:
			camera.global_position = spot
		for pass_ in 2:
			for material in cut_surfaces:
				material.set_shader_parameter("mark", material.get_meta("mark") if pass_ == 1 else Color.BLACK)
				material.shader = shaders["cut"] if pass_ == 1 else shaders["none"]
			await process_frame
			await RenderingServer.frame_post_draw
			for view in views:
				var data := view.get_texture().get_image()
				data.convert(Image.FORMAT_RGB8)
				var bytes := data.get_data()
				var last := -1
				for i in range(0, bytes.size(), 3):
					var key := roundi(bytes[i] / 16.0) * 256 + roundi(bytes[i + 1] / 16.0) * 16 + roundi(bytes[i + 2] / 16.0)
					if key != last:
						seen[key] = true
						last = key
		var list := PackedInt32Array()
		for key: int in seen:
			if key > 0:
				list.append(key - 1)
		found[spot] = list
		if n % 100 == 99:
			print(n + 1, " of ", mine.size(), ", ", (Time.get_ticks_msec() - start) / 1000, " s, here ", list.size())
	var result := Resource.new()
	result.set_meta("found", found)
	result.set_meta("count", pieces.size())
	ResourceSaver.save(result, "/tmp/seen_%s.res" % part[0])
	print("done ", found.size())
	quit()


# Every piece gets its own colour: number + 1 in three times four bits.
func _mark() -> void:
	shaders["back"] = _shader(SOLID % "cull_back")
	shaders["both"] = _shader(SOLID % "cull_disabled")
	shaders["cut"] = _shader(CUT)
	shaders["none"] = _shader("shader_type spatial;\nrender_mode unshaded;\nuniform vec3 mark;\nuniform sampler2D photo;\nvoid vertex() { POSITION = vec4(0.0, 0.0, -9.0, 1.0); }")
	for node: GeometryInstance3D in hotel.find_children("*", "GeometryInstance3D", true, false):
		var at := pieces.find(node)
		var up: Node = node
		while up != hotel:
			if up is Node3D:
				up.show()
			up = up.get_parent()
		if at < 0:
			node.hide()
			continue
		node.layers = 1
		var mark := Color8(((at + 1) >> 8) * 16, (((at + 1) >> 4) & 15) * 16, ((at + 1) & 15) * 16)
		if node.name == "Sky":
			# The dome is drawn in its own way, here the empty background is the sky.
			node.hide()
			hotel.get_node("WorldEnvironment").environment.background_color = mark
			continue
		for i in node.mesh.get_surface_count():
			var old: ShaderMaterial = node.get_active_material(i)
			var made := ShaderMaterial.new()
			var leaves := "#define CUT" in old.shader.code
			made.shader = shaders["cut" if leaves else ("both" if "cull_disabled" in old.shader.code else "back")]
			made.set_shader_parameter("mark", mark)
			if leaves:
				made.set_shader_parameter("photo", old.get_shader_parameter("photo"))
				made.set_meta("mark", mark)
				cut_surfaces.append(made)
			node.set_surface_override_material(i, made)


func _shader(code: String) -> Shader:
	var made := Shader.new()
	made.code = code
	return made


# All places where a head can be, one metre apart inside, two metres outside.
func _spots() -> Array[Vector3]:
	var all: Array[Vector3] = []
	var space: PhysicsDirectSpaceState3D = hotel.get_world_3d().direct_space_state
	var ball := PhysicsShapeQueryParameters3D.new()
	ball.shape = SphereShape3D.new()
	ball.shape.radius = 0.24
	ball.collision_mask = 1
	for door: Node3D in hotel.get_node("Doors").get_children():
		for body in door.find_children("*", "AnimatableBody3D", true, false):
			body.collision_layer = 0
	var player: RID = hotel.get_node("Player").get_rid()
	ball.exclude = [player]
	for ix in range(-36, 37):
		for iz in range(-29, 57):
			var x := ix + 0.5
			var z := iz + 0.5
			var inside := absf(x) < 22.3 and absf(z) < 15.3
			if not inside and (posmod(ix, 2) == 1 or posmod(iz, 2) == 1):
				continue
			var from := 9.0 if inside else 3.5
			for hits in 9:
				var hit: Dictionary = space.intersect_ray(PhysicsRayQueryParameters3D.create(Vector3(x, from, z), Vector3(x, -5.0, z), 1, [player]))
				if hit.is_empty():
					break
				from = hit.position.y - 0.05
				if hit.normal.y < 0.6:
					continue
				for eye in EYES:
					var at: Vector3 = hit.position + Vector3.UP * eye
					ball.transform.origin = at
					if space.intersect_shape(ball, 1).is_empty():
						all.append(at)
	print("places ", all.size())
	return all


func _join(parts: int) -> void:
	for i in 12:
		await physics_frame
	var cells := {}
	var count := 0
	var found := {}
	for i in parts:
		var part: Resource = load("/tmp/seen_%d.res" % i)
		count = part.get_meta("count")
		found.merge(part.get_meta("found"))
	var size_of := (count + 7) >> 3
	var hotel_script: GDScript = load("res://hotel/hotel.gd")
	# Only places the player can walk to, not those in hollow walls or on tables.
	var map: RID = hotel.get_node("Enemies")._map
	while NavigationServer3D.map_get_iteration_id(map) == 0:
		await physics_frame
	for i in 5:
		await physics_frame
	var space: PhysicsDirectSpaceState3D = hotel.get_world_3d().direct_space_state
	var all := found.size()
	for spot: Vector3 in found.keys():
		var hit: Dictionary = space.intersect_ray(PhysicsRayQueryParameters3D.create(spot, spot - Vector3.UP * 2.0, 1))
		if hit.is_empty():
			found.erase(spot)
			continue
		var near := NavigationServer3D.map_get_closest_point(map, hit.position)
		if absf(near.y - hit.position.y) > 0.5 or Vector2(near.x - hit.position.x, near.z - hit.position.z).length() > 1.3:
			found.erase(spot)
	print("places ", found.size(), " of ", all)
	# Places just beside a cell count as well, and those on stairs for both floors.
	for spot: Vector3 in found:
		var mine := {}
		for dx: float in [-0.55, 0.0, 0.55]:
			for dz: float in [-0.55, 0.0, 0.55]:
				for dy: float in [-0.5, 0.0, 0.5]:
					var wide := 1.0 if absf(spot.x) < 22.3 and absf(spot.z) < 15.3 else 2.0
					mine[hotel_script.cell_at(spot + Vector3(dx * wide, dy, dz * wide))] = true
		for cell: Vector3i in mine:
			var bits: PackedByteArray = cells.get(cell, PackedByteArray())
			if bits.is_empty():
				bits.resize(size_of)
			for number: int in found[spot]:
				if number < count:
					bits[number >> 3] |= 1 << (number & 7)
			cells[cell] = bits
	var result := Resource.new()
	result.set_meta("seen", cells)
	assert(hotel.pieces().size() == count)
	result.set_meta("names", hotel.names_of(hotel.pieces()))
	ResourceSaver.save(result, "res://hotel/model/seen.res", ResourceSaver.FLAG_COMPRESS)
	var sum := 0
	for cell: Vector3i in cells:
		for byte in cells[cell]:
			while byte > 0:
				sum += byte & 1
				byte >>= 1
	print("cells ", cells.size(), ", pieces ", count, ", seen on average ", sum / cells.size())
	quit()
