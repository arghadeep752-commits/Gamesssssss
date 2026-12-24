@tool
extends RefCounted
signal command(id: String, tool: String, args: String)
var results := {}
var opened := ""
func respond(id: String, json: String) -> void:
	results[id] = JSON.parse_string(json)
func editorReady(path: String) -> void:
	opened = path
func bringGameToFront() -> void:
	pass
