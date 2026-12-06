class_name ScreenFx
extends CanvasLayer
## Gameplay feedback over the 3D view in one cheap pass: a red pulse at the edges when Moulika ma'am is close
## and the slats of the almirah door when you hide. The picture itself stays clean and full-screen, Granny style:
## no film grain, no dark frame, no cinema bars.

const SHADER := """
shader_type canvas_item;
render_mode blend_mul, unshaded;
uniform float vignette = 0.0;
uniform float grain = 0.0;
uniform float danger = 0.0;
uniform float pulse = 0.0;
uniform float slats = 0.0;
uniform float bars = 0.0;
uniform float aspect = 2.2;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void fragment() {
	vec2 uv = UV;
	vec2 d = uv - 0.5;
	d.x *= aspect * 0.62;
	float r = length(d);
	float m = 1.0 - smoothstep(0.38, 1.0, r) * vignette;
	float n = hash(floor(uv * vec2(900.0, 410.0)) + fract(TIME * 7.13) * 91.7);
	m *= 1.0 - grain * n;
	vec3 c = vec3(m);
	float dv = smoothstep(0.3, 0.9, r) * danger * (0.6 + 0.4 * pulse);
	c *= vec3(1.0, 1.0 - dv * 0.85, 1.0 - dv * 0.85);
	if (slats > 0.0) {
		float x = fract(uv.x * 9.0);
		float s = smoothstep(0.0, 0.08, x) * (1.0 - smoothstep(0.24, 0.32, x));
		float gap = 1.0 - smoothstep(0.30, 0.42, abs(uv.y - 0.5));
		c *= mix(1.0, mix(0.08, 1.0, s * gap), slats);
	}
	float b = bars * 0.115;
	if (uv.y < b || uv.y > 1.0 - b) { c = vec3(0.0); }
	COLOR = vec4(c, 1.0);
}
"""

var rect: ColorRect
var mat: ShaderMaterial
var danger := 0.0
var slats := 0.0
var bars := 0.0
var _bars_to := 0.0
var _slats_to := 0.0
var _beat := 0.0


func _ready() -> void:
	layer = 5
	process_mode = Node.PROCESS_MODE_ALWAYS
	rect = ColorRect.new()
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Shader.new()
	sh.code = SHADER
	mat = ShaderMaterial.new()
	mat.shader = sh
	rect.material = mat
	add_child(rect)


func set_quality(_q: int) -> void:
	mat.set_shader_parameter("grain", 0.0)
	mat.set_shader_parameter("vignette", 0.0)


func cinema(_on: bool) -> void:
	_bars_to = 0.0                     # cutscenes play full-screen, like the rest of the game


func hiding(on: bool) -> void:
	_slats_to = 1.0 if on else 0.0


func _process(dt: float) -> void:
	bars = move_toward(bars, _bars_to, dt * 1.6)
	slats = move_toward(slats, _slats_to, dt * 3.0)
	_beat += dt * lerpf(4.0, 8.5, danger)
	var vs := rect.get_viewport_rect().size
	mat.set_shader_parameter("aspect", vs.x / maxf(vs.y, 1.0))
	mat.set_shader_parameter("danger", danger)
	mat.set_shader_parameter("pulse", pow(maxf(sin(_beat), 0.0), 4.0))
	mat.set_shader_parameter("slats", slats)
	mat.set_shader_parameter("bars", smoothstep(0.0, 1.0, bars))
