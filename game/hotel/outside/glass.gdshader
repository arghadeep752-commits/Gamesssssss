shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// Window panes seen from outside: the lit room behind them is a picture taken in
// the game, and the night sky is mirrored in the glass.
//   0: a pane, 1: the water of the fountain
//   2: the sky itself, on a dome that always stays around the camera (dome.res, made
//      by tools/pack.gd)

uniform sampler2D photo : source_color, repeat_disable, filter_linear;
uniform sampler2D rooms : source_color, repeat_disable, filter_linear_mipmap;
uniform float lamps_on = 0.0;
uniform int kind = 0;

#include "res://hotel/outside/night_lit.gdshaderinc"
#include "res://sky/night_photo.gdshaderinc"

const float AWAY = 120.0;

varying vec3 world;
varying vec3 facing;

void vertex() {
	if (kind == 2) {
		POSITION = PROJECTION_MATRIX * (VIEW_MATRIX * vec4(mat3(MODEL_MATRIX) * VERTEX * AWAY + CAMERA_POSITION_WORLD, 1.0));
	} else {
		POSITION = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	}
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = mat3(MODEL_MATRIX) * NORMAL;
}

vec3 behind_glass(vec2 uv, float away, vec3 camera, float time) {
	vec3 view = normalize(world - camera);
	vec3 normal = normalize(facing);
	float mirror;
	vec3 result;
	if (kind == 1) {
		// Small slow waves.
		float t = time * 0.7;
		vec2 at = world.xz * 5.0;
		normal = normalize(normal + 0.005 * vec3(sin(at.x * 1.3 + at.y * 2.1 + t) + sin(at.y * 3.7 - t * 1.4), 0.0,
				cos(at.y * 1.1 - at.x * 1.9 + t * 1.2) + sin(at.x * 3.1 + t * 0.8)));
		mirror = 0.05 + 0.95 * pow(1.0 - max(dot(-view, normal), 0.0), 4.0);
		result = vec3(0.004, 0.007, 0.009);
	} else {
		// Old glass is not quite even.
		normal = normalize(normal + 0.006 * vec3(sin(world.y * 9.0 + world.x * 3.0), cos(world.x * 7.0 + world.z * 7.0 + world.y * 4.0), sin(world.y * 6.0)));
		mirror = 0.045 + 0.90 * pow(1.0 - max(dot(-view, normal), 0.0), 5.0);
		result = vec3(0.0035, 0.004, 0.005);
		if (lamps_on > 0.5) {
			// The picture moves a little behind the frame, like a real room.
			vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), facing));
			vec2 shift = vec2(dot(view, along), -view.y) / max(-dot(view, normalize(facing)), 0.25);
			vec2 cell = vec2(8.0, 6.0);
			vec2 corner = floor(uv * cell * 0.99999);
			vec2 inside = clamp(fract(uv * cell) + clamp(shift, vec2(-0.6), vec2(0.6)) * 0.07, vec2(0.012), vec2(0.988));
			result = textureLod(rooms, (corner + inside) / cell, 0.0).rgb * 1.7;
		}
	}
	vec3 bounced = reflect(view, normal);
	bounced.y = abs(bounced.y);
	vec3 sky = night_photo_light(textureLod(photo, night_photo_uv(bounced), 0.0).rgb);
	return mix(OUTSIDE_AIR, result + sky * mirror, night_clear(away));
}

void fragment() {
	if (kind == 2) {
		ALBEDO = night_grade(night_photo_light(texture(photo, UV).rgb), SCREEN_UV, false);
	} else {
		ALBEDO = night_grade(behind_glass(UV, -VERTEX.z, CAMERA_POSITION_WORLD, TIME), SCREEN_UV, OUTPUT_IS_SRGB);
	}
}
