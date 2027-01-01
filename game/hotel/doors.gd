@tool
extends Node3D
## All doors of the hotel that can be opened. The leaves come from model/doors.scn,
## those of the front door from model/outside.scn. Every door is a child of this node.

## A door begins to move or stands still again.
signal changed

const Door := preload("res://hotel/door.gd")
const MODEL := preload("res://hotel/model/doors.scn")

## door: leaves as [mesh, hinge, angle when shut, turn to open], in degrees
const DOORS := {
	"Door101": [["Leaf_101", Vector3(-14.55, 4.406, -1.65), 0.0, -90.0]],
	"Door103": [["Leaf_103", Vector3(3.45, 4.406, -1.65), 0.0, -90.0]],
	"Door106": [["Leaf_106", Vector3(-9.55, 4.406, -5.15), 0.0, 90.0]],
	"Door107": [["Leaf_107", Vector3(13.55, 4.406, -5.15), 180.0, -90.0]],
	"DoorKitchen": [["Leaf_kitchen", Vector3(-9.15, 0.006, -13.6), 270.0, -90.0]],
	"DoorLibrary": [["Leaf_library", Vector3(9.15, 0.006, -13.6), 270.0, 90.0]],
	"DoorRestaurant": [["Leaf_rest_a", Vector3(-15.75, 0.006, -3.15), 0.0, 90.0],
			["Leaf_rest_b", Vector3(-14.25, 0.006, -3.15), 180.0, -90.0]],
	"DoorLounge": [["Leaf_lounge_a", Vector3(14.1, 0.006, -3.15), 0.0, -90.0],
			["Leaf_lounge_b", Vector3(15.9, 0.006, -3.15), 180.0, 90.0]],
	"DoorEntrance": [["Leaf_entrance_a", Vector3(-1.2, 0.006, 15.1), 0.0, 90.0],
			["Leaf_entrance_b", Vector3(1.2, 0.006, 15.1), 180.0, -90.0]],
}
## The parts of the building on both sides of every door.
const BETWEEN := {
	"Door101": ["cor", "r101"], "Door103": ["cor", "r103"], "Door106": ["cor", "r106"], "Door107": ["cor", "r107"],
	"DoorKitchen": ["kit", "lib"], "DoorLibrary": ["lib"], "DoorRestaurant": ["rest", "kit"],
	"DoorLounge": ["lib", "lounge"], "DoorEntrance": ["lobby", "out"],
}
## What cannot be seen from an area while this door is shut. The room that owns
## the frame around the door has to stay, or there would be a gap.
const HIDDEN_BEHIND := {
	"Door101": {"r101": ["r106"], "cor": ["r101"], "r106": ["r101"]},
	"Door103": {"r103": ["lobby"], "cor": ["r103"], "stairs": ["r103"], "r107": ["r103"], "lift": ["r103"]},
	"Door106": {"r106": ["r101"], "cor": ["r106"], "stairs": ["r106"], "r101": ["r106"]},
	"Door107": {"r107": ["r103"], "cor": ["r107"]},
	"DoorKitchen": {"kit": ["lib"]},
	"DoorRestaurant": {"rest": ["kit"]},
	"DoorLounge": {"lib": ["lounge", "lobby"]},
	"DoorEntrance": {"out": ["lobby", "rest", "lounge"]},
}


## Called by hotel.gd. "dress" puts photo and baked light on a mesh.
func build(dress: Callable, player: Node3D) -> void:
	var model := MODEL.instantiate()
	var outside := get_node("../Outside/Model")
	for title: String in DOORS:
		var door := Door.new()
		door.name = title
		door.player = player
		add_child(door)
		for leaf: Array in DOORS[title]:
			var mesh: MeshInstance3D = model.find_child(leaf[0], true, false)
			if mesh == null:
				mesh = outside.find_child(leaf[0], true, false)
			mesh.owner = null
			mesh.get_parent().remove_child(mesh)
			mesh.transform = Transform3D.IDENTITY
			mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			dress.call(mesh, "entrance_closed" if title == "DoorEntrance" else "doors_closed")
			door.add_leaf(mesh, leaf[1], leaf[2], leaf[3])
		door.changed.connect(changed.emit)
	model.free()


## True when a part of the building cannot be seen from an area, because the
## door between them is shut.
func hides(area: String, part: String) -> bool:
	for title: String in HIDDEN_BEHIND:
		if part in HIDDEN_BEHIND[title].get(area, []) and get_node(title).is_shut():
			return true
	return false


## A door is drawn when one of the rooms beside it is drawn.
func show_with(parts: Dictionary) -> void:
	for title: String in BETWEEN:
		get_node(title).visible = BETWEEN[title].any(func(part: String) -> bool: return parts[part].visible)


## The door that has to be opened to walk from a to b, or null.
func in_the_way(a: Vector3, b: Vector3) -> Door:
	for door: Door in get_children():
		if door.is_in_the_way(a, b):
			return door
	return null
