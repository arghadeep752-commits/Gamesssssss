extends Node3D
## All places of the hotel and its garden where the player can hide. The models
## and their light come from Blender (model/wardrobes.scn and model/shed.scn).

const HidingPlace := preload("res://hotel/hiding_place.gd")
const MODEL := preload("res://hotel/model/wardrobes.scn")
const GARDEN := preload("res://hotel/model/shed.scn")

## name in the model: [place on the floor, turn in degrees, part of the building, it is
## not in the collision of the hotel yet]
const WARDROBES := {
	"r101": [Vector3(-18.9, 4.4, -1.17), 0.0, "r101", false], "r103": [Vector3(8.6, 4.4, -1.17), 0.0, "r103", false],
	"r106": [Vector3(-5.2, 4.4, -8.3), -90.0, "r106", false], "r107": [Vector3(10.1, 4.4, -5.64), 180.0, "r107", false],
	"base": [Vector3(-7.65, -3.6, -1.2), 90.0, "base1", false],
	"lobby": [Vector3(8.68, 0.0, -4.1), -90.0, "lobby", true], "lounge": [Vector3(9.62, 0.0, 2.5), 90.0, "lounge", true],
}
## Middle of every bed, its turn, and the side from which he crawls below it.
const BEDS := {
	"101": [Vector3(-12.36, 4.4, 3.4), -90.0, -1.0], "103": [Vector3(1.36, 4.4, 3.4), 90.0, 1.0],
	"106": [Vector3(-12.14, 4.4, -10.2), 90.0, -1.0], "107": [Vector3(9.62, 4.4, -10.6), 90.0, -1.0],
}
const SHED := Transform3D(Basis(Vector3(0, 0, -1), Vector3(0, 1, 0), Vector3(1, 0, 0)), Vector3(-15.0, -0.45, 43.4))


## Called by hotel.gd. "dress" puts photo and baked light on a mesh.
func build(dress: Callable, parts: Dictionary, player: CharacterBody3D) -> void:
	var model := MODEL.instantiate()
	for title: String in WARDROBES:
		var info: Array = WARDROBES[title]
		var at := Transform3D(Basis(Vector3.UP, deg_to_rad(info[1])), info[0])
		var place := _place(player, "Wardrobe_" + title, at, Vector3(0.0, 1.15, 0.03), Vector3(1.62, 2.30, 0.76))
		place.inside = at * Transform3D(Basis(Vector3.UP, PI), Vector3(0.36, 1.50, -0.02))
		place.front = at * Transform3D(Basis(Vector3.UP, PI), Vector3(0.20, 1.58, 1.02))
		_take(model, "Ward_%s_body" % title, at, parts[info[2]], dress, "wardrobes_closed", place)
		for side: String in ["a", "b"]:
			var sign_ := 1.0 if side == "a" else -1.0
			var hinge := at * Transform3D(Basis.IDENTITY, Vector3(-0.71 * sign_, 0.17, 0.314))
			var leaf := _take(model, "Ward_%s_%s" % [title, side], hinge, parts[info[2]], dress, "wardrobes_closed", place)
			var pivot := _pivot(leaf)
			place.doors.append([pivot, -100.0 * sign_, 0.0])
		if info[3]:
			_solid(at, Vector3(0.0, 1.13, 0.0), Vector3(1.52, 2.26, 0.62))
			_soft_shadow(parts[info[2]], at, Vector2(1.95, 1.05))
		add_child(place)
	model.free()

	for title: String in BEDS:
		var info: Array = BEDS[title]
		var at := Transform3D(Basis(Vector3.UP, deg_to_rad(info[1])), info[0])
		var place := _place(player, "Bed_" + title, at, Vector3(0.0, 0.37, 0.0), Vector3(2.06, 0.74, 2.30))
		var out := Basis(Vector3.UP, -PI * 0.5 * info[2])
		place.inside = at * Transform3D(out, Vector3(0.12 * info[2], 0.135, 0.15))
		place.front = at * Transform3D(out, Vector3(1.52 * info[2], 1.58, 0.15))
		place.look_range = Vector3(48.0, 7.0, 5.0)
		place.kind = "bed"
		add_child(place)

	var garden := GARDEN.instantiate()
	var place := _place(player, "Shed", SHED, Vector3(0.0, 1.1, 0.0), Vector3(1.50, 2.30, 1.50))
	place.inside = SHED * Transform3D(Basis(Vector3.UP, PI + 0.40), Vector3(-0.12, 1.52, -0.02))
	place.front = SHED * Transform3D(Basis(Vector3.UP, PI), Vector3(0.0, 1.58, 1.35))
	place.look_range = Vector3(40.0, 18.0, 24.0)
	place.kind = "shed"
	var wall: Node3D = get_parent().get_node("Outside").piece("ws")
	_take(garden, "Shed_body", SHED, wall, dress, "Z_out_shed", null)
	var door := _take(garden, "Shed_door", SHED * Transform3D(Basis.IDENTITY, Vector3(-0.375, 0.13, 0.665)), wall, dress, "Z_out_shed", null)
	place.doors.append([_pivot(door), -108.0, -27.0])
	_solid(SHED, Vector3(0.0, 1.15, 0.0), Vector3(1.42, 2.3, 1.36))
	add_child(place)
	garden.free()


func _place(player: CharacterBody3D, title: String, at: Transform3D, middle: Vector3, size: Vector3) -> HidingPlace:
	var place := HidingPlace.new()
	place.name = title
	place.player = player
	place.transform = at
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	shape.shape.size = size
	shape.position = middle
	place.add_child(shape)
	return place


## Takes a part out of the model, puts it to its place and gives it its light.
func _take(model: Node, title: String, at: Transform3D, room: Node3D, dress: Callable, light: String, place: HidingPlace) -> MeshInstance3D:
	var node: MeshInstance3D = model.find_child(title, true, false)
	node.get_parent().remove_child(node)
	node.owner = null
	room.add_child(node)
	node.global_transform = at
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dress.call(node, light)
	if place != null:
		# Every wardrobe blends between its light when shut and when open.
		for i in node.mesh.get_surface_count():
			var material: ShaderMaterial = node.get_surface_override_material(i).duplicate()
			node.set_surface_override_material(i, material)
			place.materials.append(material)
	return node


## A node at the hinge that can be turned from zero.
func _pivot(leaf: MeshInstance3D) -> Node3D:
	var frame := Node3D.new()
	leaf.get_parent().add_child(frame)
	frame.global_transform = leaf.global_transform
	var pivot := Node3D.new()
	frame.add_child(pivot)
	leaf.reparent(pivot)
	leaf.transform = Transform3D.IDENTITY
	return pivot


func _solid(at: Transform3D, middle: Vector3, size: Vector3) -> void:
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	shape.shape.size = size
	shape.position = middle
	body.add_child(shape)
	add_child(body)
	body.global_transform = at
	body.add_to_group("new_furniture")


## The dark floor around a wardrobe that was not there when the floor was lit.
func _soft_shadow(room: Node3D, at: Transform3D, size: Vector2) -> void:
	var shadow := MeshInstance3D.new()
	shadow.mesh = PlaneMesh.new()
	shadow.mesh.size = size
	shadow.material_override = ShaderMaterial.new()
	shadow.material_override.shader = preload("res://items/shadow.gdshader")
	shadow.material_override.set_shader_parameter("kind", 2)
	shadow.material_override.set_shader_parameter("color", Vector3(0.001, 0.0012, 0.002))
	shadow.material_override.set_shader_parameter("strength", 0.62)
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	room.add_child(shadow)
	shadow.global_transform = at * Transform3D(Basis.IDENTITY, Vector3(0.0, 0.011, 0.12))
