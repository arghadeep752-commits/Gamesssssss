shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// All surfaces of the hotel: a photo multiplied by the night light that was baked in
// Blender. No lamps are calculated while playing, so it is fast on cheap phones.
// The photos are the layers of one picture, and what makes the surfaces different
// stands in the corners of the models (tools/pack.gd), so a room needs few calls.
//   COLOR: square root of an eighth of the colour that is multiplied on the photo
//   CUSTOM0: layer of the photo, only its pattern (1) or also its colours (0),
//            how much it is metal (or polished), light it gives off by itself
// Everything is in this one shader, because cheap phones need more than a second
// for every shader when the game is started for the first time.

uniform mediump sampler2DArray photos : repeat_enable, filter_linear_mipmap_anisotropic;
uniform mediump sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;
// A door has a second light for when it stands open, and blends while it turns.
uniform mediump sampler2D baked_open : repeat_disable, filter_linear, hint_default_black;
uniform mediump float open = 0.0;
// 1: a floor that shines at a low angle.
uniform mediump float polished = 0.0;
uniform mediump float light_strength = 4.0;
// Light that is everywhere, only used outside.
uniform mediump vec3 extra_light = vec3(0.0);
// 1 keeps the light close to the lanterns outside warm.
uniform mediump float lamp_limit = 0.0;
// How much the bright moonlight on floors and walls is held back.
uniform mediump float moon_dull = 3.0;
// Dark blue air that swallows the far end of long rooms.
uniform mediump vec3 night_air = vec3(0.0035, 0.006, 0.013);
uniform float air_density = 0.018;

#include "res://sky/night_look.gdshaderinc"

varying mediump vec3 tint;
varying mediump vec3 look;
varying mediump float clear_;
varying flat float layer;
varying flat mediump vec3 upward;

void vertex() {
	tint = COLOR.rgb * COLOR.rgb * 8.0;
	layer = floor(CUSTOM0.r * 255.0 + 0.5);
	look = CUSTOM0.gba * vec3(1.0, 1.0, 4.0);
	if (polished < 0.5) {
		// Metal gets a bright band that moves with the view.
		vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
		vec3 normal = normalize(mat3(MODEL_MATRIX) * NORMAL);
		float up = reflect(normalize(world - CAMERA_POSITION_WORLD), normal).y;
		tint *= mix(1.0, 0.35 + 1.5 * smoothstep(-0.25, 0.85, up), look.y);
	}
	upward = (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
	clear_ = exp((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z * air_density);
}

void fragment() {
	mediump vec3 color = texture(photos, vec3(UV, layer)).rgb;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), look.x) * tint;
	// Stored as a cube root, which keeps the dark tones smooth.
	mediump vec3 light = texture(baked_light, UV2).rgb;
	if (open > 0.0) {
		light = mix(light, texture(baked_open, UV2).rgb, open);
	}
	// Right next to a lamp the stored red is at its limit: green and blue must not
	// go on rising there, or the warm light would turn yellow.
	light.gb = mix(light.gb, min(light.gb, light.r * vec2(0.875, 0.70)), smoothstep(0.75, 1.0, light.r) * lamp_limit);
	light = light * light * light * light_strength + extra_light;
	// Soft limit, so walls next to a lamp do not turn plain white.
	light /= 1.0 + 0.4 * max(light.r, light.b);
	// In moonlight the eye hardly sees colours: everything turns silver blue.
	mediump float moon = clamp((light.b - light.r) / (light.b * 0.55 + 0.03), 0.0, 1.0);
	// Moonlight is pale and weak: its bright patches are held back, the dim rest stays.
	light = mix(light, dot(light, vec3(0.3, 0.59, 0.11)) * vec3(0.90, 0.98, 1.10), moon * 0.5);
	light /= 1.0 + moon_dull * moon * light.b;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.75);
	mediump vec3 result = color * (light + look.z);
	if (polished > 0.5) {
		mediump float rim = 1.0 - clamp(dot(upward, VIEW), 0.0, 1.0);
		rim *= rim;
		result += light * rim * rim * look.y;
	}
	ALBEDO = night_grade(mix(night_air, result, clear_), SCREEN_UV, OUTPUT_IS_SRGB);
}
