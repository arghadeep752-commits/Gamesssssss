shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Dull moonlight in the dusty air behind a window. How strong it is along every
// sheet of light stands in its colour (tools/pack.gd).

uniform vec3 color = vec3(0.42, 0.56, 0.80);
uniform float strength = 0.0095;

varying mediump vec3 light;

float cloud(vec3 at) {
	return 0.5 + 0.25 * sin(at.x * 2.3 + sin(at.y * 1.9 + TIME * 0.11) * 1.4) + 0.25 * sin(at.z * 2.7 - at.y * 1.3 + TIME * 0.07);
}

void vertex() {
	vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 view = world - CAMERA_POSITION_WORLD;
	// A sheet that is seen from its edge would be a hard line.
	float facing = smoothstep(0.05, 0.6, abs(dot(NORMAL, view / max(length(view), 0.001))));
	float near = smoothstep(0.4, 2.2, -(VIEW_MATRIX * vec4(world, 1.0)).z);
	light = color * (COLOR.r * facing * near * mix(0.55, 1.0, cloud(world)) * strength * (OUTPUT_IS_SRGB ? 1.6 : 1.0));
}

void fragment() {
	ALBEDO = light;
}
