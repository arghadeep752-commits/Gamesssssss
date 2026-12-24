@tool
extends EditorPlugin
## The part of Gmcp that lives inside the Godot editor. The Gmcp app copies it into a project
## when the project is opened. Commands come from Claude through the app (GmcpBridge).

const Log := preload("log.gd")
const Tools := preload("tools.gd")
const Debugger := preload("debugger.gd")
const Exporter := preload("exporter.gd")

const RUNTIME := "autoload/GmcpRuntime"
const RUNTIME_PATH := "*res://addons/gmcp/runtime.gd"

var sink: Log
var debugger: Debugger
var tools: Tools
var bridge: Object

var _exporter: Exporter
var _queue: Array[Array] = []
var _busy := false
var _calm_frames := 0
var _ready_sent := false
var _was_playing := false
var _save_at := 0


func _enter_tree() -> void:
	sink = Log.new()
	OS.add_logger(sink)
	debugger = Debugger.new()
	debugger.sink = sink
	add_debugger_plugin(debugger)
	_exporter = Exporter.new()
	_exporter.plugin = self
	add_export_plugin(_exporter)
	tools = Tools.new()
	tools.plugin = self
	remove_runtime()
	_dress()
	if Engine.has_singleton("GmcpBridge"):
		use_bridge(Engine.get_singleton("GmcpBridge"))


func _exit_tree() -> void:
	remove_runtime()
	remove_debugger_plugin(debugger)
	remove_export_plugin(_exporter)
	OS.remove_logger(sink)


func use_bridge(object: Object) -> void:
	bridge = object
	bridge.connect("command", _on_command)


func _on_command(id: String, tool: String, args: String) -> void:
	_queue.append([id, tool, args])
	if not _busy:
		_work()


func _work() -> void:
	_busy = true
	# Godot runs slowly while nobody looks at it. Claude should not have to wait for that.
	var pause := OS.low_processor_usage_mode_sleep_usec
	OS.low_processor_usage_mode_sleep_usec = mini(pause, 10000)
	while not _queue.is_empty():
		var item: Array = _queue.pop_front()
		var args: Variant = JSON.parse_string(item[2])
		var result: Dictionary = await tools.run(item[1], args if args is Dictionary else {})
		bridge.respond(item[0], JSON.stringify(result))
	if OS.low_processor_usage_mode_sleep_usec == mini(pause, 10000):
		OS.low_processor_usage_mode_sleep_usec = pause
	_busy = false


func _process(_delta: float) -> void:
	if not _ready_sent and bridge != null:
		var files := EditorInterface.get_resource_filesystem()
		_calm_frames = 0 if files.is_scanning() or files.is_importing() else _calm_frames + 1
		if _calm_frames > 15:
			_ready_sent = true
			_remember_project()
			bridge.editorReady(ProjectSettings.globalize_path("res://").trim_suffix("/"))

	var playing := EditorInterface.is_playing_scene()
	if _was_playing and not playing:
		remove_runtime()
	_was_playing = playing

	if _save_at > 0 and Time.get_ticks_msec() > _save_at and not playing:
		_save_at = 0
		save_open_scenes()


## Saves a few seconds after the last change, because Android may close the app at any time.
func save_soon() -> void:
	_save_at = Time.get_ticks_msec() + 4000


func save_open_scenes() -> void:
	_save_at = 0
	EditorInterface.save_all_scenes()


## A new scene without a file would be lost when Android closes the app, so it gets a name.
func name_new_scene() -> void:
	var root := EditorInterface.get_edited_scene_root()
	if root == null or not root.scene_file_path.is_empty():
		return
	var base := "res://" + str(root.name).to_snake_case().validate_filename()
	var path := base + ".tscn"
	var number := 2
	while FileAccess.file_exists(path):
		path = "%s_%d.tscn" % [base, number]
		number += 1
	EditorInterface.save_scene_as(path)


## The colors of Gmcp for the editor, once, and only if the user has not chosen colors.
func _dress() -> void:
	var settings := EditorInterface.get_editor_settings()
	if not Engine.has_singleton("GmcpBridge") or settings.has_setting("gmcp/look"):
		return
	settings.set_setting("gmcp/look", 1)
	# The output panel would take half of a small screen at every start of the game. Claude reads the log anyway.
	settings.set_setting("run/bottom_panel/action_on_play", 0)
	if settings.get_setting("interface/theme/color_preset") != "Default":
		return
	settings.set_setting("interface/theme/color_preset", "Custom")
	settings.set_setting("interface/theme/base_color", Color("#1a1424"))
	settings.set_setting("interface/theme/accent_color", Color("#ff9d3d"))
	settings.set_setting("interface/theme/contrast", 0.25)
	settings.set_setting("interface/theme/corner_radius", 6)
	settings.notification(EditorSettings.NOTIFICATION_EDITOR_SETTINGS_CHANGED)


## Called before every run. The helper is only part of the project while the game runs.
func _build() -> bool:
	ProjectSettings.set_setting(RUNTIME, RUNTIME_PATH)
	ProjectSettings.set_order(RUNTIME, 1)
	ProjectSettings.save()
	return true


func _run_scene(_scene: String, args: PackedStringArray) -> PackedStringArray:
	if not args.has("--ignore-error-breaks"):
		args.append("--ignore-error-breaks")
	return args


func remove_runtime() -> void:
	if ProjectSettings.has_setting(RUNTIME):
		ProjectSettings.set_setting(RUNTIME, null)
		ProjectSettings.save()


## Projects made by Gmcp should also show up in the project manager.
func _remember_project() -> void:
	var file := EditorInterface.get_editor_paths().get_data_dir().path_join("projects.cfg")
	var path := ProjectSettings.globalize_path("res://").trim_suffix("/")
	var list := ConfigFile.new()
	list.load(file)
	if not list.has_section(path):
		list.set_value(path, "favorite", false)
		list.save(file)
