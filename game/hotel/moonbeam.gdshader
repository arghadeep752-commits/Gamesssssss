shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Dull moonlight in the dusty air behind a window. UV.x: metres from the window
// along the light, UV.y: across the sheet, UV2.x: metres until the floor.

uniform vec3 color = vec3(0.42, 0.56, 0.80);
uniform float strength = 0.0095;

varying vec3 world;
varying float whole;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	whole = UV2.x;
}

float cloud(vec3 at) {
	return 0.5 + 0.25 * sin(at.x * 2.3 + sin(at.y * 1.9 + TIME * 0.11) * 1.4) + 0.25 * sin(at.z * 2.7 - at.y * 1.3 + TIME * 0.07);
}

void fragment() {
	// Soft at the sides, weaker with every metre, gone before it meets the floor.
	float side = smoothstep(0.0, 0.42, UV.y) * smoothstep(1.0, 0.58, UV.y);
	float along = smoothstep(0.0, 0.35, UV.x) * exp(-UV.x * 0.42) * (1.0 - smoothstep(whole * 0.45, whole * 0.96, UV.x));
	// A sheet that is seen from its edge would be a hard line.
	vec3 flat_ = normalize(cross(dFdx(VERTEX), dFdy(VERTEX)));
	float facing = smoothstep(0.05, 0.6, abs(dot(flat_, normalize(VERTEX))));
	float near = smoothstep(0.4, 2.2, -VERTEX.z);
	ALBEDO = color * side * along * facing * near * mix(0.55, 1.0, cloud(world)) * strength * (OUTPUT_IS_SRGB ? 1.6 : 1.0);
}
