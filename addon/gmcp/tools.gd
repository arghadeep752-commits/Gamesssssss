@tool
extends RefCounted
## The tools Claude can call. Each one is a function named t_<tool>, listed in the relay's tools.ts.

const Values := preload("values.gd")
const Log := preload("log.gd")
const Runtime := preload("runtime.gd")

const TEXT_TYPES := ["gd", "tscn", "tres", "gdshader", "gdshaderinc", "json", "txt", "md", "cfg", "csv", "xml", "svg", "godot", "ini", "yml", "yaml", "import"]
const ASSET_TYPES := ["png", "jpg", "jpeg", "webp", "svg", "bmp", "tga", "hdr", "exr", "ttf", "otf", "woff", "woff2", "wav", "ogg", "mp3", "glb", "json", "txt"]
const PROTECTED := ["res://addons/gmcp", "res://.godot", "res://.gmcp_trash"]
const MAX_DOWNLOAD := 40 * 1024 * 1024

var plugin: EditorPlugin


func run(tool: String, args: Dictionary) -> Dictionary:
	var function := "t_" + tool
	if not has_method(function):
		return fail("This version of the Gmcp app does not know the tool \"%s\". Ask the user to update the app." % tool)
	var before: int = plugin.sink.mark()
	var result: Variant = await call(function, args)
	if result is Dictionary:
		return result
	var log := Log.to_text(plugin.sink.since(before, true))
	return fail("The tool \"%s\" stopped with an error inside Gmcp.\n%s" % [tool, log])


## Used by the app before it opens another project. Not a tool of the relay.
func t_prepare_close(_args: Dictionary) -> Dictionary:
	if EditorInterface.is_playing_scene():
		await t_stop_game({})
	return await t_save_all({})


## Used by the app when it leaves the screen. Not a tool of the relay.
func t_save_all(_args: Dictionary) -> Dictionary:
	plugin.name_new_scene()
	plugin.save_open_scenes()
	EditorInterface.get_script_editor().save_all_scripts()
	await _frames(3)
	return ok("Saved.")


# ------------------------------------------------------------------ answers

func ok(text: String) -> Dictionary:
	return {"ok": true, "content": [{"type": "text", "text": text}]}


func fail(text: String) -> Dictionary:
	return {"ok": false, "content": [{"type": "text", "text": text}]}


func picture(jpg: PackedByteArray, text: String) -> Dictionary:
	return {"ok": true, "content": [
		{"type": "image", "data": Marshalls.raw_to_base64(jpg), "mimeType": "image/jpeg"},
		{"type": "text", "text": text},
	]}


## Adds errors that appeared since the mark, and problems with values.
func _notes(text: String, mark: int, problems: PackedStringArray = []) -> String:
	if not problems.is_empty():
		text += "\nNot applied:\n- " + "\n- ".join(problems)
	var errors: Array[Dictionary] = plugin.sink.since(mark, true)
	if not errors.is_empty():
		text += "\nErrors:\n" + Log.to_text(errors, 4000)
	return text


func _frames(count: int) -> void:
	for i in count:
		await plugin.get_tree().process_frame


# ------------------------------------------------------------------ paths and files

## A clean res:// path, or "" when it leaves the project.
func _path(value: Variant) -> String:
	var path := str(value).strip_edges()
	if path.begins_with("uid://"):
		path = ResourceUID.uid_to_path(path)
	if not path.begins_with("res://"):
		if path.contains("://"):
			return ""
		path = "res://" + path.trim_prefix("./").lstrip("/")
	path = path.simplify_path()
	return "" if path.contains("..") or path.contains("\\") else path


func _may_write(path: String) -> String:
	if path.is_empty() or path == "res://":
		return "That is not a path inside the project."
	for folder: String in PROTECTED:
		if path == folder or path.begins_with(folder + "/"):
			return "%s belongs to Godot or Gmcp and cannot be changed." % folder
	return ""


func _files(folder: String, recursive: bool, out: PackedStringArray, limit := 800) -> void:
	var dir := DirAccess.open(folder)
	if dir == null:
		return
	for name in dir.get_directories():
		var path := folder.path_join(name)
		if name.begins_with(".") or path == "res://addons/gmcp" or out.size() >= limit:
			continue
		if recursive:
			_files(path, true, out, limit)
		else:
			out.append(path + "/")
	for name in dir.get_files():
		if out.size() >= limit:
			return
		if not name.begins_with(".") and name.get_extension() not in ["import", "uid"]:
			out.append(folder.path_join(name))


func _write(path: String, content: String) -> String:
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return "Could not write %s: %s" % [path, error_string(FileAccess.get_open_error())]
	file.store_string(content)
	file.close()
	return ""


## Tells the editor about a changed file and returns what Godot thinks of it.
func _refresh(path: String) -> String:
	var mark: int = plugin.sink.mark()
	var files := EditorInterface.get_resource_filesystem()
	files.update_file(path)
	match path.get_extension():
		"gd":
			var script: GDScript
			if ResourceLoader.has_cached(path):
				script = load(path)
				script.source_code = FileAccess.get_file_as_string(path)
				script.reload(true)
			else:
				script = ResourceLoader.load(path, "GDScript")
			EditorInterface.get_script_editor().reload_open_files()
			var errors: Array[Dictionary] = plugin.sink.since(mark, true)
			if errors.is_empty():
				plugin.sink.forget(path)
				return "The script has no errors."
			errors = errors.filter(func(e: Dictionary) -> bool: return not e["text"].begins_with("Failed to load script"))
			return "The script has errors:\n" + Log.to_text(errors, 5000)
		"gdshader":
			var shader: Shader = load(path)
			if shader != null:
				shader.code = FileAccess.get_file_as_string(path)
				shader.get_shader_uniform_list()
		"tscn":
			if path in EditorInterface.get_open_scenes():
				EditorInterface.reload_scene_from_path(path)
				await _frames(3)
			else:
				ResourceLoader.load(path, "PackedScene", ResourceLoader.CACHE_MODE_REPLACE)
		"tres":
			ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_REPLACE)
		"godot":
			return "Project settings files are only read when the project opens."
	return _notes("", mark).strip_edges()


func t_get_project_info(_args: Dictionary) -> Dictionary:
	var lines: PackedStringArray = []
	lines.append("Project: %s" % ProjectSettings.get_setting("application/config/name", ""))
	lines.append("Godot: %s" % Engine.get_version_info()["string"])
	lines.append("Main scene: %s" % (ResourceUID.ensure_path(str(ProjectSettings.get_setting("application/run/main_scene", ""))) if ProjectSettings.get_setting("application/run/main_scene", "") != "" else "not set"))
	lines.append("Renderer: %s on phones" % ProjectSettings.get_setting("rendering/renderer/rendering_method.mobile", ""))
	lines.append("Window: %d x %d, stretch %s, orientation %s" % [
		ProjectSettings.get_setting("display/window/size/viewport_width"), ProjectSettings.get_setting("display/window/size/viewport_height"),
		ProjectSettings.get_setting("display/window/stretch/mode"), ["landscape", "portrait", "reverse landscape", "reverse portrait", "sensor landscape", "sensor portrait", "sensor"][ProjectSettings.get_setting("display/window/handheld/orientation")]])
	var autoloads: PackedStringArray = []
	var actions: PackedStringArray = []
	for p in ProjectSettings.get_property_list():
		var name: String = p["name"]
		if name.begins_with("autoload/") and name != plugin.RUNTIME:
			autoloads.append("%s=%s" % [name.trim_prefix("autoload/"), ProjectSettings.get_setting(name)])
		elif name.begins_with("input/") and not name.begins_with("input/ui_") and not name.begins_with("input/spatial_editor"):
			actions.append(name.trim_prefix("input/"))
	lines.append("Autoloads: %s" % (", ".join(autoloads) if autoloads.size() > 0 else "none"))
	lines.append("Input actions: %s" % (", ".join(actions) if actions.size() > 0 else "none"))
	var root := EditorInterface.get_edited_scene_root()
	lines.append("Open scenes: %s" % ", ".join(EditorInterface.get_open_scenes()))
	lines.append("Scene being edited: %s" % (root.scene_file_path if root != null else "none"))
	var files: PackedStringArray = []
	_files("res://", true, files, 300)
	lines.append("Files (%d%s):\n%s" % [files.size(), "+" if files.size() >= 300 else "", "\n".join(files)])
	return ok("\n".join(lines))


func t_list_files(args: Dictionary) -> Dictionary:
	var folder := _path(args.get("path", "res://"))
	if folder.is_empty() or not DirAccess.dir_exists_absolute(folder):
		return fail("There is no folder %s." % args.get("path"))
	var files: PackedStringArray = []
	_files(folder, args.get("recursive", true), files)
	return ok("\n".join(files) if files.size() > 0 else "The folder is empty.")


func t_read_file(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	if path.is_empty() or not FileAccess.file_exists(path):
		return fail("There is no file %s." % args.get("path"))
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() > 3_000_000 or bytes.slice(0, 4000).has(0):
		return ok("%s is not a text file (%d bytes)." % [path, bytes.size()])
	var lines := bytes.get_string_from_utf8().split("\n")
	var first := maxi(int(args.get("start_line", 1)), 1)
	var last := mini(first - 1 + int(args.get("line_count", 400)), lines.size())
	var out: PackedStringArray = []
	for i in range(first - 1, last):
		out.append("%d\t%s" % [i + 1, lines[i].left(2000)])
	return ok("%s, lines %d to %d of %d\n%s" % [path, first, last, lines.size(), "\n".join(out)])


func t_write_file(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	var problem := _may_write(path)
	if problem.is_empty() and path.get_extension().to_lower() not in TEXT_TYPES:
		problem = "write_file only writes text files. Use download_asset for images, sounds and models."
	if problem.is_empty() and path == "res://project.godot":
		problem = "Use set_project_settings instead of writing project.godot."
	if not problem.is_empty():
		return fail(problem)
	var existed := FileAccess.file_exists(path)
	if path.get_extension() == "tscn" and path in EditorInterface.get_open_scenes():
		plugin.save_open_scenes()
	problem = _write(path, str(args.get("content", "")))
	if not problem.is_empty():
		return fail(problem)
	var note: String = await _refresh(path)
	return ok(("%s %s. %s" % ["Replaced" if existed else "Created", path, note]).strip_edges())


func t_edit_file(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	var problem := _may_write(path)
	if problem.is_empty() and not FileAccess.file_exists(path):
		problem = "There is no file %s." % path
	if problem.is_empty() and path == "res://project.godot":
		problem = "Use set_project_settings instead of editing project.godot."
	if not problem.is_empty():
		return fail(problem)
	if path.get_extension() == "tscn" and path in EditorInterface.get_open_scenes():
		plugin.save_open_scenes()
	var text := FileAccess.get_file_as_string(path)
	var old := str(args.get("old_text", ""))
	var count := text.count(old) if not old.is_empty() else 0
	if count == 0:
		return fail("old_text was not found in %s. Read the file and copy the text exactly." % path)
	if count > 1 and not args.get("replace_all", false):
		return fail("old_text occurs %d times in %s. Add more lines around it, or set replace_all." % [count, path])
	problem = _write(path, text.replace(old, str(args.get("new_text", ""))))
	if not problem.is_empty():
		return fail(problem)
	var note: String = await _refresh(path)
	return ok(("Changed %s. %s" % [path, note]).strip_edges())


func t_search_files(args: Dictionary) -> Dictionary:
	var query := str(args.get("query", "")).to_lower()
	if query.is_empty():
		return fail("query is empty.")
	var files: PackedStringArray = []
	_files("res://", true, files, 3000)
	var out: PackedStringArray = []
	for path in files:
		if path.get_extension() not in TEXT_TYPES or out.size() >= 150:
			continue
		var number := 0
		for line in FileAccess.get_file_as_string(path).split("\n"):
			number += 1
			if line.to_lower().contains(query):
				out.append("%s:%d: %s" % [path, number, line.strip_edges().left(200)])
	return ok("\n".join(out) if out.size() > 0 else "Nothing found.")


func t_move_file(args: Dictionary) -> Dictionary:
	var from := _path(args.get("from", ""))
	var to := _path(args.get("to", ""))
	for path: String in [from, to]:
		var problem := _may_write(path)
		if not problem.is_empty():
			return fail(problem)
	if not FileAccess.file_exists(from) or from == "res://project.godot":
		return fail("There is no file %s that can be moved." % from)
	if FileAccess.file_exists(to):
		return fail("%s already exists." % to)
	plugin.save_open_scenes()
	DirAccess.make_dir_recursive_absolute(to.get_base_dir())
	var error := DirAccess.rename_absolute(from, to)
	if error != OK:
		return fail("Could not move the file: %s" % error_string(error))
	for side: String in [".import", ".uid"]:
		if FileAccess.file_exists(from + side):
			DirAccess.rename_absolute(from + side, to + side)
	if ResourceLoader.has_cached(from):
		load(from).take_over_path(to)
	var changed: PackedStringArray = []
	var files: PackedStringArray = []
	_files("res://", true, files, 3000)
	for path in files:
		if path.get_extension() in ["tscn", "tres", "gd", "gdshader", "json"]:
			var text := FileAccess.get_file_as_string(path)
			if text.contains("\"" + from + "\""):
				_write(path, text.replace("\"" + from + "\"", "\"" + to + "\""))
				changed.append(path)
	for p in ProjectSettings.get_property_list():
		var value: Variant = ProjectSettings.get_setting(p["name"]) if str(p["name"]).contains("/") else null
		if value is String and value.trim_prefix("*") == from:
			ProjectSettings.set_setting(p["name"], value.replace(from, to))
	ProjectSettings.save()
	await _scan()
	for path in changed:
		await _refresh(path)
	return ok("Moved %s to %s.%s" % [from, to, " Updated: " + ", ".join(changed) if changed.size() > 0 else ""])


func t_delete_file(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	var problem := _may_write(path)
	if problem.is_empty() and (path == "res://project.godot" or not FileAccess.file_exists(path)):
		problem = "There is no file %s that can be deleted." % path
	if not problem.is_empty():
		return fail(problem)
	if path in EditorInterface.get_open_scenes():
		EditorInterface.open_scene_from_path(path)
		await _frames(2)
		EditorInterface.close_scene()
	DirAccess.make_dir_recursive_absolute("res://.gmcp_trash")
	_write("res://.gmcp_trash/.gdignore", "")
	var kept := "res://.gmcp_trash/%d_%s" % [Time.get_unix_time_from_system(), path.get_file()]
	var error := DirAccess.rename_absolute(path, kept)
	if error != OK:
		return fail("Could not delete the file: %s" % error_string(error))
	for side: String in [".import", ".uid"]:
		if FileAccess.file_exists(path + side):
			DirAccess.remove_absolute(path + side)
	await _scan()
	return ok("Deleted %s. A copy is in %s." % [path, kept])


func _scan(seconds := 60.0) -> void:
	var files := EditorInterface.get_resource_filesystem()
	var until := Time.get_ticks_msec() + int(seconds * 1000)
	while files.is_scanning() and Time.get_ticks_msec() < until:
		await _frames(1)
	files.scan()
	await _frames(2)
	while (files.is_scanning() or files.is_importing()) and Time.get_ticks_msec() < until:
		await _frames(1)
	await _frames(2)


func t_download_asset(args: Dictionary) -> Dictionary:
	var url := str(args.get("url", "")).strip_edges()
	var path := _path(args.get("path", ""))
	var problem := _may_write(path)
	var host := url.trim_prefix("https://").get_slice("/", 0).get_slice(":", 0).to_lower()
	if problem.is_empty() and not url.begins_with("https://"):
		problem = "Only https links work."
	if problem.is_empty() and (host.contains("@") or host == "localhost" or host.ends_with(".local") or host.begins_with("[") or host.is_valid_ip_address() or not host.contains(".")):
		problem = "That address is not a public website."
	if problem.is_empty() and path.get_extension().to_lower() not in ASSET_TYPES:
		problem = "The path must end in one of: %s." % ", ".join(ASSET_TYPES)
	if not problem.is_empty():
		return fail(problem)

	var http := HTTPRequest.new()
	http.body_size_limit = MAX_DOWNLOAD
	http.timeout = 45.0
	http.use_threads = true
	plugin.add_child(http)
	var error := http.request(url, ["User-Agent: Gmcp/1.0 (Godot)"])
	if error != OK:
		http.queue_free()
		return fail("The download could not start: %s" % error_string(error))
	var answer: Array = await http.request_completed
	http.queue_free()
	var body: PackedByteArray = answer[3]
	if answer[0] == HTTPRequest.RESULT_BODY_SIZE_LIMIT_EXCEEDED:
		return fail("The file is larger than 40 MB.")
	if answer[0] != HTTPRequest.RESULT_SUCCESS or answer[1] != 200:
		return fail("The download failed (result %d, HTTP %d)." % [answer[0], answer[1]])
	var start := body.slice(0, 200).get_string_from_ascii().strip_edges().to_lower()
	if path.get_extension().to_lower() not in ["svg", "json", "txt"] and (start.begins_with("<!doctype") or start.begins_with("<html")):
		return fail("The link leads to a web page, not to a file. Find the direct link.")
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return fail("Could not write %s." % path)
	file.store_buffer(body)
	file.close()
	var mark: int = plugin.sink.mark()
	await _scan(50.0)
	var note := "Saved %s (%d KB)." % [path, body.size() / 1024]
	if path.get_extension().to_lower() not in ["json", "txt"]:
		note += " Godot imported it as %s." % EditorInterface.get_resource_filesystem().get_file_type(path) if ResourceLoader.exists(path) else " Godot could not import it."
	return ok(_notes(note, mark))


# ------------------------------------------------------------------ scenes

func _root() -> Node:
	return EditorInterface.get_edited_scene_root()


const NO_SCENE := "No scene is open. Use new_scene or open_scene first."


func _node(path: Variant) -> Node:
	var root := _root()
	var text := str(path).strip_edges()
	if text in ["", ".", "/", root.name, "/root/" + root.name]:
		return root
	var found := root.get_node_or_null(NodePath(text))
	if found == null and text.begins_with(root.name + "/"):
		found = root.get_node_or_null(NodePath(text.trim_prefix(root.name + "/")))
	return found if found == root or (found != null and root.is_ancestor_of(found)) else null


func _where(node: Node) -> String:
	return "." if node == _root() else str(_root().get_path_to(node))


func _no_node(path: Variant) -> Dictionary:
	return fail("There is no node \"%s\" in the open scene. Call get_scene_tree to see the paths." % path)


func t_new_scene(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	var problem := _may_write(path)
	var type := str(args.get("root_type", ""))
	if problem.is_empty() and path.get_extension() != "tscn":
		problem = "The path must end in .tscn."
	if problem.is_empty() and FileAccess.file_exists(path):
		problem = "%s already exists. Use open_scene." % path
	if problem.is_empty() and (not ClassDB.class_exists(type) or not ClassDB.is_parent_class(type, "Node") or not ClassDB.can_instantiate(type)):
		problem = "\"%s\" is not a node class." % type
	if not problem.is_empty():
		return fail(problem)
	var node: Node = ClassDB.instantiate(type)
	node.name = str(args.get("root_name", path.get_file().get_basename().to_pascal_case())).validate_node_name()
	if node is Control:
		node.set_anchors_preset(Control.PRESET_FULL_RECT)
	var scene := PackedScene.new()
	scene.pack(node)
	node.free()
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var error := ResourceSaver.save(scene, path)
	if error != OK:
		return fail("Could not save the scene: %s" % error_string(error))
	EditorInterface.get_resource_filesystem().update_file(path)
	return await t_open_scene({"path": path})


func t_open_scene(args: Dictionary) -> Dictionary:
	var path := _path(args.get("path", ""))
	if path.is_empty() or not ResourceLoader.exists(path, "PackedScene"):
		return fail("There is no scene %s." % args.get("path"))
	var mark: int = plugin.sink.mark()
	EditorInterface.open_scene_from_path(path)
	for i in 120:
		await _frames(1)
		if _root() != null and _root().scene_file_path == path:
			EditorInterface.set_main_screen_editor("3D" if _root() is Node3D else "2D")
			return ok(_notes("%s is open. Root: %s (%s)." % [path, _root().name, _root().get_class()], mark))
	return fail(_notes("%s did not open." % path, mark))


func t_save_scene(_args: Dictionary) -> Dictionary:
	plugin.save_open_scenes()
	return ok("Saved.")


func t_get_scene_tree(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var node := _node(args.get("node", "."))
	if node == null:
		return _no_node(args.get("node"))
	var lines: PackedStringArray = [_root().scene_file_path]
	_tree(node, 0, lines)
	if lines.size() > 400:
		lines.append("... (more nodes, ask for one branch)")
	return ok("\n".join(lines))


func _tree(node: Node, depth: int, lines: PackedStringArray) -> void:
	if lines.size() > 400:
		return
	var line := "%s%s (%s)" % ["  ".repeat(depth), node.name, node.get_class()]
	var script: Script = node.get_script()
	if script != null:
		line += " script=%s" % script.resource_path
	if node is Node3D:
		line += " pos=%s" % node.position.snappedf(0.01)
	elif node is Node2D or node is Control:
		line += " pos=%s" % node.position.snappedf(0.1)
	if node is Control:
		line += " size=%s" % node.size.snappedf(0.1)
	if (node is CanvasItem or node is Node3D) and not node.visible:
		line += " hidden"
	var groups := node.get_groups().filter(func(g: StringName) -> bool: return not str(g).begins_with("_"))
	if groups.size() > 0:
		line += " groups=%s" % ",".join(groups)
	var instance := node != _root() and not node.scene_file_path.is_empty()
	if instance:
		line += " instance of %s" % node.scene_file_path
	lines.append(line)
	for child in node.get_children():
		if child.owner == _root() or (not instance and child.owner != null):
			_tree(child, depth + 1, lines)


func t_build_nodes(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var parent := _node(args.get("parent", "."))
	if parent == null:
		return _no_node(args.get("parent"))
	var mark: int = plugin.sink.mark()
	var values := Values.new()
	var created: Array[Node] = []
	var layouts: Array[Array] = []
	var tops: Array[Node] = []
	for spec: Variant in args.get("nodes", []):
		var node := _make(spec, values, created, layouts) if spec is Dictionary else null
		if node != null:
			tops.append(node)
	if tops.is_empty():
		return fail(_notes("No node was added.", mark, values.problems))

	var undo := EditorInterface.get_editor_undo_redo()
	undo.create_action("Claude: add %d nodes" % created.size(), UndoRedo.MERGE_DISABLE, _root())
	for node in tops:
		undo.add_do_method(parent, "add_child", node, true)
		undo.add_do_reference(node)
		undo.add_undo_method(parent, "remove_child", node)
	undo.add_do_method(self, "_own", created, _root())
	undo.commit_action()
	for layout in layouts:
		_apply_layout(layout[0], layout[1], layout[2])
	plugin.save_soon()
	var names: PackedStringArray = []
	for node in tops:
		names.append(_where(node))
	return ok(_notes("Added %d nodes to %s: %s" % [created.size(), _root().scene_file_path, ", ".join(names)], mark, values.problems))


func _own(nodes: Array[Node], root: Node) -> void:
	for node in nodes:
		if is_instance_valid(node) and node.is_inside_tree():
			node.owner = root


func _make(spec: Dictionary, values: Values, created: Array[Node], layouts: Array[Array]) -> Node:
	var name := str(spec.get("name", spec.get("type", "Node")))
	var node: Node
	if spec.has("scene"):
		var path := _path(spec["scene"])
		var scene: PackedScene = load(path) if ResourceLoader.exists(path, "PackedScene") else null
		if scene == null or path == _root().scene_file_path:
			values.problems.append("%s: cannot instance %s." % [name, spec["scene"]])
			return null
		node = scene.instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
	else:
		var type := str(spec.get("type", ""))
		if not ClassDB.class_exists(type) or not ClassDB.is_parent_class(type, "Node") or not ClassDB.can_instantiate(type):
			values.problems.append("%s: \"%s\" is not a node class." % [name, type])
			return null
		node = ClassDB.instantiate(type)
	node.name = name.validate_node_name()
	created.append(node)
	if spec.has("script"):
		var path := _path(spec["script"])
		var script: Variant = load(path) if ResourceLoader.exists(path) else null
		if script is Script:
			node.set_script(script)
		else:
			values.problems.append("%s: %s is not a script." % [name, spec["script"]])
	for group: Variant in spec.get("groups", []):
		node.add_to_group(str(group), true)
	var properties: Dictionary = spec.get("properties", {})
	_set_all(node, properties, values)
	if spec.has("layout"):
		if node is Control and _layout_id(str(spec["layout"])) >= 0:
			layouts.append([node, str(spec["layout"]), properties])
		else:
			values.problems.append("%s: layout \"%s\" does not work here." % [name, spec["layout"]])
	for child_spec: Variant in spec.get("children", []):
		var child := _make(child_spec, values, created, layouts) if child_spec is Dictionary else null
		if child != null:
			node.add_child(child, true)
	return node


func _set_all(target: Object, properties: Dictionary, values: Values) -> void:
	for key: String in properties:
		var before := values.problems.size()
		var value: Variant = values.prepare(target, key, properties[key])
		if values.problems.size() == before:
			if key.contains(":"):
				target.set_indexed(NodePath(key), value)
			else:
				target.set(key, value)


func _layout_id(name: String) -> int:
	return ["top_left", "top_right", "bottom_left", "bottom_right", "center_left", "center_top", "center_right", "center_bottom",
		"center", "left_wide", "top_wide", "right_wide", "bottom_wide", "vcenter_wide", "hcenter_wide", "full_rect"].find(name.to_lower())


func _apply_layout(control: Control, layout: String, properties: Dictionary) -> void:
	var size := control.size
	control.set_anchors_and_offsets_preset(_layout_id(layout) as Control.LayoutPreset, Control.PRESET_MODE_KEEP_SIZE if properties.has("size") else Control.PRESET_MODE_MINSIZE)
	# Explicit numbers win over the preset. "position" is then a shift from the preset place.
	if properties.has("size") and _layout_id(layout) < 9:
		control.size = size
	if properties.has("position"):
		var values := Values.new()
		var shift: Variant = values.prepare(control, "position", properties["position"])
		if shift is Vector2 and _layout_id(layout) < 9:
			control.position += shift
	_set_all(control, _only_offsets(properties), Values.new())


func _only_offsets(properties: Dictionary) -> Dictionary:
	var out := {}
	for key: String in properties:
		if key.begins_with("offset_") or key.begins_with("anchor_"):
			out[key] = properties[key]
	return out


func t_set_properties(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var mark: int = plugin.sink.mark()
	var values := Values.new()
	var undo := EditorInterface.get_editor_undo_redo()
	var count := 0
	undo.create_action("Claude: change properties", UndoRedo.MERGE_DISABLE, _root())
	for change: Dictionary in args.get("changes", []):
		var node := _node(change.get("node", "."))
		if node == null:
			values.problems.append("There is no node \"%s\"." % change.get("node"))
			continue
		var properties: Dictionary = change.get("properties", {})
		for key: String in properties:
			if key == "name":
				values.problems.append("Use edit_node to rename %s." % _where(node))
				continue
			var before := values.problems.size()
			var value: Variant = _script(properties[key], values) if key == "script" else values.prepare(node, key, properties[key])
			if values.problems.size() > before:
				continue
			undo.add_do_method(node, "set_indexed", NodePath(key), value)
			undo.add_undo_method(node, "set_indexed", NodePath(key), node.get_indexed(NodePath(key)))
			count += 1
	undo.commit_action()
	plugin.save_soon()
	if count == 0:
		return fail(_notes("Nothing was changed.", mark, values.problems))
	return ok(_notes("Changed %d properties." % count, mark, values.problems))


func _script(json: Variant, values: Values) -> Variant:
	if json == null or str(json).is_empty():
		return null
	var path := _path(json)
	var script: Variant = load(path) if ResourceLoader.exists(path) else null
	if script is not Script:
		values.problems.append("%s is not a script." % json)
	return script


func t_get_properties(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var node := _node(args.get("node", "."))
	if node == null:
		return _no_node(args.get("node"))
	var lines: PackedStringArray = ["%s (%s)" % [_where(node), node.get_class()]]
	var names: Array = args.get("names", [])
	var values := Values.new()
	if not names.is_empty():
		for name: Variant in names:
			if values.find_property(node, str(name)).is_empty():
				lines.append(values._unknown(node, str(name)))
			else:
				lines.append("%s = %s" % [name, Values.pretty(node.get_indexed(NodePath(str(name))))])
		return ok("\n".join(lines))
	for p in node.get_property_list():
		var usage: int = p["usage"]
		if not (usage & PROPERTY_USAGE_STORAGE) or not (usage & (PROPERTY_USAGE_EDITOR | PROPERTY_USAGE_SCRIPT_VARIABLE)):
			continue
		var value: Variant = node.get(p["name"])
		if usage & PROPERTY_USAGE_SCRIPT_VARIABLE or value != ClassDB.class_get_property_default_value(node.get_class(), p["name"]):
			lines.append("%s = %s" % [p["name"], Values.pretty(value)])
	return ok("\n".join(lines))


func t_edit_node(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var node := _node(args.get("node", ""))
	if node == null:
		return _no_node(args.get("node"))
	var action := str(args.get("action", ""))
	var old := _where(node)
	if node != _root() and node.owner != _root():
		return fail("%s belongs to an instanced scene. Open that scene to change it." % old)
	if node == _root() and action != "rename":
		return fail("The root node can only be renamed.")
	var undo := EditorInterface.get_editor_undo_redo()
	var parent := node.get_parent()
	var text := ""
	match action:
		"rename":
			var name := str(args.get("new_name", "")).validate_node_name()
			if name.is_empty():
				return fail("new_name is missing.")
			undo.create_action("Claude: rename %s" % old, UndoRedo.MERGE_DISABLE, _root())
			undo.add_do_property(node, "name", name)
			undo.add_undo_property(node, "name", node.name)
			undo.commit_action()
			text = "Renamed %s to %s. Scripts that use the old path need the new one." % [old, node.name]
		"reparent":
			var target := _node(args.get("new_parent", "."))
			if target == null:
				return _no_node(args.get("new_parent"))
			if target == node or node.is_ancestor_of(target):
				return fail("A node cannot move into itself.")
			var owned := _owned(node)
			undo.create_action("Claude: move %s" % old, UndoRedo.MERGE_DISABLE, _root())
			undo.add_do_method(node, "reparent", target, true)
			undo.add_do_method(self, "_own", owned, _root())
			if args.has("index"):
				undo.add_do_method(target, "move_child", node, int(args["index"]))
			undo.add_undo_method(node, "reparent", parent, true)
			undo.add_undo_method(self, "_own", owned, _root())
			undo.add_undo_method(parent, "move_child", node, node.get_index())
			undo.commit_action()
			text = "Moved %s to %s." % [old, _where(node)]
		"duplicate":
			var copy := node.duplicate()
			copy.name = str(args.get("new_name", node.name)).validate_node_name()
			var copies: Array[Node] = [copy]
			for original in _owned(node):
				if original != node:
					copies.append(copy.get_node(node.get_path_to(original)))
			undo.create_action("Claude: duplicate %s" % old, UndoRedo.MERGE_DISABLE, _root())
			undo.add_do_method(parent, "add_child", copy, true)
			undo.add_do_method(self, "_own", copies, _root())
			undo.add_do_reference(copy)
			undo.add_undo_method(parent, "remove_child", copy)
			undo.commit_action()
			text = "Made %s." % _where(copy)
		"delete":
			var owned := _owned(node)
			EditorInterface.get_selection().clear()
			undo.create_action("Claude: delete %s" % old, UndoRedo.MERGE_DISABLE, _root())
			undo.add_do_method(parent, "remove_child", node)
			undo.add_undo_method(parent, "add_child", node, true)
			undo.add_undo_method(parent, "move_child", node, node.get_index())
			undo.add_undo_method(self, "_own", owned, _root())
			undo.add_undo_reference(node)
			undo.commit_action()
			text = "Deleted %s." % old
		_:
			return fail("Unknown action \"%s\"." % action)
	plugin.save_soon()
	return ok(text)


func _owned(node: Node) -> Array[Node]:
	var out: Array[Node] = [node]
	for child in node.find_children("*", "", true, false):
		if child.owner == _root():
			out.append(child)
	return out


func t_connect_signal(args: Dictionary) -> Dictionary:
	if _root() == null:
		return fail(NO_SCENE)
	var from := _node(args.get("from", "."))
	var to := _node(args.get("to", "."))
	if from == null or to == null:
		return _no_node(args.get("from") if from == null else args.get("to"))
	var signal_name := str(args.get("signal", ""))
	var method := str(args.get("method", ""))
	var known := from.get_signal_list().map(func(s: Dictionary) -> String: return s["name"])
	if signal_name not in known:
		return fail("%s has no signal \"%s\". It has: %s" % [from.get_class(), signal_name, ", ".join(known)])
	var target := Callable(to, method)
	var linked := from.is_connected(signal_name, target)
	if args.get("disconnect", false):
		if linked:
			from.disconnect(signal_name, target)
	elif not linked:
		from.connect(signal_name, target, CONNECT_PERSIST)
	EditorInterface.mark_scene_as_unsaved()
	plugin.save_soon()
	var text := "%s %s.%s to %s.%s()." % ["Disconnected" if args.get("disconnect", false) else "Connected", _where(from), signal_name, _where(to), method]
	var script: Script = to.get_script()
	var methods := script.get_script_method_list().map(func(m: Dictionary) -> String: return m["name"]) if script != null else []
	if not args.get("disconnect", false) and method not in methods and not ClassDB.class_has_method(to.get_class(), method):
		text += " %s has no method %s yet, so add it to its script." % [_where(to), method]
	return ok(text)


# ------------------------------------------------------------------ project

func t_set_project_settings(args: Dictionary) -> Dictionary:
	var values := Values.new()
	var done: PackedStringArray = []
	var restart := false
	var settings: Dictionary = args.get("settings", {})
	for key: String in settings:
		var value: Variant = settings[key]
		if key.begins_with("input/"):
			values.problems.append("%s: use add_input_action." % key)
			continue
		if key.begins_with("editor_plugins/") or key == plugin.RUNTIME or not key.contains("/"):
			values.problems.append("%s cannot be changed here." % key)
			continue
		if key.begins_with("autoload/"):
			var name := key.trim_prefix("autoload/")
			var path := "" if value == null else str(value).trim_prefix("*")
			if value == null:
				plugin.remove_autoload_singleton(name)
			elif not name.is_valid_ascii_identifier() or not ResourceLoader.exists(path):
				values.problems.append("%s: needs a valid name and a script or scene that exists." % key)
				continue
			else:
				plugin.add_autoload_singleton(name, path)
			done.append(key)
			continue
		if value != null and ProjectSettings.has_setting(key):
			var info := {"type": typeof(ProjectSettings.get_setting(key))}
			for p in ProjectSettings.get_property_list():
				if p["name"] == key:
					info = p
			var before := values.problems.size()
			value = values.convert_value(value, info, key)
			if values.problems.size() > before:
				continue
		if key == "application/run/main_scene" and value != null and not ResourceLoader.exists(str(value), "PackedScene"):
			values.problems.append("%s: there is no scene %s." % [key, value])
			continue
		ProjectSettings.set_setting(key, value)
		restart = restart or key.begins_with("rendering/renderer/")
		done.append(key)
	var error := ProjectSettings.save()
	if error != OK:
		return fail("Could not save the project settings: %s" % error_string(error))
	var text := "Saved: %s." % ", ".join(done) if done.size() > 0 else "Nothing was changed."
	if restart:
		text += " The editor shows the new renderer after the project is opened again. The game uses it right away."
	return {"ok": done.size() > 0, "content": ok(_notes(text, plugin.sink.mark(), values.problems))["content"]}


func t_add_input_action(args: Dictionary) -> Dictionary:
	var name := str(args.get("name", "")).strip_edges()
	if name.is_empty() or name.contains("/"):
		return fail("The action needs a name without slashes.")
	var events := []
	var unknown: PackedStringArray = []
	for key: Variant in args.get("keys", []):
		var code := OS.find_keycode_from_string(str(key))
		if code == KEY_NONE:
			unknown.append(str(key))
			continue
		var event := InputEventKey.new()
		event.physical_keycode = code
		events.append(event)
	for button: Variant in args.get("mouse_buttons", []):
		var event := InputEventMouseButton.new()
		event.button_index = int(button) as MouseButton
		events.append(event)
	ProjectSettings.set_setting("input/" + name, {"deadzone": 0.2, "events": events})
	ProjectSettings.save()
	var text := "Saved the action \"%s\" with %d keys or buttons." % [name, events.size()]
	return ok(text + (" Unknown keys: %s." % ", ".join(unknown) if unknown.size() > 0 else ""))


func t_describe_class(args: Dictionary) -> Dictionary:
	var name := str(args.get("class_name", ""))
	var filter := str(args.get("filter", "")).to_lower()
	if not ClassDB.class_exists(name):
		for entry in ProjectSettings.get_global_class_list():
			if entry["class"] == name:
				return ok("%s is a script of this project: %s" % [name, entry["path"]])
		var close: PackedStringArray = []
		for other in ClassDB.get_class_list():
			if name.to_lower().similarity(other.to_lower()) > 0.55:
				close.append(other)
		return fail("There is no class \"%s\".%s" % [name, " Similar: %s." % ", ".join(close.slice(0, 8)) if close.size() > 0 else ""])
	var out: PackedStringArray = []
	var current := name
	while not current.is_empty() and out.size() < 260:
		var properties: PackedStringArray = []
		for p in ClassDB.class_get_property_list(current, true):
			if p["usage"] & (PROPERTY_USAGE_EDITOR | PROPERTY_USAGE_STORAGE) and _matches(p["name"], filter):
				var kind := str(p["class_name"]) if str(p["class_name"]) != "" else str(p["hint_string"]) if p["type"] == TYPE_OBJECT else type_string(p["type"])
				var options := " {%s}" % str(p["hint_string"]).left(160) if p["hint"] == PROPERTY_HINT_ENUM else ""
				properties.append("  %s: %s%s" % [p["name"], kind, options])
		var methods: PackedStringArray = []
		for m in ClassDB.class_get_method_list(current, true):
			if not str(m["name"]).begins_with("set_") and not str(m["name"]).begins_with("get_") and not str(m["name"]).begins_with("is_") or not filter.is_empty():
				if _matches(m["name"], filter):
					methods.append("  " + _signature(m))
		var signals: PackedStringArray = []
		for s in ClassDB.class_get_signal_list(current, true):
			if _matches(s["name"], filter):
				signals.append("  " + _signature(s))
		if properties.size() + methods.size() + signals.size() > 0:
			out.append("## %s" % current)
			for part: Array in [["Properties", properties], ["Methods", methods], ["Signals", signals]]:
				if part[1].size() > 0:
					out.append(part[0] + ":")
					out.append_array(part[1])
		current = ClassDB.get_parent_class(current)
		if filter.is_empty() and current in ["Node", "Object", "Resource", "RefCounted"]:
			out.append("(also everything from %s)" % current)
			break
	var text := "\n".join(out)
	return ok(text.left(12000) + ("\n... (use filter to narrow it down)" if text.length() > 12000 else "") if not text.is_empty() else "Nothing in %s matches \"%s\"." % [name, filter])


func _matches(name: String, filter: String) -> bool:
	return not name.begins_with("_") and (filter.is_empty() or name.to_lower().contains(filter)) or (name.begins_with("_") and not filter.is_empty() and name.contains(filter))


func _signature(m: Dictionary) -> String:
	var parts: PackedStringArray = []
	for a in m["args"]:
		parts.append("%s: %s" % [a["name"], str(a["class_name"]) if str(a["class_name"]) != "" else type_string(a["type"])])
	var back: Dictionary = m.get("return", {})
	var kind := str(back.get("class_name", "")) if str(back.get("class_name", "")) != "" else type_string(back.get("type", 0))
	return "%s(%s)%s" % [m["name"], ", ".join(parts), " -> " + kind if back.get("type", 0) != TYPE_NIL else ""]


# ------------------------------------------------------------------ running the game

func t_play_game(args: Dictionary) -> Dictionary:
	var scene := str(args.get("scene", "main"))
	if scene == "main" and str(ProjectSettings.get_setting("application/run/main_scene", "")).is_empty():
		return fail("The project has no main scene. Set application/run/main_scene with set_project_settings, or pass a scene path.")
	if scene == "current" and _root() == null:
		return fail(NO_SCENE)
	if scene not in ["main", "current"]:
		scene = _path(scene)
		if not ResourceLoader.exists(scene, "PackedScene"):
			return fail("There is no scene %s." % args.get("scene"))
	if EditorInterface.is_playing_scene():
		await t_stop_game({})
	plugin.save_open_scenes()
	await _frames(2)
	var mark: int = plugin.sink.mark()
	match scene:
		"main": EditorInterface.play_main_scene()
		"current": EditorInterface.play_custom_scene(_root().scene_file_path)
		_: EditorInterface.play_custom_scene(scene)
	var until := Time.get_ticks_msec() + 25000
	while not plugin.debugger.connected() and Time.get_ticks_msec() < until:
		await _frames(1)
		if not EditorInterface.is_playing_scene() and Time.get_ticks_msec() > until - 23000:
			break
	if not plugin.debugger.connected():
		return fail(_notes("The game did not start.", mark))
	var wait := clampf(float(args.get("wait_seconds", 5)), 1.0, 20.0)
	await plugin.get_tree().create_timer(wait).timeout
	var running: bool = plugin.debugger.connected()
	var items: Array[Dictionary] = plugin.sink.since(mark)
	var text := "The game is running." if running else "The game started and then closed."
	return ok("%s\n%s" % [text, Log.to_text(items) if items.size() > 0 else "No errors and no prints so far."])


func t_stop_game(_args: Dictionary) -> Dictionary:
	if not EditorInterface.is_playing_scene():
		return ok("The game is not running.")
	EditorInterface.stop_playing_scene()
	for i in 180:
		await _frames(1)
		if not EditorInterface.is_playing_scene() and not plugin.debugger.connected():
			break
	return ok("The game is stopped.")


func t_get_log(args: Dictionary) -> Dictionary:
	var items: Array[Dictionary] = plugin.sink.since(0, args.get("errors_only", false))
	if args.get("clear", false):
		plugin.sink.take()
	return ok(Log.to_text(items) if items.size() > 0 else "The log is empty.")


const NOT_RUNNING := "The game is not running. Use play_game first."


func _game_in_front() -> void:
	if plugin.bridge != null and plugin.bridge.has_method("bringGameToFront"):
		plugin.bridge.bringGameToFront()
		await _frames(20)


func t_take_screenshot(args: Dictionary) -> Dictionary:
	var target := str(args.get("target", "game"))
	if target == "game":
		if not EditorInterface.is_playing_scene():
			return fail(NOT_RUNNING)
		await _game_in_front()
		var shot: Variant = await plugin.debugger.request("screenshot", {"max_size": 960})
		if shot is not Dictionary:
			return fail("The game did not send a picture. Its window may be hidden or still loading. Try again in a moment.")
		return picture(shot["jpg"], "The game at %d x %d." % [shot["size"].x, shot["size"].y])
	var viewport: Viewport
	match target:
		"editor_3d":
			EditorInterface.set_main_screen_editor("3D")
			viewport = EditorInterface.get_editor_viewport_3d(0)
		"editor_2d":
			EditorInterface.set_main_screen_editor("2D")
			viewport = EditorInterface.get_editor_viewport_2d()
		"editor":
			viewport = EditorInterface.get_base_control().get_viewport()
		_:
			return fail("Unknown target \"%s\"." % target)
	await _frames(4)
	var image := viewport.get_texture().get_image()
	if image == null or image.is_empty():
		return fail("The editor did not give a picture. Bring the Gmcp app to the front and try again.")
	return picture(Runtime.shrink(image, 960), "The %s view." % target.replace("_", " "))


func t_send_game_input(args: Dictionary) -> Dictionary:
	if not EditorInterface.is_playing_scene():
		return fail(NOT_RUNNING)
	await _game_in_front()
	var steps: Array = args.get("steps", [])
	var seconds := 6.0
	for step: Dictionary in steps:
		seconds += float(step.get("seconds", 0.1)) + 0.3
	if seconds > 45.0:
		return fail("These steps take too long together. Keep them under 35 seconds.")
	var mark: int = plugin.sink.mark()
	var reply: Variant = await plugin.debugger.request("input", {"steps": steps}, seconds)
	if reply == null:
		return fail(_notes("The game did not answer. It may have closed.", mark))
	return ok(_notes("Done: %s." % reply, mark))


func t_inspect_game(args: Dictionary) -> Dictionary:
	if not EditorInterface.is_playing_scene():
		return fail(NOT_RUNNING)
	var reply: Variant = await plugin.debugger.request("inspect", {"node": args.get("node", "/root"), "names": args.get("names", [])})
	return ok(str(reply)) if reply != null else fail("The game did not answer. Its window may be hidden.")
