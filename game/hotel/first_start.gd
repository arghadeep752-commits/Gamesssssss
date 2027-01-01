extends CanvasLayer
## A phone has to translate every shader before it can be used for the first time, and
## cheap phones need more than a second for each of them. This is done here one after
## the other while "Loading" is shown, so that the game never stops later. Afterwards
## the phone remembers them, and this takes only a moment.

const FONT: FontFile = preload("res://ui/game_text.ttf")
const WIDE := 300.0

## For tests: says how long everything takes.
var tell := false
var _share := 0.0
var _picture := Control.new()


func _ready() -> void:
	layer = 20
	get_viewport().disable_3d = DisplayServer.get_name() != "headless"
	_picture.set_anchors_preset(Control.PRESET_FULL_RECT)
	_picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_picture.draw.connect(_draw_picture)
	add_child(_picture)


func _draw_picture() -> void:
	var size := _picture.size
	_picture.draw_rect(Rect2(Vector2.ZERO, size), Color.BLACK)
	var middle := size * 0.5
	_picture.draw_string(FONT, middle + Vector2(-200.0, -14.0), "Loading", HORIZONTAL_ALIGNMENT_CENTER, 400.0, 30, Color(1, 1, 1, 0.75))
	_picture.draw_rect(Rect2(middle + Vector2(-WIDE * 0.5, 14.0), Vector2(WIDE, 3.0)), Color(1, 1, 1, 0.18))
	_picture.draw_rect(Rect2(middle + Vector2(-WIDE * 0.5, 14.0), Vector2(WIDE * _share, 3.0)), Color(1, 1, 1, 0.75))


## Draws everything of the game that has a shader of its own once, very small and
## behind the black picture.
func prepare(game: Node) -> void:
	if DisplayServer.get_name() == "headless":
		# The automatic tests have no screen.
		queue_free()
		return
	var view := SubViewport.new()
	view.size = Vector2i(32, 32)
	view.own_world_3d = true
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(view)
	var camera := Camera3D.new()
	camera.position.z = 2.0
	view.add_child(camera)
	var samples := _samples(game)
	for i in samples.size():
		_share = float(i) / samples.size()
		_picture.queue_redraw()
		# The bar is seen before the phone is busy with the next one.
		await get_tree().process_frame
		var sample: Node = samples[i]
		var start := Time.get_ticks_msec()
		if sample is Control:
			_picture.add_sibling(sample)
			move_child(_picture, -1)
		else:
			view.add_child(sample)
			sample.global_transform = Transform3D.IDENTITY
		await RenderingServer.frame_post_draw
		if tell:
			var material: ShaderMaterial = sample.material if sample is Control else sample.material_override
			print("%5d ms %s" % [Time.get_ticks_msec() - start, material.shader.resource_path])
		sample.queue_free()
	view.queue_free()
	get_viewport().disable_3d = false
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	queue_free()


func _samples(game: Node) -> Array[Node]:
	var all: Array[Node] = []
	var known := {}
	for node in game.find_children("*", "", true, false):
		var materials: Array[Material] = []
		if node is MeshInstance3D and node.mesh != null:
			if node.material_override != null:
				materials.append(node.material_override)
			else:
				for i in node.mesh.get_surface_count():
					materials.append(node.get_active_material(i))
		elif node is CanvasItem and node.material != null:
			materials.append(node.material)
		for material in materials:
			if not material is ShaderMaterial or material.shader == null or known.has(material.shader):
				continue
			known[material.shader] = true
			if node is CanvasItem:
				var screen := ColorRect.new()
				screen.size = Vector2(8, 8)
				screen.material = material
				all.append(screen)
			else:
				var copy := MeshInstance3D.new()
				copy.mesh = node.mesh
				copy.material_override = material
				copy.extra_cull_margin = 1000.0
				copy.scale = Vector3.ONE * 0.01
				all.append(copy)
	return all
