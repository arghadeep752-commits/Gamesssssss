extends StaticBody3D
## One of the things that keep the gate shut. The hand button uses it, and
## mission.gd decides what happens. It does not stop the player.

## Which part of the gate it is.
var part := ""
var mission: Node
## True when it does not hold the gate any more.
var finished := false
var _shape := CollisionShape3D.new()


func setup(new_part: String, middle: Vector3, size: Vector3, turn := 0.0) -> void:
	part = new_part
	collision_layer = 2
	collision_mask = 0
	_shape.shape = BoxShape3D.new()
	_shape.shape.size = size
	_shape.position = middle
	_shape.rotation.z = turn
	add_child(_shape)


func can_use() -> bool:
	return mission.can_use(self)


func use() -> void:
	mission.use_lock(self)


## The place it is at, seen from the gate.
func place_on_gate() -> Vector3:
	return _shape.position


func finish() -> void:
	finished = true
	_shape.set_deferred("disabled", true)
