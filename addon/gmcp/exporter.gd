@tool
extends EditorExportPlugin
## Keeps this addon out of exported games.

var plugin: EditorPlugin


func _get_name() -> String:
	return "Gmcp"


func _export_begin(_features: PackedStringArray, _debug: bool, _path: String, _flags: int) -> void:
	plugin.remove_runtime()


func _export_file(path: String, _type: String, _features: PackedStringArray) -> void:
	if path.begins_with("res://addons/gmcp/"):
		skip()
