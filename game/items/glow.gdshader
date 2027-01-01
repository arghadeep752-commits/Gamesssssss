shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
// A soft light around a thing. Far away it does not get smaller than a certain
// size, so it can always be found. How bright it is from the middle to the edge
// stands in the colour of the disc (tools/pack.gd).

uniform vec3 color : source_color = vec3(1.0, 0.72, 0.26);
// Metres, and share of the height of the picture.
uniform float size = 0.52;
uniform float smallest = 0.062;

varying mediump vec3 light;

void vertex() {
	vec4 middle = MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0);
	float far = length(middle.xyz);
	// Height of the picture at this distance.
	float high = 2.0 * abs(middle.z) / abs(PROJECTION_MATRIX[1][1]);
	float wide = max(size, smallest * high);
	middle.xy += VERTEX.xy * wide;
	POSITION = PROJECTION_MATRIX * middle;
	float beat = 0.82 + 0.18 * sin(TIME * 3.4);
	light = color * (COLOR.r * beat * mix(0.34, 0.24, smoothstep(5.0, 45.0, far)));
}

void fragment() {
	ALBEDO = light;
}
