extends RefCounted
## Bends the skin of Granny, Grandpa and the arm in their shaders. The engine could
## do this as well, but on some cheap phones that takes longer than everything else
## together. tools/pack.gd prepares the models for it.


## For "bones" in bones.gdshaderinc.
static func rows(skeleton: Skeleton3D, mesh: MeshInstance3D) -> PackedVector4Array:
	var bones: PackedInt32Array = mesh.get_meta("bones")
	var binds: Array = mesh.get_meta("binds")
	var made := PackedVector4Array()
	made.resize(bones.size() * 3)
	for i in bones.size():
		var at := skeleton.get_bone_global_pose(bones[i]) * (binds[i] as Transform3D)
		var x := at.basis.x
		var y := at.basis.y
		var z := at.basis.z
		var o := at.origin
		made[i * 3] = Vector4(x.x, y.x, z.x, o.x)
		made[i * 3 + 1] = Vector4(x.y, y.y, z.y, o.y)
		made[i * 3 + 2] = Vector4(x.z, y.z, z.z, o.z)
	return made
