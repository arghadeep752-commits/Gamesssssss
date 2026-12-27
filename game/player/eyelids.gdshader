shader_type canvas_item;
render_mode unshaded;
// The eyelids of the player: two dark lids with a soft, curved edge.

// 0 is shut, 1 is open, a little more takes the lids completely off the screen.
uniform float open = 0.0;

void fragment() {
	vec2 at = UV * 2.0 - 1.0;
	// The opening is an almond: widest in the middle, closed in the corners.
	float curve = 1.0 - 0.42 * at.x * at.x;
	// The upper lid does most of the way.
	float up = open * 1.30 * curve - (1.0 - open) * 0.10;
	float down = open * 1.18 * curve + (1.0 - open) * 0.06;
	float soft = mix(0.10, 0.34, clamp(open, 0.0, 1.0));
	float top = smoothstep(up - soft, up + soft * 0.35, -at.y);
	float bottom = smoothstep(down - soft, down + soft * 0.35, at.y);
	float dark = max(top, bottom);
	dark = mix(1.0, dark, smoothstep(0.0, 0.07, open));
	// Everything is dim until the eyes are open.
	dark = max(dark, 0.45 * (1.0 - smoothstep(0.0, 0.8, open)));
	COLOR = vec4(0.006, 0.003, 0.003, dark);
}
