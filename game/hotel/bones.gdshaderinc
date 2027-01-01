// A skin that follows its bones. bones.gd gives the first three rows of every bone.

uniform vec4 bones[192];

// a, b, c: the first three rows of what all bones of a point do together.
void bones_at(vec4 custom0, vec4 weight, out vec4 a, out vec4 b, out vec4 c) {
	ivec4 which = ivec4(custom0 * 255.0 + 0.5) * 3;
	a = bones[which.x] * weight.x + bones[which.y] * weight.y + bones[which.z] * weight.z + bones[which.w] * weight.w;
	b = bones[which.x + 1] * weight.x + bones[which.y + 1] * weight.y + bones[which.z + 1] * weight.z + bones[which.w + 1] * weight.w;
	c = bones[which.x + 2] * weight.x + bones[which.y + 2] * weight.y + bones[which.z + 2] * weight.z + bones[which.w + 2] * weight.w;
}

vec3 bent(vec4 at, vec4 a, vec4 b, vec4 c) {
	return vec3(dot(a, at), dot(b, at), dot(c, at));
}
