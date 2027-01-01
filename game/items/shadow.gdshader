shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix, shadows_disabled, ambient_light_disabled, fog_disabled;
// Soft dark spot on the floor below a thing, and small lamps.
// shadow.gdshader, outline.gdshader and outline_mask.gdshader share their code. A phone
// has to translate it only once then.

#include "res://items/flat_color.gdshaderinc"
