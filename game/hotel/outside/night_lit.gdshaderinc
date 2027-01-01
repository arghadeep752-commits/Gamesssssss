// Light and night air for everything outside that is not drawn with
// hotel/surfaces.gdshader. The numbers are the same as there.

#include "res://sky/night_look.gdshaderinc"

const mediump vec3 OUTSIDE_EXTRA = vec3(0.026, 0.037, 0.060);
const mediump vec3 OUTSIDE_AIR = vec3(0.0045, 0.0075, 0.0145);
const float OUTSIDE_DENSITY = 0.015;

// Light that was baked in Blender and stored as a cube root.
mediump vec3 night_light(mediump vec3 stored) {
	stored.gb = mix(stored.gb, min(stored.gb, stored.r * vec2(0.875, 0.70)), smoothstep(0.75, 1.0, stored.r));
	mediump vec3 light = stored * stored * stored * 5.0 + OUTSIDE_EXTRA;
	return light / (1.0 + 0.4 * max(light.r, light.b));
}

// How much of the air is still clear, for vertex functions. away: metres from the camera.
float night_clear(float away) {
	return exp(-away * OUTSIDE_DENSITY);
}

// clear_: see night_clear().
mediump vec3 night_result(mediump vec3 color, mediump vec3 light, mediump float clear_, vec2 screen_uv, bool opengl) {
	// How much of the light is moonlight. In it the eye hardly sees colours.
	mediump float moon = clamp((light.b - light.r) / (light.b * 0.55 + 0.03), 0.0, 1.0);
	light = mix(light, dot(light, vec3(0.3, 0.59, 0.11)) * vec3(0.90, 0.98, 1.10), moon * 0.5);
	light /= 1.0 + 0.25 * moon * light.b;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.60);
	return night_grade(mix(OUTSIDE_AIR, color * light, clear_), screen_uv, opengl);
}
