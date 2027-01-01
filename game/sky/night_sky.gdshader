shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
// The sky of the night: a photo with moon, stars and the hills around the hotel, on
// a dome that always stays around the camera (dome.res, made by tools/pack.gd).

uniform mediump sampler2D photo : source_color, repeat_disable, filter_linear;

#include "res://sky/night_look.gdshaderinc"
#include "res://sky/night_photo.gdshaderinc"

const float AWAY = 120.0;

void vertex() {
	POSITION = PROJECTION_MATRIX * (VIEW_MATRIX * vec4(mat3(MODEL_MATRIX) * VERTEX * AWAY + CAMERA_POSITION_WORLD, 1.0));
}

void fragment() {
	ALBEDO = night_grade(night_photo_light(texture(photo, UV).rgb), SCREEN_UV, false);
}
