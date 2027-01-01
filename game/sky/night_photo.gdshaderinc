// The night sky is a photo: "rogland_moonlit_night" from polyhaven.com (CC0).
// It covers everything from straight above down to a little below the horizon.

// Where the moon is in the photo: part of the width, seen from its left edge.
const float NIGHT_MOON_AT = 0.60034;
// Direction of the moon in the game, the same as in the baked light: x and z.
const vec2 NIGHT_MOON_WAY = vec2(-0.26, 0.82);
// Part of a whole round picture that the photo covers from the top.
const float NIGHT_COVERS = 0.59375;

vec2 night_photo_uv(vec3 way) {
	float turn = atan(way.x, way.z) - atan(NIGHT_MOON_WAY.x, NIGHT_MOON_WAY.y);
	float down = acos(clamp(way.y, -1.0, 1.0)) / PI;
	return vec2(fract(NIGHT_MOON_AT - turn / TAU), min(down / NIGHT_COVERS, 0.999));
}

// The photo is much too bright for the night in the game. Only the moon and the
// brightest stars keep their light, sky and clouds stay dark.
mediump vec3 night_photo_light(mediump vec3 seen) {
	mediump float bright = dot(seen, vec3(0.3, 0.5, 0.2));
	mediump vec3 blue = mix(vec3(bright), seen, 0.80) * vec3(0.92, 0.98, 1.06);
	// The hills are only a black shape.
	blue *= smoothstep(0.004, 0.045, bright);
	// The twentieth power.
	mediump float much = bright * bright;
	much *= much;
	mediump float more = much * much;
	return blue * (0.050 + 0.03 * bright + 8.0 * more * more * much);
}
