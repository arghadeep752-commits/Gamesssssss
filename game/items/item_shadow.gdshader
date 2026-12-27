shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// Soft dark spot on the floor below a thing.

uniform float strength = 0.62;

void vertex() {
	// Lies on the floor without flickering.
	POSITION = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	POSITION.z += 0.00004 * POSITION.w;
}

void fragment() {
	vec2 at = abs(UV * 2.0 - 1.0);
	float edge = (1.0 - smoothstep(0.45, 1.0, at.x)) * (1.0 - smoothstep(0.45, 1.0, at.y));
	ALBEDO = vec3(0.001, 0.0012, 0.002);
	ALPHA = edge * strength;
}
