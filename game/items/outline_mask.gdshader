shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
stencil_mode write, 2;
// Marks the pixels of the thing itself. Nothing of it is seen.

void fragment() {
	ALBEDO = vec3(0.0);
	ALPHA = 0.0;
}
