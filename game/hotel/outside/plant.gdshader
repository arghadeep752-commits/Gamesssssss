shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// VARIANT
// Trees, ivy, grass and ferns, and other small parts outside. Their light was
// calculated in Blender for every point and comes as the colour of the mesh.
// outside.gd replaces the VARIANT line:
// CUT: leaves and twigs, cut out of their photo. BARK: finer light on trunks.
// FIR: the wood behind the wall. TUFT: grass and ferns, lit by the ground.

uniform sampler2D photo : source_color, repeat_enable, filter_linear_mipmap;
// Metres or parts of the photo for one repeat.
uniform vec2 photo_size = vec2(1.0);
uniform vec3 tint = vec3(1.0);
uniform float cut_out = 0.42;
// Tufts farther away than this are not drawn.
uniform float reach = 40.0;
uniform sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;

#include "res://hotel/outside/night_lit.gdshaderinc"

varying vec3 lit;

void vertex() {
#ifdef TUFT
	UV *= photo_size;
	vec3 root = MODEL_MATRIX[3].xyz;
	// The same place in the light map of the ground. North is up there.
	vec3 ground = textureLod(baked_light, vec2((root.x + 37.0) / 74.0, (root.z + 29.0) / 76.0), 0.0).rgb;
	// Darker near the ground.
	lit = ground * mix(0.66, 1.06, clamp(VERTEX.y * 3.0, 0.0, 1.0));
	float away = distance(root, CAMERA_POSITION_WORLD);
	// They shrink into the ground before they vanish.
	VERTEX *= 1.0 - smoothstep(reach * 0.72, reach, away);
#else
	UV /= photo_size;
#ifdef FIR
	vec3 from_moon = normalize(vec3(-0.26, 0.50, 0.82));
	vec3 outward = normalize(mat3(MODEL_MATRIX) * vec3(VERTEX.x, 0.0, VERTEX.z) + vec3(0.0001));
	float side = 0.55 + 0.45 * dot(outward, normalize(vec3(from_moon.x, 0.0, from_moon.z)));
	vec3 light = vec3(0.046, 0.064, 0.110) * 0.7 + vec3(0.52, 0.69, 0.95) * 0.40 * side * COLOR.r;
	lit = pow(light * COLOR.r / 2.5, vec3(1.0 / 3.0));
#else
	lit = COLOR.rgb;
#endif
#endif
}

void fragment() {
	vec4 picture = texture(photo, UV);
#ifdef CUT
	// Far away the small gaps close, so that the plants do not get thinner.
	vec2 texel = UV * vec2(textureSize(photo, 0));
	float level = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
	if (picture.a * (1.0 + level * 0.25) < cut_out) {
		discard;
	}
#endif
	vec3 color = picture.rgb * tint;
	vec3 light = night_light(lit);
#ifdef BARK
	// Deep cracks stay dark.
	color *= 0.55 + 1.2 * dot(picture.rgb, vec3(1.3));
#endif
	ALBEDO = night_result(color, light, -VERTEX.z, SCREEN_UV, OUTPUT_IS_SRGB);
}
