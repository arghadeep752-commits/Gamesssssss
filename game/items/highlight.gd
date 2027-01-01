extends Node3D
## Shows the player where a thing lies: a bright line around it and a soft light,
## both also seen through walls and from far away.

const OUTLINE := preload("res://items/outline.gdshader")
const MASK := preload("res://items/outline_mask.gdshader")
const GLOW := preload("res://hotel/air_light.gdshader")
const DISC := preload("res://items/glow.res")

## All things share these.
static var _outline: ShaderMaterial
static var _mask: ShaderMaterial
static var _glow: ShaderMaterial


## mesh: the thing, smooth: the same shape without hard edges (tools/pack.gd), so
## that the line around it has no gaps.
func setup(mesh: Mesh, smooth: Mesh) -> void:
	if _outline == null:
		_outline = _material(OUTLINE, 21)
		_mask = _material(MASK, 20)
		_mask.set_shader_parameter("kind", 1)
		_mask.set_shader_parameter("strength", 0.0)
		_glow = _material(GLOW, 19)
		_glow.set_shader_parameter("kind", 2)
		_glow.set_shader_parameter("size", 0.52)
		_glow.set_shader_parameter("color", Vector3(1.0, 0.72, 0.26))
	# First the shape itself, so that the line stays outside of it.
	_add(smooth, _mask)
	_add(smooth, _outline)
	var glow := _add(DISC, _glow)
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
