shader_type canvas_item;
render_mode unshaded, blend_disabled;
// Smears the picture along the way it moved while the view was turning.

uniform sampler2D screen : hint_screen_texture, repeat_disable, filter_linear;
// Way of the picture, as part of the screen.
uniform vec2 smear = vec2(0.0);
// Turning around the middle, in radians.
uniform float roll = 0.0;
uniform float aspect = 1.78;

const int SAMPLES = 9;

void fragment() {
	vec2 from_middle = SCREEN_UV - 0.5;
	vec2 around = vec2(-from_middle.y / aspect, from_middle.x * aspect) * roll;
	vec2 way = smear + around;
	// A different start for every pixel hides the single pictures.
	float start = fract(52.9829189 * fract(dot(FRAGCOORD.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	vec3 sum = vec3(0.0);
	for (int i = 0; i < SAMPLES; i++) {
		float share = (float(i) + 0.5 + start) / float(SAMPLES) - 0.5;
		sum += textureLod(screen, clamp(SCREEN_UV + way * share, vec2(0.001), vec2(0.999)), 0.0).rgb;
	}
	COLOR = vec4(sum / float(SAMPLES), 1.0);
}
