shader_type sky;
render_mode use_debanding;
// The sky of the night: a photo with moon, stars and the hills around the hotel.

uniform sampler2D photo : source_color, repeat_disable, filter_linear;

#include "res://sky/night_look.gdshaderinc"
#include "res://sky/night_photo.gdshaderinc"

void sky() {
	vec3 light = night_photo_light(textureLod(photo, night_photo_uv(EYEDIR), 0.0).rgb);
	COLOR = night_grade(light, SCREEN_UV, false);
}
