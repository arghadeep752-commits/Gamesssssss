extends StaticBody3D
## Thin invisible plate in front of a lift door. Only the reach of the player
## sees it, nobody can bump into it. The hand button opens and closes the lift
## with it, also while the doors are open and there is nothing else to aim at.

const Lift := preload("res://hotel/lift.gd")
const USABLE := 2

var lift: Lift
## The floor this door is on, -1 for the door inside the cabin.
var floor_index := -1


func _init() -> void:
	collision_layer = USABLE
	collision_mask = 0


func use() -> void:
	lift.use_door(floor_index)


func can_use() -> bool:
	return lift.can_use_door()


## Tells reach.gd that things may lie behind this plate.
func is_doorway() -> bool:
	return true
