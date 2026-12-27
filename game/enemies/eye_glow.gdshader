shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// A little white light around an eye. It is only seen from the front.

// Where the face looks.
uniform vec3 ahead = vec3(0.0, 0.0, -1.0);
uniform float size = 0.085;
uniform float strength = 0.34;

varying float seen;

void vertex() {
	vec3 at = MODEL_MATRIX[3].xyz;
	vec3 to_camera = CAMERA_POSITION_WORLD - at;
	float away = length(to_camera);
	seen = smoothstep(0.05, 0.55, dot(ahead, to_camera / max(away, 0.001)));
	// In front of the lids, and never smaller than a few pixels far away.
	vec4 middle = VIEW_MATRIX * vec4(at + to_camera / max(away, 0.001) * 0.05, 1.0);
	float wide = size * (1.0 + 0.055 * away);
	POSITION = PROJECTION_MATRIX * (middle + vec4(VERTEX.xy * 2.0 * wide, 0.0, 0.0));
}

void fragment() {
	float r = length(UV * 2.0 - 1.0);
	float edge = max(1.0 - r, 0.0);
	ALBEDO = vec3(0.93, 0.97, 1.0) * (edge * edge * 0.35 + exp(-r * r * 22.0)) * seen * strength;
}
