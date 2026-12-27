shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// A soft halo around every lamp, always turned to the camera.

uniform float strength = 0.050;

varying vec3 warm;

void vertex() {
	float size = length(MODEL_MATRIX[0].xyz);
	vec4 middle = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.0);
	// A little towards the camera, so that the lamp itself does not cut it.
	float away = length(middle.xyz);
	middle.xyz *= max(away - 0.16, 0.05) / max(away, 0.001);
	warm = COLOR.rgb * smoothstep(0.35, 1.5, away);
	POSITION = PROJECTION_MATRIX * (middle + vec4(VERTEX.xy * size, 0.0, 0.0));
}

void fragment() {
	float r = length(UV * 2.0 - 1.0);
	float edge = max(1.0 - r, 0.0);
	// A bright heart and a wide, weak ring of haze.
	float halo = edge * edge * (0.45 + 1.9 * exp(-r * r * 14.0));
	ALBEDO = warm * halo * strength * (OUTPUT_IS_SRGB ? 1.5 : 1.0);
}
