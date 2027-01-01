shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled, fog_disabled;
// Lawn and gravel of the garden. A mask made in Blender says where the ways are.
// wood: the ground of the wood behind the wall, with the road in its vertex colour.

uniform mediump sampler2D grass : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform mediump sampler2D gravel : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
// Red: gravel, green: large brighter and darker spots, blue: long or worn grass.
uniform mediump sampler2D mask : repeat_disable, filter_linear_mipmap;
uniform mediump sampler2D baked_light : repeat_disable, filter_linear, hint_default_black;

#include "res://hotel/outside/night_lit.gdshaderinc"

uniform bool wood = false;

varying mediump float road;
varying mediump float clear_;

void vertex() {
	road = COLOR.r;
	clear_ = night_clear(-(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
}

void fragment() {
	// UV is in metres.
	mediump vec3 lawn = texture(grass, UV / 2.4).rgb;
	// The same photo again, larger and turned, hides that it repeats.
	mediump vec3 large = texture(grass, vec2(UV.y, -UV.x) / 9.7).rgb;
	lawn = mix(lawn, lawn * large * 3.4, 0.55) * vec3(0.52, 0.60, 0.50);
	mediump vec3 stones = texture(gravel, UV / 1.7).rgb;
	stones = mix(stones, stones * texture(gravel, UV.yx / 7.3).rgb * 2.4, 0.4) * vec3(0.54, 0.555, 0.58);
	mediump vec3 color;
	mediump vec3 light;
	if (wood) {
		color = mix(lawn * 0.75, stones * 0.8, road);
		// The wood keeps most of the moonlight away.
		light = vec3(0.046, 0.064, 0.110) + vec3(0.52, 0.69, 0.95) * mix(0.10, 0.22, road) + OUTSIDE_EXTRA;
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
	ALBEDO = night_result(color, light, clear_, SCREEN_UV, OUTPUT_IS_SRGB);
}
