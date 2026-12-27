shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, blend_add, depth_draw_never;
// The four glowing digits on the code lock, every digit made of seven bars.

// 0 to 9, 10: a bar in the middle, 11: nothing.
uniform ivec4 digits = ivec4(11);
uniform vec3 color = vec3(0.10, 0.85, 0.30);
uniform float strength = 0.0;

float bar(vec2 at, vec2 a, vec2 b) {
	vec2 way = b - a;
	float along = clamp(dot(at - a, way) / dot(way, way), 0.0, 1.0);
	return smoothstep(0.075, 0.045, distance(at, a + way * along));
}

void fragment() {
	float cell = UV.x * 4.0;
	vec2 at = vec2(fract(cell) * 0.95 - 0.12, (1.0 - UV.y) * 1.25 - 0.125);
	at.x -= at.y * 0.10 - 0.05;
	int digit = digits[clamp(int(cell), 0, 3)];
	int bars[12] = int[](63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 64, 0);
	int lit = bars[digit];
	float glow = 0.0;
	vec2 a = vec2(0.10, 0.06);
	vec2 b = vec2(0.58, 0.50);
	vec2 c = vec2(0.58, 0.94);
	if ((lit & 1) != 0) { glow = max(glow, bar(at, vec2(a.x + 0.06, c.y), vec2(b.x - 0.06, c.y))); }
	if ((lit & 2) != 0) { glow = max(glow, bar(at, vec2(b.x, b.y + 0.06), vec2(b.x, c.y - 0.06))); }
	if ((lit & 4) != 0) { glow = max(glow, bar(at, vec2(b.x, a.y + 0.06), vec2(b.x, b.y - 0.06))); }
	if ((lit & 8) != 0) { glow = max(glow, bar(at, vec2(a.x + 0.06, a.y), vec2(b.x - 0.06, a.y))); }
	if ((lit & 16) != 0) { glow = max(glow, bar(at, vec2(a.x, a.y + 0.06), vec2(a.x, b.y - 0.06))); }
	if ((lit & 32) != 0) { glow = max(glow, bar(at, vec2(a.x, b.y + 0.06), vec2(a.x, c.y - 0.06))); }
	if ((lit & 64) != 0) { glow = max(glow, bar(at, vec2(a.x + 0.06, b.y), vec2(b.x - 0.06, b.y))); }
	ALBEDO = color * strength * (glow + 0.02);
}
