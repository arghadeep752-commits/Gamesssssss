@tool
extends EditorScenePostImport
## Runs whenever outside.glb is imported. The old gate in its wall could not be
## opened. It is taken out here, mission.gd puts the new one in its place.

const OLD_GATE := AABB(Vector3(-2.515, -0.47, 45.75), Vector3(5.03, 3.45, 0.50))

var _removed := 0


func _post_import(scene: Node) -> Object:
	for node: MeshInstance3D in scene.find_children("Z_out_ws", "MeshInstance3D", true, false):
		var surfaces: Array = node.mesh.get("_surfaces")
		for i in surfaces.size():
			var points: PackedVector3Array = node.mesh.surface_get_arrays(i)[Mesh.ARRAY_VERTEX]
			var inside := PackedByteArray()
			inside.resize(points.size())
			for k in points.size():
				inside[k] = 1 if OLD_GATE.has_point(node.transform * points[k]) else 0
			var surface: Dictionary = surfaces[i]
			var wide: bool = surface["vertex_count"] > 65536
			var bytes := 4 if wide else 2
			var data: PackedByteArray = surface["index_data"]
			var kept := PackedByteArray()
			for at in range(0, data.size(), bytes * 3):
				var all := true
				for k in 3:
					all = all and inside[data.decode_u32(at + k * 4) if wide else data.decode_u16(at + k * 2)] == 1
				if all:
					_removed += 1
				else:
					kept.append_array(data.slice(at, at + bytes * 3))
			surface["index_data"] = kept
			surface["index_count"] = kept.size() / bytes
		surfaces = surfaces.filter(func(surface: Dictionary) -> bool: return surface.get("index_count", 1) > 0)
		node.mesh.set("_surfaces", surfaces)
		node.mesh.shadow_mesh = null
	scene.set_meta("old_gate_removed", _removed)
	return scene
