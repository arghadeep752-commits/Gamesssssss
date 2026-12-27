extends CanvasLayer
## Motion blur while the camera turns. It only blurs what the turning of the view
## smears, so the picture is sharp as soon as the player looks straight ahead.

const SHADER := preload("res://player/turn_blur.gdshader")

## Part of the time between two pictures in which a film camera sees light.
@export_range(0.0, 1.0) var strength := 0.55
## Longest blur, as part of the height of the screen.
@export var longest := 0.09
## Turning slower than this stays sharp, degrees per second.
@export var sharp_below := 14.0

var _last := Quaternion.IDENTITY
var _screen := ColorRect.new()
var _material := ShaderMaterial.new()

@onready var _camera: Camera3D = get_parent()


func _ready() -> void:
	_material.shader = SHADER
	_screen.material = _material
	_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	_screen.hide()
	add_child(_screen)
	_last = _camera.global_basis.get_rotation_quaternion()


func _process(delta: float) -> void:
	var now := _camera.global_basis.get_rotation_quaternion()
	# How the view turned since the last picture, seen from the camera.
	var turned := (_last.inverse() * now).normalized()
	_last = now
	var angle := turned.get_angle()
	if angle > PI:
		angle = TAU - angle
	if delta <= 0.0 or angle < 0.0001 or angle > 0.7 or rad_to_deg(angle) / delta < sharp_below:
		_screen.hide()
		return
	var turn := turned.get_euler()
	var size := get_viewport().get_visible_rect().size
	var focal := 0.5 / tan(deg_to_rad(_camera.fov) * 0.5)
	# The same blur at every frame rate, like a camera with 30 pictures a second.
	var share := strength * minf(1.0 / 30.0 / maxf(delta, 0.001), 1.6)
	var smear := Vector2(turn.y, turn.x) * focal * share
	var soft := smoothstep(sharp_below, sharp_below * 3.0, rad_to_deg(angle) / delta)
	smear = smear.limit_length(longest) * soft
	_material.set_shader_parameter("smear", Vector2(smear.x * size.y / size.x, smear.y))
	_material.set_shader_parameter("roll", clampf(turn.z * share, -0.12, 0.12) * soft)
	_material.set_shader_parameter("aspect", size.x / size.y)
	_screen.show()
