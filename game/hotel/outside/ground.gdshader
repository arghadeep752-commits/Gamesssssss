shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Lawn and gravel of the garden, and the solid parts of trees and other small things.
//   0: the garden. A mask made in Blender says where the ways are
//   1: the ground of the wood behind the wall, with the road in its vertex colour
//   2: trunks and so on. Their light was calculated before for every point

uniform int kind = 0;
// For 2 the photo of the thing.
uniform mediump sampler2D grass : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform mediump sampler2D gravel : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
// Red: gravel, green: large brighter and darker spots, blue: long or worn grass.
uniform mediump sampler2D mask : repeat_disable, filter_linear_mipmap;
uniform mediump sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;
// Only for 2: metres for one repeat, colour, and 1 when deep cracks stay dark.
uniform vec2 photo_size = vec2(1.0);
uniform mediump vec3 tint = vec3(1.0);
uniform mediump float bark = 0.0;

#include "res://hotel/outside/night_lit.gdshaderinc"

varying mediump vec3 stored;
varying mediump float clear_;

void vertex() {
	stored = COLOR.rgb;
	clear_ = night_clear(-(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
	if (kind == 2) {
		UV /= photo_size;
		stored = night_light(stored);
	}
}

void fragment() {
	mediump vec3 color;
	mediump vec3 light;
	if (kind == 2) {
		color = texture(grass, UV).rgb;
		color *= tint * mix(1.0, 0.55 + 1.2 * dot(color, vec3(1.3)), bark);
		light = stored;
	} else {
		// UV is in metres.
		mediump vec3 lawn = texture(grass, UV / 2.4).rgb;
		// The same photo again, larger and turned, hides that it repeats.
		mediump vec3 large = texture(grass, vec2(UV.y, -UV.x) / 9.7).rgb;
		lawn = mix(lawn, lawn * large * 3.4, 0.55) * vec3(0.52, 0.60, 0.50);
		mediump vec3 stones = texture(gravel, UV / 1.7).rgb;
		stones = mix(stones, stones * texture(gravel, UV.yx / 7.3).rgb * 2.4, 0.4) * vec3(0.54, 0.555, 0.58);
		if (kind == 1) {
			color = mix(lawn * 0.75, stones * 0.8, stored.r);
			// The wood keeps most of the moonlight away.
			light = vec3(0.046, 0.064, 0.110) + vec3(0.52, 0.69, 0.95) * mix(0.10, 0.22, stored.r) + OUTSIDE_EXTRA;
		} else {
			mediump vec3 look = texture(mask, UV2).rgb;
			// The edge of the gravel follows its stones.
			mediump float height = dot(stones, vec3(0.5)) - dot(lawn, vec3(0.9));
			mediump float way = smoothstep(0.32, 0.68, look.r + height * 0.35);
			lawn *= 0.62 + 0.76 * look.g;
			lawn = mix(lawn, lawn * vec3(0.62, 0.60, 0.52), look.b);
			stones *= 0.80 + 0.40 * look.g;
			color = mix(lawn, stones, way);
			light = night_light(texture(baked_light, UV2).rgb);
		}
	}
	mediump float moon = night_moon(light);
	light = night_dull(light, moon);
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon * 0.60);
	ALBEDO = night_grade(mix(OUTSIDE_AIR, color * light, clear_), SCREEN_UV, OUTPUT_IS_SRGB);
}
