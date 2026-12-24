shader_type spatial;
// Checker floor, so the player's movement is easy to see.

uniform vec3 color_a : source_color = vec3(0.30, 0.52, 0.36);
uniform vec3 color_b : source_color = vec3(0.25, 0.45, 0.31);
uniform float tile_size = 2.0;

varying vec3 world_position;

void vertex() {
	world_position = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 cell = floor(world_position.xz / tile_size);
	float checker = mod(cell.x + cell.y, 2.0);
	ALBEDO = mix(color_a, color_b, checker);
	ROUGHNESS = 0.95;
}
