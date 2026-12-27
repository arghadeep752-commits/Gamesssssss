shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
// A soft light around a thing. Far away it does not get smaller than a certain
// size, so it can always be found.

uniform vec3 color : source_color = vec3(1.0, 0.72, 0.26);
// Metres, and share of the height of the picture.
uniform float size = 0.52;
uniform float smallest = 0.062;

varying float far;

void vertex() {
	vec4 middle = MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0);
	far = length(middle.xyz);
	// Height of the picture at this distance.
	float high = 2.0 * abs(middle.z) / abs(PROJECTION_MATRIX[1][1]);
	float wide = max(size, smallest * high);
	middle.xy += VERTEX.xy * wide;
	POSITION = PROJECTION_MATRIX * middle;
}

void fragment() {
	float away = length(UV - 0.5) * 2.0;
	float light = exp(-away * away * 5.0) * (1.0 - smoothstep(0.75, 1.0, away));
	float beat = 0.82 + 0.18 * sin(TIME * 3.4);
	ALBEDO = color * light * beat * mix(0.34, 0.24, smoothstep(5.0, 45.0, far));
}
