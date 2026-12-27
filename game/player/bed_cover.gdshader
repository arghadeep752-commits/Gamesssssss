shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// The blanket over the legs of the player while he lies in bed. It uses the same
// photo and the same baked light as the bed, and is lifted by legs and feet.

uniform sampler2D photo : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;
uniform vec3 tint = vec3(1.0);
uniform float recolor = 0.0;
uniform float photo_size = 2.0;
uniform float light_strength = 1.6;
uniform float moonlight_dull = 3.0;
uniform vec3 night_air = vec3(0.0035, 0.006, 0.013);
uniform float air_density = 0.018;
// How much of the legs is still below the blanket.
uniform float amount = 1.0;
// How far the left and the right knee are lifted, and how the feet tip, in metres.
uniform vec2 knees = vec2(0.0);
uniform float feet = 0.0;

#include "res://sky/night_look.gdshaderinc"

varying vec3 surface;

// One leg: thigh, knee, shin and foot.
float leg(vec2 at, float middle, float knee) {
	float along = -at.y;
	float thick = mix(0.105, 0.062, smoothstep(0.0, 0.82, along));
	float wide = mix(0.115, 0.075, smoothstep(0.0, 0.82, along));
	// The foot stands up at the end.
	float foot = smoothstep(0.74, 0.84, along) * (1.0 - smoothstep(0.88, 0.97, along));
	thick += foot * (0.085 + feet);
	thick += knee * exp(-pow((along - 0.42) / 0.20, 2.0));
	wide += knee * 0.35 * exp(-pow((along - 0.42) / 0.24, 2.0));
	float side = (at.x - middle) / wide;
	float round_ = exp(-side * side * 1.15);
	return thick * round_ * smoothstep(-0.36, -0.05, along) * (1.0 - smoothstep(0.90, 1.0, along));
}

// Small folds between the legs and beside them.
float folds(vec2 at) {
	return 0.006 * sin(at.x * 31.0 + sin(at.y * 9.0) * 1.7) * sin(at.y * 13.0 + at.x * 5.0)
			+ 0.004 * sin((at.x * 1.7 + at.y) * 24.0);
}

float height(vec2 at) {
	float a = leg(at, -0.115, knees.x);
	float b = leg(at, 0.115, knees.y);
	// The blanket hangs from one leg to the other.
	float both = log(exp(a * 22.0) + exp(b * 22.0)) / 22.0 - 0.0315;
	float edge = smoothstep(0.58, 0.46, abs(at.x)) * smoothstep(1.0, 0.94, -at.y) * smoothstep(-0.36, -0.24, -at.y);
	return (max(both, 0.0) + folds(at) * smoothstep(0.0, 0.05, both)) * edge * amount;
}

void vertex() {
	vec2 at = VERTEX.xz;
	float here = height(at);
	const float STEP = 0.012;
	surface = normalize(vec3(here - height(at + vec2(STEP, 0.0)), STEP, here - height(at + vec2(0.0, STEP))));
	VERTEX.y += here;
	UV = UV / photo_size;
}

void fragment() {
	vec3 color = texture(photo, UV).rgb;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), recolor) * tint;
	vec3 light = texture(baked_light, UV2).rgb;
	light = light * light * light * 2.5 * light_strength;
	light /= 1.0 + 0.4 * max(light.r, light.b);
	float moon = clamp((light.b - light.r) / (light.b * 0.55 + 0.03), 0.0, 1.0);
	light = mix(light, dot(light, vec3(0.3, 0.59, 0.11)) * vec3(0.90, 0.98, 1.10), moon * 0.5);
	light /= 1.0 + moonlight_dull * moon * light.b;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.75);
	// The lamp stands behind his head, so the far side of every fold is darker.
	vec3 n = normalize(surface);
	float shade = 0.45 + 0.55 * clamp(n.y, 0.0, 1.0) + 0.42 * n.z - 0.12 * abs(n.x);
	vec3 result = color * light * clamp(shade, 0.12, 1.35);
	result = mix(night_air, result, exp(VERTEX.z * air_density));
	ALBEDO = night_grade(result, SCREEN_UV, OUTPUT_IS_SRGB);
}
