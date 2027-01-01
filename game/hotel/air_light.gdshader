shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
// Light that hangs in the air. How bright it is at every point stands in the colour
// of the mesh (tools/pack.gd), so nothing has to be calculated for the many pixels
// it covers.
//   0: dull moonlight in the dust behind a window
//   1: the soft halos around the lamps of a room, always turned to the camera
//   2: around a thing to find, also seen through walls. Far away it does not get
//      smaller than a certain size
//   3: around the white eyes of an enemy, only seen from the front
//   4: the four digits on the code lock, every digit made of seven bars

uniform int kind = 0;
uniform vec3 color = vec3(1.0);
uniform float strength = 1.0;
// Metres, and for 2 the smallest share of the height of the picture.
uniform float size = 0.5;
uniform float smallest = 0.062;
// Where the face looks, for 3.
uniform vec3 ahead = vec3(0.0, 0.0, -1.0);
// For 4. 0 to 9, 10: a bar in the middle, 11: nothing.
uniform ivec4 digits = ivec4(11);

varying mediump vec3 light;

float cloud(vec3 at) {
	return 0.5 + 0.25 * sin(at.x * 2.3 + sin(at.y * 1.9 + TIME * 0.11) * 1.4) + 0.25 * sin(at.z * 2.7 - at.y * 1.3 + TIME * 0.07);
}

void vertex() {
	light = color * COLOR.rgb * strength;
	vec3 world = (MODEL_MATRIX * vec4(kind == 2 || kind == 3 ? vec3(0.0) : VERTEX, 1.0)).xyz;
	vec3 to_camera = CAMERA_POSITION_WORLD - world;
	float away = length(to_camera);
	vec4 middle = VIEW_MATRIX * vec4(world, 1.0);
	if (kind == 0) {
		// A sheet that is seen from its edge would be a hard line.
		float facing = smoothstep(0.05, 0.6, abs(dot(NORMAL, to_camera / max(away, 0.001))));
		light *= facing * smoothstep(0.4, 2.2, -middle.z) * mix(0.55, 1.0, cloud(world));
	} else if (kind == 1) {
		// A little towards the camera, so that the lamp itself does not cut it.
		middle.xyz *= max(away - 0.16, 0.05) / max(away, 0.001);
		middle.xy += UV;
		light *= smoothstep(0.35, 1.5, away);
	} else if (kind == 2) {
		// Height of the picture at this distance.
		float high = 2.0 * abs(middle.z) / abs(PROJECTION_MATRIX[1][1]);
		middle.xy += VERTEX.xy * max(size, smallest * high);
		light *= (0.82 + 0.18 * sin(TIME * 3.4)) * mix(0.34, 0.24, smoothstep(5.0, 45.0, away));
	} else if (kind == 3) {
		// In front of the lids, and never smaller than a few pixels far away.
		vec3 way = to_camera / max(away, 0.001);
		middle = VIEW_MATRIX * vec4(world + way * 0.05, 1.0);
		middle.xy += VERTEX.xy * 2.0 * size * (1.0 + 0.055 * away);
		light *= smoothstep(0.05, 0.55, dot(ahead, way));
	}
	POSITION = PROJECTION_MATRIX * middle;
	if (kind == 2) {
		// In front of everything.
		POSITION.z = POSITION.w * 0.999;
	}
}

float bar(vec2 at, vec2 a, vec2 b) {
	vec2 way = b - a;
	float along = clamp(dot(at - a, way) / dot(way, way), 0.0, 1.0);
	return smoothstep(0.075, 0.045, distance(at, a + way * along));
}

float shown(vec2 uv) {
	float cell = uv.x * 4.0;
	vec2 at = vec2(fract(cell) * 0.95 - 0.12, (1.0 - uv.y) * 1.25 - 0.125);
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
	return glow + 0.02;
}

void fragment() {
	ALBEDO = light;
	if (kind == 4) {
		ALBEDO *= shown(UV);
	}
}
