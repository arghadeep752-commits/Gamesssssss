shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// VARIANT
// Photo texture multiplied by the night light that was baked in Blender.
// No lamps are calculated while playing, so it stays fast on phones.
// hotel.gd replaces the VARIANT line with "#define METAL", "#define POLISH" or
// "#define DOOR", so that only the few special surfaces pay for their effect.

uniform sampler2D photo : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;
#ifdef DOOR
// A door has a second light for when it stands open, and blends while it turns.
uniform sampler2D baked_open : repeat_disable, filter_linear, hint_default_black;
uniform float open = 0.0;
#endif
// Colour that is multiplied on the photo (linear, may be above 1).
uniform vec3 tint = vec3(1.0);
// 0 keeps the colours of the photo, 1 uses only its pattern with the tint.
uniform float recolor = 0.0;
// Metres covered by one repeat of the photo.
uniform float photo_size = 2.0;
uniform bool turn_photo = false;
uniform vec2 photo_shift = vec2(0.0);
uniform float light_strength = 1.6;
// Light that is everywhere, only used outside.
uniform vec3 extra_light = vec3(0.0);
// 1 keeps the light close to the lanterns outside warm.
uniform float lamp_limit = 0.0;
// How much the bright moonlight on floors and walls is held back.
uniform float moonlight_dull = 3.0;
// Light the surface gives off by itself, for lamps and embers.
uniform float glow = 0.0;
uniform float metal = 0.0;
uniform float polish = 0.0;
// Dark blue air that swallows the far end of long rooms.
uniform vec3 night_air = vec3(0.0035, 0.006, 0.013);
uniform float air_density = 0.018;

#include "res://sky/night_look.gdshaderinc"

#ifdef METAL
varying float shine;
#endif

void vertex() {
	UV = (turn_photo ? UV.yx : UV) / photo_size + photo_shift;
#ifdef METAL
	// Metal gets a bright band that moves with the view.
	vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 normal = normalize(mat3(MODEL_MATRIX) * NORMAL);
	float up = reflect(normalize(world - CAMERA_POSITION_WORLD), normal).y;
	shine = mix(1.0, 0.35 + 1.5 * smoothstep(-0.25, 0.85, up), metal);
#endif
}

void fragment() {
	vec3 color = texture(photo, UV).rgb;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), recolor) * tint;
	// Stored as a cube root, which keeps the dark tones smooth.
	vec3 light = texture(baked_light, UV2).rgb;
#ifdef DOOR
	light = mix(light, texture(baked_open, UV2).rgb, open);
#endif
	// Right next to a lamp the stored red is at its limit: green and blue must not
	// go on rising there, or the warm light would turn yellow.
	float limit = smoothstep(0.75, 1.0, light.r) * lamp_limit;
	light.gb = mix(light.gb, min(light.gb, light.r * vec2(0.875, 0.70)), limit);
	light = light * light * light * 2.5 * light_strength + extra_light;
	// Soft limit, so walls next to a lamp do not turn plain white.
	light /= 1.0 + 0.4 * max(light.r, light.b);
	// In moonlight the eye hardly sees colours: everything turns silver blue.
	float moon = clamp((light.b - light.r) / (light.b * 0.55 + 0.03), 0.0, 1.0);
	// Moonlight is pale and weak: its bright patches are held back, the dim rest stays.
	light = mix(light, dot(light, vec3(0.3, 0.59, 0.11)) * vec3(0.90, 0.98, 1.10), moon * 0.5);
	light /= 1.0 + moonlight_dull * moon * light.b;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.75);
#ifdef METAL
	color *= shine;
#endif
	vec3 result = color * (light + glow);
#ifdef POLISH
	// A polished floor shines at a low angle.
	float rim = 1.0 - clamp(dot(normalize(NORMAL), VIEW), 0.0, 1.0);
	rim *= rim;
	result += light * rim * rim * polish;
#endif
	result = mix(night_air, result, exp(VERTEX.z * air_density));
	ALBEDO = night_grade(result, SCREEN_UV, OUTPUT_IS_SRGB);
}

