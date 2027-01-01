shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, depth_test_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
stencil_mode write, 2;
// Marks the pixels of the thing itself.
// shadow.gdshader, outline.gdshader and outline_mask.gdshader share their code. A phone
// has to translate it only once then.

#include "res://items/flat_color.gdshaderinc"
