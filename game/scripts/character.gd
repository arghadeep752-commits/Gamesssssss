class_name RodinActor
extends Node3D
## A Hyper3D Rodin character, rigged and animated by Rodin: loaded, scaled to its height, stood on the floor,
## turned to face -Z, and given the game's moves made from Rodin's clips (trimmed, looped, walked in place so
## the code moves it). A soft contact shadow under the feet keeps it on the ground.

const SHADOW_SHADER := """
shader_type spatial;
render_mode unshaded, blend_mul, depth_draw_never, cull_disabled, shadows_disabled;
uniform float strength = 0.55;
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float a = (1.0 - smoothstep(0.15, 1.0, r)) * strength;
	ALBEDO = vec3(1.0 - a);
}
"""

var anim: AnimationPlayer
var skeleton: Skeleton3D
var model: Node3D
var cur_anim := ""
var native := {}                # move -> metres per second the clip covers at speed 1
var height := 1.6
var shadow: MeshInstance3D


func load_model(path: String, h: float, clips: Dictionary, loops: Array) -> bool:
	height = h
	if not ResourceLoader.exists(path):
		return false
	var ps = load(path)
	if ps == null:
		return false
	model = ps.instantiate()
	var box := _mesh_box(model, model, Transform3D.IDENTITY)
	var s := h / maxf(box.size.y, 0.01)
	model.scale = Vector3.ONE * s
	model.position.y = -box.position.y * s
	model.rotation.y = PI            # Rodin characters face +Z; Godot characters face -Z
	add_child(model)
	anim = _find(model, "AnimationPlayer")
	skeleton = _find(model, "Skeleton3D")
	if anim:
		_make_clips(clips, loops, s)
	shadow = MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(1.0, 1.0)
	shadow.mesh = pm
	var sm := ShaderMaterial.new()
	var sh := Shader.new()
	sh.code = SHADOW_SHADER
	sm.shader = sh
	shadow.material_override = sm
	shadow.position.y = 0.015
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(shadow)
	_tune_materials(model)
	return true


func _tune_materials(n: Node) -> void:
	## a faint rim of light keeps the silhouette readable in the dark
	if n is MeshInstance3D and (n as MeshInstance3D).mesh:
		var mi := n as MeshInstance3D
		for i in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(i)
			if m is BaseMaterial3D:
				var bm: BaseMaterial3D = m.duplicate()
				bm.rim_enabled = true
				bm.rim = 0.25
				bm.rim_tint = 0.6
				mi.set_surface_override_material(i, bm)
	for c in n.get_children():
		_tune_materials(c)


func _mesh_box(n: Node, top: Node, xf: Transform3D) -> AABB:
	## bind-pose bounds of every mesh under `top`, in top's space
	var t := xf if n == top else xf * (n as Node3D).transform if n is Node3D else xf
	var box := AABB()
	var have := false
	if n is MeshInstance3D and (n as MeshInstance3D).mesh:
		box = t * (n as MeshInstance3D).mesh.get_aabb()
		have = true
	for c in n.get_children():
		var b := _mesh_box(c, top, t)
		if b.size != Vector3.ZERO:
			box = b if not have else box.merge(b)
			have = true
	return box


func _find(n: Node, cls: String) -> Node:
	if n.is_class(cls):
		return n
	for c in n.get_children():
		var r := _find(c, cls)
		if r:
			return r
	return null


func _make_clips(clips: Dictionary, loops: Array, s: float) -> void:
	## the moves go in a library of this character's own: the imported one is shared by every copy of the model,
	## and changing it under a copy that is still playing (an old world being freed) crashes the engine
	var lib := AnimationLibrary.new()
	for move in clips:
		var c: Array = clips[move]
		if not anim.has_animation(c[0]):
			continue
		var src: Animation = anim.get_animation(c[0])
		var a: Animation = _subclip(src, c[1], c[2]) if c[2] > c[1] else src.duplicate(true)
		if move in loops:
			var d := _strip_root(a)
			a.loop_mode = Animation.LOOP_LINEAR
			if d > 0.1:
				native[move] = d / a.length * s
		else:
			a.loop_mode = Animation.LOOP_NONE
		lib.add_animation(move, a)
	anim.add_animation_library("g", lib)


func borrow(path: String, clip: String, move: String, loop: bool, other_height: float) -> bool:
	## takes a clip from another Rodin character with the same skeleton (same bone names): bone turns are copied
	## as they are, the hips' travel is scaled to this body's size, and it is kept on this body's own hip height
	if anim == null or skeleton == null or not ResourceLoader.exists(path):
		return false
	var other: Node = (load(path) as PackedScene).instantiate()
	var oap: AnimationPlayer = _find(other, "AnimationPlayer")
	var osk: Skeleton3D = _find(other, "Skeleton3D")
	if oap == null or osk == null or not oap.has_animation(clip):
		other.free()
		return false
	var obox := _mesh_box(other, other, Transform3D.IDENTITY)
	var a: Animation = oap.get_animation(clip).duplicate(true)
	var hips := "Hips"
	var my_rest: Vector3 = skeleton.get_bone_rest(skeleton.find_bone(hips)).origin
	var their_rest: Vector3 = osk.get_bone_rest(osk.find_bone(hips)).origin
	var my_s: float = model.scale.x
	var their_s: float = other_height / maxf(obox.size.y, 0.01)
	var k: float = (their_s / my_s) * (height / other_height)
	other.free()
	for t in a.get_track_count():
		var tp := String(a.track_get_path(t))
		if a.track_get_type(t) == Animation.TYPE_POSITION_3D and tp.ends_with(":" + hips):
			for i in a.track_get_key_count(t):
				var v: Vector3 = a.track_get_key_value(t, i)
				a.track_set_key_value(t, i, my_rest + (v - their_rest) * k)
	if loop:
		var d := _strip_root(a)
		a.loop_mode = Animation.LOOP_LINEAR
		if d > 0.1:
			native[move] = d / a.length * my_s
	else:
		a.loop_mode = Animation.LOOP_NONE
	var lib: AnimationLibrary = anim.get_animation_library("g")
	if lib == null:
		return false
	if lib.has_animation(move):
		lib.remove_animation(move)
	lib.add_animation(move, a)
	return true


func _subclip(src: Animation, t0: float, t1: float) -> Animation:
	var a := Animation.new()
	a.length = t1 - t0
	for t in src.get_track_count():
		var ty := src.track_get_type(t)
		if ty != Animation.TYPE_POSITION_3D and ty != Animation.TYPE_ROTATION_3D and ty != Animation.TYPE_SCALE_3D:
			continue
		var nt := a.add_track(ty)
		a.track_set_path(nt, src.track_get_path(t))
		a.track_set_interpolation_type(nt, src.track_get_interpolation_type(t))
		var times: Array = [t0]
		for k in src.track_get_key_count(t):
			var kt := src.track_get_key_time(t, k)
			if kt > t0 + 0.001 and kt < t1 - 0.001:
				times.append(kt)
		times.append(t1)
		for kt in times:
			match ty:
				Animation.TYPE_POSITION_3D:
					a.position_track_insert_key(nt, kt - t0, src.position_track_interpolate(t, kt))
				Animation.TYPE_ROTATION_3D:
					a.rotation_track_insert_key(nt, kt - t0, src.rotation_track_interpolate(t, kt))
				Animation.TYPE_SCALE_3D:
					a.scale_track_insert_key(nt, kt - t0, src.scale_track_interpolate(t, kt))
	return a


func _strip_root(a: Animation) -> float:
	## removes the forward travel from the hips track; returns how far the clip walked (model units)
	for t in a.get_track_count():
		if a.track_get_type(t) != Animation.TYPE_POSITION_3D:
			continue
		var n := a.track_get_key_count(t)
		if n < 2:
			continue
		var p0: Vector3 = a.track_get_key_value(t, 0)
		var p1: Vector3 = a.track_get_key_value(t, n - 1)
		var d := Vector3(p1.x - p0.x, 0.0, p1.z - p0.z)
		var T := a.track_get_key_time(t, n - 1)
		if d.length() < 0.05 or T <= 0.0:
			return 0.0
		for k in n:
			var v: Vector3 = a.track_get_key_value(t, k)
			a.track_set_key_value(t, k, v - d * (a.track_get_key_time(t, k) / T))
		return d.length()
	return 0.0


func play(a: String, blend := 0.25, speed := 1.0) -> void:
	if anim == null or not anim.has_animation("g/" + a):
		return
	anim.speed_scale = speed
	if cur_anim == a and anim.is_playing():
		return
	cur_anim = a
	anim.play("g/" + a, blend)


func restart(a: String, blend := 0.15, speed := 1.0) -> void:
	cur_anim = ""
	if anim and anim.has_animation("g/" + a):
		anim.stop()
	play(a, blend, speed)


func speed_of(move: String, fallback: float) -> float:
	return float(native.get(move, fallback))


func clip_length(move: String) -> float:
	if anim and anim.has_animation("g/" + move):
		return anim.get_animation("g/" + move).length
	return 1.0


func face_dir() -> Vector3:
	return -global_transform.basis.z


func face_towards(p: Vector3) -> void:
	var to := p - global_position
	rotation.y = atan2(-to.x, -to.z)
