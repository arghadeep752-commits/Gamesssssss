// Tone mapping and colour of the night, used by the hotel and by the sky.
// It is done here and not in the Environment, so it costs no extra pass.

// Overall brightness of the night.
const mediump float NIGHT_EXPOSURE = 0.88;
// Above 1: deeper shadows next to brighter pools of light.
const mediump float NIGHT_CONTRAST = 1.36;
const mediump float NIGHT_SATURATION = 1.28;
// Light of this strength becomes plain white.
const mediump float NIGHT_WHITE = 3.5;
// A little blue in the darkest parts, so black never looks empty.
const mediump vec3 NIGHT_SHADOW = vec3(0.0008, 0.0016, 0.0038);

// opengl: true for the OpenGL renderer, which already shows more contrast.
mediump vec3 night_grade(mediump vec3 color, vec2 screen_uv, bool opengl) {
	// Darker corners, like a film camera.
	mediump vec2 corner = screen_uv - 0.5;
	color *= NIGHT_EXPOSURE * (opengl ? 1.9 : 1.0) * (1.0 - 0.85 * dot(corner, corner));
	// Soft shoulder: lamps glow without burning out.
	color = color * (1.0 + color / (NIGHT_WHITE * NIGHT_WHITE)) / (1.0 + color);
	if (!opengl) {
		mediump float luma = dot(color, vec3(0.25, 0.6, 0.15)) + 0.0001;
		color = max(mix(vec3(luma), color, NIGHT_SATURATION), vec3(0.0));
		color *= pow(luma / 0.18, NIGHT_CONTRAST - 1.0);
	}
	return color + NIGHT_SHADOW;
}
