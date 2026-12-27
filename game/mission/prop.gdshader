shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// VARIANT
// Tools, keys and the locks of the gate. The colours, how much every place shines
// and the small bumps come from pictures (UV2) that were made from photos of real
// metal, rust and wood. night_lights.gd says from where the light comes.
// NOTE: a sheet of paper with the code of the gate written on it.

uniform sampler2D albedo : source_color, repeat_disable, filter_linear_mipmap_anisotropic;
// Red: shine, green: height.
uniform sampler2D data : repeat_disable, filter_linear_mipmap;
uniform float depth = 0.0016;
uniform vec3 light_from = vec3(0.0, 1.0, 0.0);
uniform vec3 light_color = vec3(0.3);
uniform vec3 light_around = vec3(0.05);
// 1 while it is in the hand: drawn in front of everything, like the arm.
uniform float in_hand = 0.0;
// Things to find are a little brighter than their surroundings while they lie.
uniform float lift = 1.0;
uniform vec3 night_air = vec3(0.0035, 0.006, 0.013);
uniform float air_density = 0.018;
#ifdef NOTE
uniform sampler2D ink : repeat_disable, filter_linear_mipmap;
uniform ivec4 code = ivec4(0);
varying float front;
#endif

#include "res://sky/night_look.gdshaderinc"

varying vec3 facing;
varying vec3 world;

void vertex() {
	facing = mat3(MODEL_MATRIX) * NORMAL;
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
#ifdef NOTE
	front = NORMAL.y;
#endif
	vec4 at = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	at.z = mix(at.z, at.w, in_hand * 0.9);
	POSITION = at;
}

#ifdef NOTE
float writing(vec2 at) {
	float drawn = 0.0;
	vec2 head = (at - vec2(0.13, 0.13)) / vec2(0.72, 0.188);
	if (head.x > 0.0 && head.x < 1.0 && head.y > 0.0 && head.y < 1.0) {
		drawn = textureLod(ink, vec2(head.x * 0.203, 0.627 + head.y * 0.37), 0.0).r;
	}
	vec2 row = (at - vec2(0.09, 0.44)) / vec2(0.82, 0.182);
	if (row.x > 0.0 && row.x < 1.0 && row.y > 0.0 && row.y < 1.0) {
		int place = int(row.x * 4.0);
		drawn = textureLod(ink, vec2((float(code[place]) + fract(row.x * 4.0)) * 0.1, row.y * 0.62), 0.0).r;
	}
	return drawn;
}
#endif

void fragment() {
	vec3 color = texture(albedo, UV2).rgb;
	vec2 look = texture(data, UV2).rg;
#ifdef NOTE
	if (front > 0.0) {
		color = mix(color, vec3(0.012, 0.014, 0.035), writing(UV) * 0.92);
	}
#endif
	// Bumps: the slope of the height bends the direction the surface faces.
	vec3 normal = normalize(facing);
	vec2 across = dFdx(UV2);
	vec2 down = dFdy(UV2);
	float rise_x = texture(data, UV2 + across).g - look.g;
	float rise_y = texture(data, UV2 + down).g - look.g;
	vec3 step_x = dFdx(world);
	vec3 step_y = dFdy(world);
	vec3 r1 = cross(step_y, normal);
	vec3 r2 = cross(normal, step_x);
	float area = dot(step_x, r1);
	normal = normalize(abs(area) * normal - sign(area) * (rise_x * r1 + rise_y * r2) * depth);

	vec3 view = normalize(CAMERA_POSITION_WORLD - world);
	float lamp = 0.12 + 0.88 * max(dot(normal, light_from), 0.0);
	vec3 around = light_around * mix(lift, 1.0, in_hand);
	vec3 light = light_color * lamp + around * (0.75 + 0.25 * normal.y);
	light /= 1.0 + 0.4 * max(light.r, light.b);
	vec3 result = color * light * (1.0 - 0.45 * look.r);
	// Shine of the lamp, and the dim room that is mirrored in bare metal.
	float power = mix(6.0, 70.0, look.r);
	float shine = pow(max(dot(normal, normalize(light_from + view)), 0.0), power) * (power + 8.0) * 0.045;
	vec3 mirrored = mix(vec3(0.35), color * 1.5, look.r);
	result += mirrored * light_color * shine * look.r;
	vec3 bounce = reflect(-view, normal);
	float room = mix(0.15, 1.0, smoothstep(-0.35, 0.75, bounce.y)) * (0.75 + 0.25 * sin(bounce.x * 7.0 + 1.0));
	result += color * look.r * room * (around * 2.2 + light_color * 0.30);
	result = mix(night_air, result, exp(VERTEX.z * air_density));
	ALBEDO = night_grade(result, SCREEN_UV, OUTPUT_IS_SRGB);
}
