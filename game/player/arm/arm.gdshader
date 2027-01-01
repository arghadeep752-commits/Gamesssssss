shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
stencil_mode write, 1;
// The arm of the player: skin, or the knitted pullover (photo of a real
// fabric). It is lit by the lamps and the moon like the things that are carried.

uniform sampler2D albedo : source_color, filter_linear_mipmap_anisotropic;
// Red, green: direction of the surface, blue: how much light gets into the folds.
uniform sampler2D bumps : repeat_enable, filter_linear_mipmap;
uniform bool sleeve = false;
uniform vec3 light_from = vec3(0.0, 1.0, 0.0);
uniform vec3 light_color = vec3(0.3);
uniform vec3 light_around = vec3(0.05);
// The left arm is the right one in a mirror.
uniform float mirror = 1.0;

#include "res://sky/night_look.gdshaderinc"
#include "res://hotel/bones.gdshaderinc"

varying vec3 world;
varying float along;
// Directions of the surface, seen from the camera.
varying vec3 surface_up;
varying vec3 surface_side;
varying vec3 surface_across;

void vertex() {
	// Seen from the bones the sleeve ends where it ends on the arm at rest.
	along = VERTEX.z;
	vec4 a;
	vec4 b;
	vec4 c;
	bones_at(CUSTOM0, CUSTOM1, a, b, c);
	VERTEX = bent(vec4(VERTEX, 1.0), a, b, c);
	NORMAL = normalize(bent(vec4(NORMAL, 0.0), a, b, c));
	TANGENT = normalize(bent(vec4(TANGENT, 0.0), a, b, c));
	BINORMAL = normalize(bent(vec4(BINORMAL, 0.0), a, b, c));
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	// The faces of the sleeve look inwards in the model.
	surface_up = MODELVIEW_NORMAL_MATRIX * NORMAL * (sleeve ? -1.0 : 1.0);
	surface_side = MODELVIEW_NORMAL_MATRIX * TANGENT;
	surface_across = MODELVIEW_NORMAL_MATRIX * BINORMAL;
	// Drawn in front of everything, so that it never sticks in a wall.
	vec4 at = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	at.z = mix(at.z, at.w, 0.86);
	POSITION = at;
}

void fragment() {
	vec3 up = normalize(surface_up);
	vec3 side = normalize(surface_side);
	vec3 across = normalize(surface_across) * mirror;
	vec3 view = normalize(CAMERA_POSITION_WORLD - world);
	vec3 result;
	if (sleeve) {
		// One stitch is three millimetres wide.
		vec2 at = vec2(UV.x, UV.y * 2.0) * 0.5;
		vec3 color = texture(albedo, at).rgb * vec3(0.62, 0.70, 0.78);
		vec2 bend = texture(bumps, at).rg * 2.0 - 1.0;
		// The ribs of the cuff.
		float cuff = 1.0 - smoothstep(0.128, 0.150, UV.y);
		float turn = UV.x * TAU * 30.0;
		bend = bend * 0.9 + vec2(-cos(turn) * 0.62 * cuff, 0.0);
		float open = mix(1.0, 0.62 + 0.38 * smoothstep(-0.9, 0.5, sin(turn)), cuff) * smoothstep(-0.03, 0.006, UV.y);
		vec3 normal = normalize(side * bend.x + across * bend.y + up);
		normal = (INV_VIEW_MATRIX * vec4(normal, 0.0)).xyz;
		float turned = dot(normal, light_from);
		vec3 lamp = vec3(0.10 + 0.90 * clamp((turned + 0.25) / 1.25, 0.0, 1.0));
		// Fine hairs of the wool catch the light at the edge.
		float edge = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
		vec3 light = light_color * lamp + light_around * (0.80 + 0.35 * normal.y);
		light /= 1.0 + 0.4 * max(light.r, light.b);
		result = color * light * open * (1.0 + 1.3 * edge);
		// The dark inside of the sleeve.
		result = mix(color * light_around * 0.12, result, smoothstep(-0.25, -0.10, dot(up, VIEW)));
	} else {
		vec4 color = texture(albedo, UV);
		vec3 data = texture(bumps, UV).rgb;
		vec2 bend = data.rg * 2.0 - 1.0;
		vec3 normal = normalize(side * bend.x + across * bend.y + up * sqrt(max(1.0 - dot(bend, bend), 0.02)));
		normal = (INV_VIEW_MATRIX * vec4(normal, 0.0)).xyz;
		float turned = dot(normal, light_from);
		// Light goes a little way through skin: the edge of the shadow is soft and red.
		vec3 soft = vec3(0.42, 0.20, 0.13);
		vec3 lamp = clamp((turned + soft) / (1.0 + soft), 0.0, 1.0);
		lamp *= lamp * (3.0 - 2.0 * lamp) * 0.35 + 0.65;
		// Below the cuff it is dark.
		float open = data.b * mix(1.0, 0.25, smoothstep(0.014, 0.032, along));
		vec3 light = light_color * (0.06 + 0.94 * lamp) * mix(open, 1.0, 0.35) + light_around * (0.80 + 0.35 * normal.y) * open * vec3(1.05, 1.0, 0.97);
		light /= 1.0 + 0.4 * max(light.r, light.b);
		result = color.rgb * light;
		// Skin has a dull and a finer shine, nails are smooth.
		float facing = max(dot(normal, view), 0.0);
		float mirrored = 0.04 + 0.5 * pow(1.0 - facing, 5.0);
		float half_way = max(dot(normal, normalize(light_from + view)), 0.0);
		float shine = mix(pow(half_way, 14.0) * 1.1 + pow(half_way, 48.0) * 1.4, pow(half_way, 130.0) * 9.0, color.a);
		result += light_color * shine * mirrored * open * step(0.0, turned) + light_around * mirrored * 1.6 * open;
	}
	ALBEDO = night_grade(result, SCREEN_UV, OUTPUT_IS_SRGB);
}
