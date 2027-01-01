shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
stencil_mode read, compare_equal, 0;
// A line of the same width at every distance, only outside of the thing.

uniform vec3 color : source_color = vec3(1.0, 0.80, 0.34);
// Share of the height of the picture.
uniform float width = 0.0048;

varying mediump vec3 line;

void vertex() {
	vec4 at = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	vec2 way = (PROJECTION_MATRIX * vec4(mat3(MODELVIEW_MATRIX) * NORMAL, 0.0)).xy * VIEWPORT_SIZE;
	at.xy += way / max(length(way), 0.0001) * width * 2.0 * VIEWPORT_SIZE.y / VIEWPORT_SIZE * at.w;
	POSITION = at;
	line = color * (0.88 + 0.12 * sin(TIME * 3.4));
}

void fragment() {
	ALBEDO = line;
	ALPHA = 0.95;
}
