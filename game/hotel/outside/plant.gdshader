shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Leaves, twigs, grass and ferns, cut out of their photo. Their light was calculated
// before for every point and comes as the colour of the mesh. Solid parts like trunks
// are drawn with ground.gdshader: cheap phones draw them much faster when nothing can
// be cut out.

uniform mediump sampler2D photo : source_color, repeat_enable, filter_linear_mipmap;
// Metres or parts of the photo for one repeat.
uniform vec2 photo_size = vec2(1.0);
uniform mediump vec3 tint = vec3(1.0);
uniform mediump float cut_out = 0.42;
// Tufts farther away than this are not drawn, 0: always.
uniform float reach = 0.0;

#include "res://hotel/outside/night_lit.gdshaderinc"

varying mediump vec3 lit;
varying mediump float moon;
varying mediump float clear_;

void vertex() {
	UV /= photo_size;
	lit = night_light(COLOR.rgb);
	moon = night_moon(lit);
	lit = night_dull(lit, moon);
	moon *= 0.60;
	if (reach > 0.0) {
		// They shrink into the ground before they vanish. CUSTOM0: from the root to here.
		vec3 up = CUSTOM0.xyz;
		VERTEX -= up * smoothstep(reach * 0.72, reach, distance(VERTEX - up, CAMERA_POSITION_WORLD));
	}
	clear_ = night_clear(-(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
}

void fragment() {
	mediump vec4 picture = texture(photo, UV);
	// Far away the small gaps close, so that the plants do not get thinner.
	vec2 texel = fwidth(UV) * vec2(textureSize(photo, 0));
	mediump float level = max(0.0, log2(max(texel.x, texel.y)));
	if (picture.a * (1.0 + level * 0.25) < cut_out) {
		discard;
	}
	mediump vec3 color = picture.rgb * tint;
	color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11)) * 1.7 + 0.015), moon);
	ALBEDO = night_grade(mix(OUTSIDE_AIR, color * lit, clear_), SCREEN_UV, OUTPUT_IS_SRGB);
}
