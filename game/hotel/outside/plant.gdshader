shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Trees, ivy, grass and ferns, and other small parts outside. Their light was
// calculated before for every point and comes as the colour of the mesh.
// Leaves and twigs are cut out of their photo.

uniform mediump sampler2D photo : source_color, repeat_enable, filter_linear_mipmap;
// Metres or parts of the photo for one repeat.
uniform vec2 photo_size = vec2(1.0);
uniform mediump vec3 tint = vec3(1.0);
// 0: nothing is cut out.
uniform mediump float cut_out = 0.0;
// Tufts farther away than this are not drawn, 0: always.
uniform float reach = 0.0;
// 1: deep cracks stay dark.
uniform mediump float bark = 0.0;

#include "res://hotel/outside/night_lit.gdshaderinc"

varying mediump vec3 lit;
varying mediump float clear_;

void vertex() {
	UV /= photo_size;
	lit = COLOR.rgb;
	if (reach > 0.0) {
		// They shrink into the ground before they vanish. CUSTOM0: from the root to here.
		vec3 up = CUSTOM0.xyz;
		VERTEX -= up * smoothstep(reach * 0.72, reach, distance(VERTEX - up, CAMERA_POSITION_WORLD));
	}
	clear_ = night_clear(-(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
}

void fragment() {
	mediump vec4 picture = texture(photo, UV);
	if (cut_out > 0.0) {
		// Far away the small gaps close, so that the plants do not get thinner.
		vec2 texel = UV * vec2(textureSize(photo, 0));
		float level = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
		if (picture.a * (1.0 + level * 0.25) < cut_out) {
			discard;
		}
	}
	mediump vec3 color = picture.rgb * tint * mix(1.0, 0.55 + 1.2 * dot(picture.rgb, vec3(1.3)), bark);
	ALBEDO = night_result(color, night_light(lit), clear_, SCREEN_UV, OUTPUT_IS_SRGB);
}
