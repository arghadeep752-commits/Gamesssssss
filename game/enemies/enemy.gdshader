shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// VARIANT
// Granny and Grandpa. night_lights.gd says from where the light comes at the
// place where they are, so they are as bright and as dark as the room around them.

uniform sampler2D albedo : source_color, repeat_enable, filter_linear_mipmap;
uniform vec3 tint = vec3(1.0);
// Where the skin shines by itself: the eyes.
uniform sampler2D shine : source_color, repeat_enable, filter_linear_mipmap, hint_default_black;
uniform float shine_strength = 0.0;
// Hair and rags are cut out of their picture.
uniform float cut_out = 0.0;
uniform float wet = 0.0;
uniform vec3 light_from = vec3(0.0, 1.0, 0.0);
uniform vec3 light_color = vec3(0.3);
uniform vec3 light_around = vec3(0.05);
uniform vec3 night_air = vec3(0.0035, 0.006, 0.013);
uniform float air_density = 0.018;

#include "res://sky/night_look.gdshaderinc"

varying vec3 facing;
varying vec3 world;

#ifdef SKIN
// The first three rows of every bone, see enemy.gd.
uniform vec4 bones[192];
#endif

void vertex() {
#ifdef SKIN
	ivec4 which = ivec4(CUSTOM0 * 255.0 + 0.5) * 3;
	vec4 a = bones[which.x] * CUSTOM1.x + bones[which.y] * CUSTOM1.y + bones[which.z] * CUSTOM1.z + bones[which.w] * CUSTOM1.w;
	vec4 b = bones[which.x + 1] * CUSTOM1.x + bones[which.y + 1] * CUSTOM1.y + bones[which.z + 1] * CUSTOM1.z + bones[which.w + 1] * CUSTOM1.w;
	vec4 c = bones[which.x + 2] * CUSTOM1.x + bones[which.y + 2] * CUSTOM1.y + bones[which.z + 2] * CUSTOM1.z + bones[which.w + 2] * CUSTOM1.w;
	vec4 at = vec4(VERTEX, 1.0);
	VERTEX = vec3(dot(a, at), dot(b, at), dot(c, at));
	NORMAL = normalize(vec3(dot(a.xyz, NORMAL), dot(b.xyz, NORMAL), dot(c.xyz, NORMAL)));
#endif
	facing = mat3(MODEL_MATRIX) * NORMAL;
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec4 picture = texture(albedo, UV);
	if (picture.a < cut_out) {
		discard;
	}
	vec3 color = picture.rgb * tint;
	vec3 normal = normalize(facing) * (FRONT_FACING ? 1.0 : -1.0);
	vec3 view = normalize(CAMERA_POSITION_WORLD - world);
	// Soft light on skin and cloth, dark on the side turned away from the lamp.
	float lamp = max((dot(normal, light_from) + 0.22) / 1.22, 0.0);
	vec3 light = light_color * lamp + light_around * (0.72 + 0.28 * normal.y);
	light /= 1.0 + 0.4 * max(light.r, light.b);
	vec3 result = color * light;
	float gleam = pow(max(dot(normal, normalize(light_from + view)), 0.0), 26.0);
	result += light_color * gleam * (0.035 + wet * 0.25);
	// A thin edge of light lets them stand out from the dark behind them.
	float rim = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
	result += (light_around * 0.55 + light_color * 0.05) * rim * (0.25 + dot(color, vec3(0.6)));
	result = mix(night_air, result, exp(VERTEX.z * air_density));
	result += texture(shine, UV).rgb * shine_strength;
	ALBEDO = night_grade(result, SCREEN_UV, OUTPUT_IS_SRGB);
}
