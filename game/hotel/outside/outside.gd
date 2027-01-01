@tool
extends Node3D
## Everything around the hotel: its front, the garden, the walls and the forest.
## The models are made and lit in Blender (outside.glb). This script gives them
## their photos and shows only what can be seen from where the player is.
## Photos: polyhaven.com (CC0).

const PLANT := preload("res://hotel/outside/plant.gdshader")
const GROUND := preload("res://hotel/outside/ground.gdshader")
const GLASS := preload("res://hotel/outside/glass.gdshader")
## Grass and ferns, made from the files next to this script by tools/pack.gd.
const PLANTS := preload("res://hotel/model/plants.scn")
const SKY_PHOTO := preload("res://sky/night_photo.png")
const PHOTOS := "res://hotel/textures/%s"
## Which light map belongs to which part of the model.
const HOUSE_LIGHT := "Z_out_house"
const YARD_LIGHT := "Z_out_yard"

## Sides of the garden that can be seen through the windows of each area.
const SEEN_FROM := {
	"lobby": "s", "stairs": "sn", "rest": "sw", "kit": "wn", "lib": "ne", "lounge": "se",
	"cor": "wen", "r101": "sw", "r103": "s", "r106": "n", "r107": "ne",
}
## Parts of the house itself that are seen from inside: the porch through the
## front door, the flat roofs from the first floor.
const HOUSE_FROM := {
	"lobby": ["hporch"], "stairs": ["hporch", "hn", "hroof"], "cor": ["hn", "hroof"],
	"r101": ["hs", "hroof"], "r103": ["hs", "hroof", "hporch"], "r106": ["hroof"], "r107": ["hroof"],
}
## The next sides around the corner.
const BESIDE := {"s": "we", "n": "we", "w": "sn", "e": "sn"}

@export var player: Node3D

var _parts := {}
## side: [plants of this side]
var _plants := {"s": [], "n": [], "w": [], "e": []}
var _area := ""


## Called by hotel.gd. "dress" puts photo and baked light on a mesh.
func build(dress: Callable) -> void:
	var model: Node = get_node("Model")
	var firs := {}
	var places := {}
	for node in model.get_children():
		var title := String(node.name)
		if title.begins_with("FirAt_"):
			var side := _side_of(node.global_position)
			var key := [side, int(title.get_slice("_", 1))]
			places.get_or_add(key, []).append(node.global_transform)
			node.queue_free()
		elif title.begins_with("Fir_"):
			firs[int(title.get_slice("_", 1))] = node
			node.hide()
		elif title.begins_with("Z_out_"):
			var part := title.trim_prefix("Z_out_")
			_parts[part] = node
			_dress(node, part, dress)
	for key: Array in places:
		_plant_firs(key[0], firs[key[1]].mesh, places[key])
	var tufts := PLANTS.instantiate()
	for node: MultiMeshInstance3D in tufts.get_children():
		var grass := "grass" in node.name
		var values := {}
		if grass:
			values["photo_size"] = Vector2(1.0 / 3.0, 1.0)
			values["tint"] = Vector3(1.35, 1.20, 1.05)
			values["reach"] = 21.0
		else:
			values["tint"] = Vector3(1.0, 1.0, 0.95)
			values["reach"] = 45.0
		node.material_override = _plant("TUFT CUT", "grass_tufts.png" if grass else "fern.png", values)
		# The distance counts from the middle of these 14 x 14 metres.
		node.visibility_range_end = values["reach"] + 10.0
		node.owner = null
		tufts.remove_child(node)
		add_child(node)
		_plants[node.name.left(1)].append(node)
	tufts.free()
	_frame_front_door()
	_smooth_porch_steps()


## The inner sides of the wall around the front door.
func _frame_front_door() -> void:
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	var path := [Vector2(-1.2, 0.0), Vector2(-1.2, 2.893), Vector2(1.2, 2.893), Vector2(1.2, 0.0)]
	# [z, light there]: from the light of the porch into the dark of the wall.
	var deep := [[15.36, Color(0.42, 0.37, 0.31)], [15.13, Color(0.24, 0.21, 0.18)], [14.98, Color(0.15, 0.13, 0.11)]]
	var along := 0.0
	for i in 3:
		var a: Vector2 = path[i]
		var b: Vector2 = path[i + 1]
		for k in 2:
			for corner: Array in [[a, k, 0], [b, k, 1], [b, k + 1, 1], [a, k, 0], [b, k + 1, 1], [a, k + 1, 0]]:
				mesh.set_color(deep[corner[1]][1])
				mesh.set_uv(Vector2(deep[corner[1]][0], along + a.distance_to(b) * corner[2]))
				mesh.add_vertex(Vector3(corner[0].x, corner[0].y, deep[corner[1]][0]))
		along += a.distance_to(b)
	var frame := MeshInstance3D.new()
	frame.mesh = mesh.commit()
	frame.material_override = _plant("", "dark_wood.jpg", {"photo_size": Vector2(1.8, 1.8), "tint": Vector3(0.9, 1.4, 2.0)})
	frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(frame)


## Slopes over the edges of the porch steps, so that they can be walked up.
func _smooth_porch_steps() -> void:
	# [half width, front edge, height] of every step.
	var steps := [[3.05, 18.22, 0.0], [3.38, 18.73, -0.15], [3.71, 19.06, -0.30], [4.08, 19.43, -0.46]]
	var faces := PackedVector3Array()
	for i in 3:
		var corners := []
		for step: Array in [steps[i], steps[i + 1]]:
			corners.append([Vector3(-step[0], step[2], 15.2), Vector3(-step[0], step[2], step[1]), Vector3(step[0], step[2], step[1]), Vector3(step[0], step[2], 15.2)])
		for k in 3:
			faces.append_array([corners[0][k], corners[0][k + 1], corners[1][k + 1], corners[0][k], corners[1][k + 1], corners[1][k]])
	var slopes := CollisionShape3D.new()
	slopes.shape = ConcavePolygonShape3D.new()
	slopes.shape.set_faces(faces)
	var body := StaticBody3D.new()
	body.name = "PorchSteps"
	body.add_child(slopes)
	add_child(body)


## One part of the garden, for example "ws", the wall in the south.
func piece(title: String) -> Node3D:
	return _parts[title]


## The old iron of the gate. Its light comes with the model.
func iron() -> ShaderMaterial:
	return _plant("", "rusty_metal_02.jpg", {"tint": Vector3(0.075, 0.10, 0.20)})


func _side_of(at: Vector3) -> String:
	if at.z > 17.0 and absf(at.x) < at.z + 12.0:
		return "s"
	if at.z < -17.0 and absf(at.x) < -at.z + 12.0:
		return "n"
	return "w" if at.x < 0.0 else "e"


func _dress(frame: Node3D, part: String, dress: Callable) -> void:
	for piece: MeshInstance3D in frame.get_children():
		if piece.name.begins_with("Own"):
			_dress_own(piece, part)
		else:
			dress.call(piece, HOUSE_LIGHT if part[0] == "h" else YARD_LIGHT)


## Panes, water, ground and trees have their own materials.
func _dress_own(node: MeshInstance3D, part: String) -> void:
	for i in node.mesh.get_surface_count():
		var surface := node.mesh.surface_get_material(i).resource_name
		var material: ShaderMaterial = null
		match surface:
			"x_ground", "x_far":
				material = ShaderMaterial.new()
				material.shader = _shader(GROUND, "FAR" if surface == "x_far" else "")
				material.set_shader_parameter("grass", load(PHOTOS % "leafy_grass.jpg"))
				material.set_shader_parameter("gravel", load(PHOTOS % "gravel_floor_02.jpg"))
				if surface == "x_ground":
					material.set_shader_parameter("mask", load("res://hotel/outside/ground_mask.png"))
					material.set_shader_parameter("baked_light", load("res://hotel/light_night/Z_out_ground.png"))
			"x_pane", "x_paneoff", "x_water":
				material = ShaderMaterial.new()
				material.shader = _shader(GLASS, "WATER" if surface == "x_water" else "")
				material.set_shader_parameter("photo", SKY_PHOTO)
				if surface != "x_water":
					material.set_shader_parameter("rooms", load("res://hotel/outside/rooms.png"))
					material.set_shader_parameter("lamps_on", 1.0 if surface == "x_pane" else 0.0)
			"x_bark" when part[0] == "t":
				material = _plant("BARK", "bark_brown_02.jpg", {"photo_size": Vector2(1.2, 1.3), "tint": Vector3(0.72, 0.70, 0.68)})
			"x_twig":
				material = _plant("CUT", "twigs.png", {"tint": Vector3(0.085, 0.075, 0.065), "cut_out": 0.35})
			"x_ivy":
				material = _plant("CUT", "ivy.png", {"tint": Vector3(1.5, 1.4, 1.2)})
		if material != null:
			node.set_surface_override_material(i, material)


func _plant_firs(side: String, mesh: Mesh, places: Array) -> void:
	var trees := MultiMeshInstance3D.new()
	trees.multimesh = MultiMesh.new()
	trees.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	trees.multimesh.mesh = mesh.duplicate()
	for i in mesh.get_surface_count():
		var needles := mesh.surface_get_material(i).resource_name == "x_fir"
		trees.multimesh.mesh.surface_set_material(i, _plant("FIR CUT", "fir_twig.png", {"tint": Vector3(0.62, 0.70, 0.62), "cut_out": 0.38}) if needles
				else _plant("FIR", "bark_brown_02.jpg", {"tint": Vector3(0.8, 0.8, 0.8)}))
	trees.multimesh.instance_count = places.size()
	for i in places.size():
		trees.multimesh.set_instance_transform(i, places[i])
	trees.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(trees)
	_plants[side].append(trees)


var _made := {}


func _plant(variant: String, photo: String, values: Dictionary) -> ShaderMaterial:
	var key := variant + photo
	if not _made.has(key):
		var material := ShaderMaterial.new()
		material.shader = _shader(PLANT, variant)
		material.set_shader_parameter("photo", load(PHOTOS % photo))
		for value: String in values:
			material.set_shader_parameter(value, values[value])
		_made[key] = material
	return _made[key]


func _shader(base: Shader, variant: String) -> Shader:
	if variant == "":
		return base
	var key := base.resource_path + variant
	if not _made.has(key):
		var shader := Shader.new()
		shader.code = base.code.replace("// VARIANT\n", "#define " + variant.replace(" ", "\n#define ") + "\n")
		_made[key] = shader
	return _made[key]


## Shows what belongs to an area of the hotel, "out" is the garden itself.
func show_from(area: String) -> void:
	_area = area
	if area == "out":
		_show_outside()
		return
	var sides: String = SEEN_FROM.get(area, "")
	_show(sides, sides, HOUSE_FROM.get(area, []))


func _process(_delta: float) -> void:
	if _area == "out" and player != null and not Engine.is_editor_hint():
		_show_outside()


## In the garden the house hides everything behind it.
func _show_outside() -> void:
	var at := player.get_node("Head/Camera3D").global_position as Vector3
	var sides := ""
	var house := ["hroof"]
	if at.z > 15.3 or absf(at.x) > 22.3:
		sides += "s"
	if at.z < -15.3 or absf(at.x) > 22.3:
		sides += "n"
	if at.x < 22.3 and (at.x < -22.3 or absf(at.z) > 15.3):
		sides += "w"
	if at.x > -22.3 and (at.x > 22.3 or absf(at.z) > 15.3):
		sides += "e"
	for wall: Array in [["hs", at.z > 8.3], ["hn", at.z < -11.2], ["he", at.x > 22.3], ["hw", at.x < -22.3], ["hporch", at.z > 14.0]]:
		if wall[1]:
			house.append(wall[0])
	_show(sides, sides, house)


func _show(sides: String, _near: String, house: Array) -> void:
	for part: String in _parts:
		if part[0] == "h":
			_parts[part].visible = part in house
		elif part.length() == 2:
			_parts[part].visible = part[1] in sides
		else:
			_parts[part].visible = sides != ""
	# The walls and the forest also show around the next corner.
	for side: String in _plants:
		var beside := side in sides
		for other: String in sides:
			beside = beside or side in BESIDE[other]
		_parts["w" + side].visible = beside
		for plants: Node3D in _plants[side]:
			plants.visible = side in sides if "grass" in plants.name else beside
