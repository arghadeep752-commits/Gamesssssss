shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// A soft halo around every lamp, always turned to the camera. How bright it is
// from the middle to the edge stands in the colour of the disc (tools/pack.gd),
// so nothing has to be calculated for the many pixels it covers.

uniform float strength = 0.050;

varying mediump vec3 warm;

void vertex() {
	float size = length(MODEL_MATRIX[0].xyz);
	vec4 middle = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.0);
	// A little towards the camera, so that the lamp itself does not cut it.
	float away = length(middle.xyz);
	middle.xyz *= max(away - 0.16, 0.05) / max(away, 0.001);
	warm = COLOR.rgb * (2.35 * strength * (OUTPUT_IS_SRGB ? 1.5 : 1.0) * smoothstep(0.35, 1.5, away));
	POSITION = PROJECTION_MATRIX * (middle + vec4(VERTEX.xy * size, 0.0, 0.0));
}

void fragment() {
	ALBEDO = warm;
}
