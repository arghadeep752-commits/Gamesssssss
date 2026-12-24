@tool
extends EditorPlugin
var bridge = preload("bridge.gd").new()
var n := 0
var bad := 0
var shots := 0

func _enter_tree() -> void:
	_go.call_deferred()

func ask(tool: String, args := {}, want_ok := true, contains := "") -> String:
	n += 1
	var id := str(n)
	bridge.command.emit(id, tool, JSON.stringify(args))
	while not bridge.results.has(id):
		await get_tree().process_frame
	var r: Dictionary = bridge.results[id]
	var text := ""
	for c in r["content"]:
		if c["type"] == "image":
			shots += 1
			var f := FileAccess.open("user://shot_%d_%s.jpg" % [shots, args.get("target", "")], FileAccess.WRITE)
			f.store_buffer(Marshalls.base64_to_raw(c["data"]))
			text += "[image %d bytes] " % str(c["data"]).length()
		else:
			text += c["text"]
	var good: bool = r["ok"] == want_ok and (contains.is_empty() or text.contains(contains))
	if not good:
		bad += 1
	print("%s %s %s\n    %s" % ["PASS" if good else "FAIL <<<<", tool, JSON.stringify(args).left(110), text.left(900).replace("\n", "\n    ")])
	return text

func _go() -> void:
	var gmcp: EditorPlugin
	for node in get_parent().get_children():
		if node.get_script() != null and node.get_script().resource_path == "res://addons/gmcp/plugin.gd":
			gmcp = node
	gmcp.use_bridge(bridge)
	while bridge.opened == "":
		await get_tree().process_frame
	print("READY ", bridge.opened)
	await ask("get_project_info", {}, true, "Gmcp Test")
	await ask("get_scene_tree", {}, false, "No scene")
	await ask("write_file", {"path": "scripts/player.gd", "content": "extends CharacterBody3D\nclass_name Hero\n\n@export var speed := 4.0\nvar score := 7\nsignal scored\n\nfunc _ready() -> void:\n\tprint(\"hero ready\")\n\nfunc _physics_process(_delta: float) -> void:\n\tvelocity = Vector3(speed if Input.is_action_pressed(\"go\") else 0.0, 0, 0)\n\tmove_and_slide()\n"}, true, "no errors")
	await ask("write_file", {"path": "res://scripts/broken.gd", "content": "extends Node\nfunc _ready() -> void:\n\tvar a: int = \"text\"\n\tfoo()\n"}, true, "broken.gd:")
	await ask("edit_file", {"path": "res://scripts/broken.gd", "old_text": "\tvar a: int = \"text\"\n\tfoo()\n", "new_text": "\tpass\n"}, true, "no errors")
	await ask("edit_file", {"path": "res://scripts/player.gd", "old_text": "speed := 4.0", "new_text": "speed := 5.0"}, true, "no errors")
	await ask("write_file", {"path": "../evil.gd", "content": ""}, false)
	await ask("write_file", {"path": "res://addons/gmcp/plugin.gd", "content": ""}, false, "cannot be changed")
	await ask("new_scene", {"path": "res://main.tscn", "root_type": "Node3D"}, true, "is open")
	await ask("add_input_action", {"name": "go", "keys": ["Right", "D", "Nope"]}, true, "Unknown keys: Nope")
	await ask("build_nodes", {"nodes": [
		{"type": "WorldEnvironment", "name": "Sky", "properties": {"environment": {"_type": "Environment", "background_mode": "Sky", "sky": {"_type": "Sky", "sky_material": {"_type": "ProceduralSkyMaterial"}}, "tonemap_mode": 3}}},
		{"type": "DirectionalLight3D", "name": "Sun", "properties": {"rotation_degrees": [-50, 30, 0], "shadow_enabled": true, "light_color": "#fff2cc"}},
		{"type": "Camera3D", "name": "Camera", "properties": {"transform": {"origin": [0, 3, 8], "rotation_degrees": [-15, 0, 0]}, "fov": 60}},
		{"type": "StaticBody3D", "name": "Floor", "groups": ["ground"], "children": [
			{"type": "MeshInstance3D", "name": "Mesh", "properties": {"mesh": {"_type": "BoxMesh", "size": [20, 1, 20], "material": {"_type": "StandardMaterial3D", "albedo_color": [0.3, 0.6, 0.3]}}, "position": [0, -0.5, 0]}},
			{"type": "CollisionShape3D", "name": "Shape", "properties": {"shape": {"_type": "BoxShape3D", "size": [20, 1, 20]}, "position:y": -0.5}}]},
		{"type": "CharacterBody3D", "name": "Player", "script": "res://scripts/player.gd", "properties": {"position": "Vector3(0, 1, 0)", "speed": 3, "motion_mode": "Floating", "motion_mod": "red"}, "children": [
			{"type": "MeshInstance3D", "name": "Body", "properties": {"mesh": {"_type": "CapsuleMesh"}, "surface_material_override/0": {"_type": "StandardMaterial3D", "albedo_color": "orange"}}},
			{"type": "CollisionShape3D", "name": "Shape", "properties": {"shape": {"_type": "CapsuleShape3D", "radius": 0.5}}}]},
		{"type": "CanvasLayer", "name": "UI", "children": [
			{"type": "Label", "name": "Score", "layout": "top_right", "properties": {"text": "Score: 0", "theme_override_font_sizes/font_size": 40}},
			{"type": "Button", "name": "Jump", "layout": "bottom_right", "properties": {"text": "JUMP", "size": [220, 140], "position": [-30, -30]}}]},
		{"type": "Nodd", "name": "Typo"}
	]}, true, "Similar: ")
	await ask("get_scene_tree", {}, true, "Player")
	await ask("get_properties", {"node": "Player"}, true, "speed = 3.0")
	await ask("get_properties", {"node": "Player", "names": ["motion_mode", "position:y", "sped"]}, true, "motion_mode = 1")
	await ask("set_properties", {"changes": [{"node": "Floor/Mesh", "properties": {"mesh:material:albedo_color": "#884422"}}, {"node": "Nope", "properties": {"x": 1}}, {"node": "Camera", "properties": {"position:z": 9, "current": true}}]}, true, "Changed 3")
	await ask("write_file", {"path": "main.gd", "content": "extends Node3D\nvar taps := 0\nfunc _ready() -> void:\n\tprint(\"main ready\")\n\tpush_warning(\"careful\")\n\nfunc _on_jump() -> void:\n\ttaps += 1\n\t$UI/Score.text = \"Score: %d\" % taps\n\tprint(\"jump \", taps)\n\tif taps == 2:\n\t\tvar n: Node = null\n\t\tn.name = \"x\"\n"}, true, "no errors")
	await ask("set_properties", {"changes": [{"node": ".", "properties": {"script": "main.gd"}}]})
	await ask("connect_signal", {"from": "UI/Jump", "signal": "pressed", "to": ".", "method": "_on_jump"}, true, "Connected")
	await ask("connect_signal", {"from": "UI/Jump", "signal": "presed", "to": ".", "method": "_on_jump"}, false, "no signal")
	await ask("edit_node", {"node": "Floor", "action": "duplicate", "new_name": "Floor2"}, true, "Floor2")
	await ask("edit_node", {"node": "Floor2", "action": "reparent", "new_parent": "Floor"}, true, "Floor/Floor2")
	await ask("edit_node", {"node": "Floor/Floor2", "action": "rename", "new_name": "Extra"}, true, "Extra")
	await ask("edit_node", {"node": "Floor/Extra", "action": "delete"}, true, "Deleted")
	await ask("play_game", {}, false, "no main scene")
	await ask("set_project_settings", {"settings": {"application/run/main_scene": "res://main.tscn", "display/window/size/viewport_width": 1280, "display/window/size/viewport_height": 720, "display/window/stretch/mode": "canvas_items", "display/window/handheld/orientation": "Landscape", "editor_plugins/enabled": []}}, true, "main_scene")
	await ask("save_scene")
	await ask("read_file", {"path": "res://main.tscn"}, true, "_on_jump")
	await ask("play_game", {"wait_seconds": 3}, true, "main ready")
	await ask("take_screenshot", {"target": "game"})
	await ask("send_game_input", {"steps": [{"type": "tap", "position": [0.88, 0.85]}, {"type": "wait", "seconds": 0.3}, {"type": "action", "name": "go", "seconds": 1}]}, true, "tap")
	await ask("inspect_game", {}, true, "Player")
	await ask("inspect_game", {"node": "/root/Main", "names": ["taps"]}, true, "taps = 1")
	await ask("send_game_input", {"steps": [{"type": "tap", "position": [0.88, 0.85]}, {"type": "wait", "seconds": 0.5}]}, true)
	await ask("get_log", {}, true, "main.gd:13")
	await ask("take_screenshot", {"target": "game"})
	await ask("stop_game")
	await get_tree().create_timer(0.5).timeout
	await ask("read_file", {"path": "res://project.godot"}, true, "main_scene")
	if FileAccess.get_file_as_string("res://project.godot").contains("GmcpRuntime"):
		bad += 1
		print("FAIL <<<< runtime left behind")
	await ask("take_screenshot", {"target": "editor_3d"})
	await ask("take_screenshot", {"target": "editor"})
	await ask("write_file", {"path": "res://ui.tscn", "content": "[gd_scene format=3]\n\n[node name=\"Ui\" type=\"Node2D\"]\n"})
	await ask("open_scene", {"path": "ui.tscn"}, true, "is open")
	await ask("build_nodes", {"nodes": [{"scene": "res://main.tscn", "name": "Level"}, {"type": "VirtualJoystick", "name": "Stick"}, {"type": "Polygon2D", "name": "P", "properties": {"polygon": [[0, 0], [50, 0], [50, 50]], "color": "skyblue"}}]}, true, "Added 3")
	await ask("get_scene_tree", {}, true, "instance of res://main.tscn")
	await ask("edit_node", {"node": "Level/Player", "action": "delete"}, false, "instanced scene")
	await ask("take_screenshot", {"target": "editor_2d"})
	await ask("move_file", {"from": "main.gd", "to": "res://scripts/main.gd"}, true, "Updated: res://main.tscn")
	await ask("search_files", {"query": "scripts/main.gd"}, true, "main.tscn")
	await ask("delete_file", {"path": "res://scripts/broken.gd"}, true, "Deleted")
	await ask("list_files", {}, true, "scripts/main.gd")
	await ask("describe_class", {"class_name": "VirtualJoystick"}, true, "Properties")
	await ask("describe_class", {"class_name": "CharacterBody3D", "filter": "slide"}, true, "move_and_slide")
	await ask("describe_class", {"class_name": "CharacterBody"}, false, "CharacterBody3D")
	await ask("set_project_settings", {"settings": {"autoload/Game": "*res://scripts/main.gd"}}, true)
	await ask("download_asset", {"url": "http://example.com/a.png", "path": "res://a.png"}, false, "https")
	await ask("download_asset", {"url": "https://127.0.0.1/a.png", "path": "res://a.png"}, false, "public")
	await ask("play_game", {"scene": "ui.tscn", "wait_seconds": 2}, true, "running")
	await ask("stop_game")
	# Leaving the app: a scene that has no file yet gets one
	while EditorInterface.get_edited_scene_root() != null:
		EditorInterface.close_scene()
		await get_tree().create_timer(0.3).timeout
	var root := Node2D.new()
	root.name = "MyLevel"
	EditorInterface.add_root_node(root)
	await get_tree().create_timer(0.3).timeout
	await ask("save_all", {}, true, "Saved")
	await ask("read_file", {"path": "res://my_level.tscn"}, true, "MyLevel")
	await ask("prepare_close", {}, true, "Saved")
	print("DONE %d calls, %d failed" % [n, bad])
	get_tree().quit(1 if bad > 0 else 0)
