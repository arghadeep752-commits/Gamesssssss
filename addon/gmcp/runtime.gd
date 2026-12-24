extends Node
## Runs inside the game while it is played from the editor, never in an exported game.
## Sends the log to the editor and answers requests for screenshots, input and node values.

const Log := preload("log.gd")
const Values := preload("values.gd")

var _sink: Log
var _touch := 0


func _enter_tree() -> void:
	if not EngineDebugger.is_active():
		queue_free()
		return
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = 1000
	_sink = Log.new()
	_sink.game = true
	OS.add_logger(_sink)
	EngineDebugger.register_message_capture("gmcp", _on_message)


func _exit_tree() -> void:
	if _sink != null:
		_send_log()
		OS.remove_logger(_sink)
		EngineDebugger.unregister_message_capture("gmcp")


func _process(_delta: float) -> void:
	_send_log()


func _send_log() -> void:
	var items := _sink.take()
	if not items.is_empty():
		EngineDebugger.send_message("gmcp:log", [items])


func _on_message(message: String, data: Array) -> bool:
	if message != "request":
		return false
	_answer(data[0], data[1], data[2])
	return true


func _answer(id: int, kind: String, payload: Dictionary) -> void:
	var reply: Variant = null
	match kind:
		"screenshot":
			reply = await _screenshot(payload)
		"input":
			reply = await _input_steps(payload["steps"])
		"inspect":
			reply = _inspect(payload)
	EngineDebugger.send_message("gmcp:reply", [id, reply])


func _screenshot(payload: Dictionary) -> Variant:
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	if image == null or image.is_empty():
		return null
	var full := image.get_size()
	return {"jpg": shrink(image, payload.get("max_size", 960)), "size": full}


static func shrink(image: Image, max_size: int) -> PackedByteArray:
	if image.is_compressed():
		image.decompress()
	image.convert(Image.FORMAT_RGB8)
	var size := image.get_size()
	var longest := maxi(size.x, size.y)
	if longest > max_size:
		image.resize(maxi(1, size.x * max_size / longest), maxi(1, size.y * max_size / longest), Image.INTERPOLATE_BILINEAR)
	return image.save_jpg_to_buffer(0.75)


func _input_steps(steps: Array) -> String:
	var done: PackedStringArray = []
	for step: Dictionary in steps:
		var seconds := clampf(float(step.get("seconds", 0.1)), 0.0, 10.0)
		var title := str(step.get("name", ""))
		match step.get("type"):
			"wait":
				await _pause(seconds)
			"tap", "drag":
				var from := _point(step.get("position", [0.5, 0.5]))
				var to := _point(step["to"]) if step["type"] == "drag" and step.get("to") is Array else from
				_touch = (_touch + 1) % 8
				_press(from, true)
				var start := Time.get_ticks_msec()
				var last := from
				while Time.get_ticks_msec() - start < seconds * 1000.0:
					await get_tree().process_frame
					if from != to:
						var at := from.lerp(to, minf((Time.get_ticks_msec() - start) / maxf(seconds * 1000.0, 1.0), 1.0))
						var drag := InputEventScreenDrag.new()
						drag.index = _touch
						drag.position = at
						drag.relative = at - last
						Input.parse_input_event(drag)
						last = at
				_press(to, false)
			"key":
				var code := OS.find_keycode_from_string(title)
				if code == KEY_NONE:
					done.append("unknown key \"%s\"" % title)
					continue
				for pressed: bool in [true, false]:
					var key := InputEventKey.new()
					key.keycode = code
					key.physical_keycode = code
					key.pressed = pressed
					Input.parse_input_event(key)
					if pressed:
						await _pause(seconds)
			"action":
				if not InputMap.has_action(title):
					done.append("unknown action \"%s\"" % title)
					continue
				for pressed: bool in [true, false]:
					var action := InputEventAction.new()
					action.action = title
					action.pressed = pressed
					Input.parse_input_event(action)
					if pressed:
						await _pause(seconds)
		done.append(str(step.get("type")))
	await get_tree().process_frame
	return ", ".join(done)


func _pause(seconds: float) -> void:
	await get_tree().create_timer(maxf(seconds, 0.02), true, false, true).timeout


func _point(fraction: Array) -> Vector2:
	return Vector2(float(fraction[0]), float(fraction[1])) * Vector2(get_window().size)


func _press(at: Vector2, pressed: bool) -> void:
	var touch := InputEventScreenTouch.new()
	touch.index = _touch
	touch.position = at
	touch.pressed = pressed
	Input.parse_input_event(touch)


func _inspect(payload: Dictionary) -> String:
	var node := get_node_or_null(NodePath(str(payload.get("node", "/root"))))
	if node == null:
		return "There is no node at %s in the running game." % payload.get("node")
	var names: Array = payload.get("names", [])
	if not names.is_empty():
		var out: PackedStringArray = []
		for title in names:
			out.append("%s = %s" % [title, Values.pretty(node.get_indexed(NodePath(str(title))))])
		return "\n".join(out)
	var lines: PackedStringArray = []
	_walk(node, 0, lines)
	return "\n".join(lines)


func _walk(node: Node, depth: int, lines: PackedStringArray) -> void:
	if node == self or lines.size() > 250 or depth > 8:
		return
	var line := "%s%s (%s)" % ["  ".repeat(depth), node.name, node.get_class()]
	if node is Node3D:
		line += " at %s" % node.global_position.snappedf(0.01)
	elif node is Node2D or node is Control:
		line += " at %s" % node.global_position.snappedf(0.1)
	if (node is CanvasItem or node is Node3D) and not node.visible:
		line += " hidden"
	lines.append(line)
	for child in node.get_children():
		_walk(child, depth + 1, lines)
