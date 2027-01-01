shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// VARIANT
// All surfaces of the hotel: a photo multiplied by the night light that was baked in
// Blender. No lamps are calculated while playing, so it is fast on cheap phones.
// The photos are the layers of one picture, and what makes the surfaces different
// stands in the corners of the models (tools/pack.gd), so a room needs few calls.
//   COLOR: square root of an eighth of the colour that is multiplied on the photo
//   CUSTOM0: layer of the photo, only its pattern (1) or also its colours (0),
//            how much it is metal (or polished), light it gives off by itself
// hotel.gd replaces the VARIANT line:
// POLISH: shines at a low angle, DOOR: has a second light for when it stands open,
// OUTSIDE: lit by the open sky.

uniform mediump sampler2DArray photos : repeat_enable, filter_linear_mipmap_anisotropic;
uniform mediump sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;
#ifdef DOOR
uniform mediump sampler2D baked_open : repeat_disable, filter_linear, hint_default_black;
uniform mediump float open = 0.0;
#endif

#ifdef OUTSIDE
const mediump float BRIGHT = 5.0;
const mediump vec3 EXTRA = vec3(0.026, 0.037, 0.060);
const mediump float MOON_DULL = 0.25;
const mediump vec3 AIR = vec3(0.0045, 0.0075, 0.0145);
const float DENSITY = 0.015;
#else
const mediump float BRIGHT = 4.0;
// How much the bright moonlight on floors and walls is held back.
const mediump float MOON_DULL = 3.0;
// Dark blue air that swallows the far end of long rooms.
const mediump vec3 AIR = vec3(0.0035, 0.006, 0.013);
const float DENSITY = 0.018;
#endif

#include "res://sky/night_look.gdshaderinc"

varying mediump vec3 tint;
varying mediump vec3 look;
varying mediump float clear_;
varying flat float layer;

void vertex() {
	tint = COLOR.rgb * COLOR.rgb * 8.0;
	layer = floor(CUSTOM0.r * 255.0 + 0.5);
	look = CUSTOM0.gba * vec3(1.0, 1.0, 4.0);
#ifndef POLISH
	// Metal gets a bright band that moves with the view.
	vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 normal = normalize(mat3(MODEL_MATRIX) * NORMAL);
	float up = reflect(normalize(world - CAMERA_POSITION_WORLD), normal).y;
	tint *= mix(1.0, 0.35 + 1.5 * smoothstep(-0.25, 0.85, up), look.y);
#endif
	clear_ = exp((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z * DENSITY);
}

void fragment() {
	mediump vec3 color = texture(photos, vec3(UV, layer)).rgb;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), look.x) * tint;
	// Stored as a cube root, which keeps the dark tones smooth.
	mediump vec3 light = texture(baked_light, UV2).rgb;
#ifdef DOOR
	light = mix(light, texture(baked_open, UV2).rgb, open);
#endif
#ifdef OUTSIDE
	// Right next to a lamp the stored red is at its limit: green and blue must not
	// go on rising there, or the warm light would turn yellow.
	light.gb = mix(light.gb, min(light.gb, light.r * vec2(0.875, 0.70)), smoothstep(0.75, 1.0, light.r));
	light = light * light * light * BRIGHT + EXTRA;
#else
	light = light * light * light * BRIGHT;
#endif
	// Soft limit, so walls next to a lamp do not turn plain white.
	light /= 1.0 + 0.4 * max(light.r, light.b);
	// In moonlight the eye hardly sees colours: everything turns silver blue.
	mediump float moon = clamp((light.b - light.r) / (light.b * 0.55 + 0.03), 0.0, 1.0);
	// Moonlight is pale and weak: its bright patches are held back, the dim rest stays.
	light = mix(light, dot(light, vec3(0.3, 0.59, 0.11)) * vec3(0.90, 0.98, 1.10), moon * 0.5);
	light /= 1.0 + MOON_DULL * moon * light.b;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.75);
	mediump vec3 result = color * (light + look.z);
#ifdef POLISH
	// A polished floor shines at a low angle.
	mediump float rim = 1.0 - clamp(dot(normalize(NORMAL), VIEW), 0.0, 1.0);
	rim *= rim;
	result += light * rim * rim * look.y;
#endif
	ALBEDO = night_grade(mix(AIR, result, clear_), SCREEN_UV, OUTPUT_IS_SRGB);
}
