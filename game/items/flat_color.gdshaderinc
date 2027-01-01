// One colour, used for the soft shadow below a thing, for the line around it, and for
// small lamps.
//   0: a line of the same width at every distance
//   1: the thing itself, nothing of it is seen
//   2: a soft dark spot on the floor
//   3: only the colour

uniform int kind = 0;
uniform vec3 color : source_color = vec3(1.0, 0.80, 0.34);
// Share of the height of the picture.
uniform float width = 0.0048;
uniform float strength = 0.95;

varying mediump vec3 line;

void vertex() {
	vec4 at = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	line = color;
	if (kind == 0) {
		vec2 way = (PROJECTION_MATRIX * vec4(mat3(MODELVIEW_MATRIX) * NORMAL, 0.0)).xy * VIEWPORT_SIZE;
		at.xy += way / max(length(way), 0.0001) * width * 2.0 * VIEWPORT_SIZE.y / VIEWPORT_SIZE * at.w;
		line *= 0.88 + 0.12 * sin(TIME * 3.4);
	} else if (kind == 2) {
		// Lies on the floor without flickering.
		at.z += 0.00004 * at.w;
	}
	POSITION = at;
}

void fragment() {
	mediump float seen = strength;
	if (kind == 2) {
		mediump vec2 at = abs(UV * 2.0 - 1.0);
		seen *= (1.0 - smoothstep(0.45, 1.0, at.x)) * (1.0 - smoothstep(0.45, 1.0, at.y));
	}
	ALBEDO = line;
	ALPHA = seen;
}
