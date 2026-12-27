extends Node3D
## Shows the player where a thing lies: a bright line around it and a soft light,
## both also seen through walls and from far away.

const OUTLINE := preload("res://items/outline.gdshader")
const MASK := preload("res://items/outline_mask.gdshader")
const GLOW := preload("res://items/glow.gdshader")

## All things share these.
static var _outline: ShaderMaterial
static var _mask: ShaderMaterial
static var _glow: ShaderMaterial


func setup(mesh: Mesh) -> void:
	if _outline == null:
		_outline = _material(OUTLINE, 21)
		_mask = _material(MASK, 20)
		_glow = _material(GLOW, 19)
	var smooth := _smooth(mesh)
	# First the shape itself, so that the line stays outside of it.
	_add(smooth, _mask)
	_add(smooth, _outline)
	var quad := QuadMesh.new()
	quad.size = Vector2.ONE
	var glow := _add(quad, _glow)
	glow.position = mesh.get_aabb().get_center()


func _material(shader: Shader, order: int) -> ShaderMaterial:
	var made := ShaderMaterial.new()
	made.shader = shader
	made.render_priority = order
	return made


func _add(mesh: Mesh, material: Material) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Far away the line and the light are larger than the thing.
	node.extra_cull_margin = 4.0
	add_child(node)
	return node


## The same shape without hard edges, so that the line around it has no gaps.
func _smooth(mesh: Mesh) -> ArrayMesh:
	var points := PackedVector3Array()
	var normals := PackedVector3Array()
	var corners := PackedInt32Array()
	for surface in mesh.get_surface_count():
		var from := mesh.surface_get_arrays(surface)
		var first := points.size()
		points.append_array(from[Mesh.ARRAY_VERTEX])
		normals.append_array(from[Mesh.ARRAY_NORMAL])
		for corner: int in from[Mesh.ARRAY_INDEX]:
			corners.append(first + corner)
	var middle := mesh.get_aabb().get_center()
	var sums := {}
	for i in points.size():
		var key := points[i].snapped(Vector3.ONE * 0.0004)
		sums[key] = sums.get(key, Vector3.ZERO) + normals[i]
	for i in points.size():
		var sum: Vector3 = sums[points[i].snapped(Vector3.ONE * 0.0004)]
		normals[i] = sum.normalized() if sum.length() > 0.1 else (points[i] - middle).normalized()
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_INDEX] = corners
	var made := ArrayMesh.new()
	made.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return made
