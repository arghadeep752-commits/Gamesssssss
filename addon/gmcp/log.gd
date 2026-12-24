extends Logger
## Collects errors, warnings and prints. Used in the editor and in the running game.
## Godot calls it from any thread, so everything goes through a mutex.

const LIMIT := 400

var game := false
var _mutex := Mutex.new()
var _items: Array[Dictionary] = []
var _seq := 0


func _log_error(function: String, file: String, line: int, code: String, rationale: String,
		_editor_notify: bool, error_type: int, backtraces: Array[ScriptBacktrace]) -> void:
	var where := "%s:%d" % [file, line]
	var from := function
	if not file.begins_with("res://"):
		for trace in backtraces:
			for i in trace.get_frame_count():
				var script := trace.get_frame_file(i)
				if script.begins_with("res://") and not script.begins_with("res://addons/gmcp"):
					where = "%s:%d" % [script, trace.get_frame_line(i)]
					from = trace.get_frame_function(i)
					break
	var in_project := where.begins_with("res://") and not where.begins_with("res://addons/gmcp/")
	var text := rationale if not rationale.is_empty() else code
	# The editor has many errors of its own. Only keep what is about the project.
	if not game and not in_project and error_type < ERROR_TYPE_SCRIPT and not text.contains("res://"):
		return
	var kind: String = ["error", "warning", "script error", "shader error"][clampi(error_type, 0, 3)]
	add({"kind": kind, "text": text, "where": "%s in %s" % [where, from] if not from.is_empty() else where})


func _log_message(message: String, error: bool) -> void:
	if game:
		add({"kind": "stderr" if error else "print", "text": message.strip_edges(false, true), "where": ""})


func add(item: Dictionary) -> void:
	_mutex.lock()
	_seq += 1
	item["seq"] = _seq
	item["count"] = item.get("count", 1)
	var merged := false
	for i in range(_items.size() - 1, maxi(_items.size() - 12, -1), -1):
		var old := _items[i]
		if old["text"] == item["text"] and old["where"] == item["where"] and old["kind"] == item["kind"]:
			old["count"] += item["count"]
			old["seq"] = _seq
			merged = true
			break
	if not merged:
		_items.append(item)
		if _items.size() > LIMIT:
			_items = _items.slice(_items.size() - LIMIT)
	_mutex.unlock()


func mark() -> int:
	_mutex.lock()
	var value := _seq
	_mutex.unlock()
	return value


func since(from: int, errors_only := false) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	_mutex.lock()
	for item in _items:
		if item["seq"] > from and (not errors_only or is_error(item)):
			out.append(item.duplicate())
	_mutex.unlock()
	return out


## Drops old errors about a file that has been fixed.
func forget(path: String) -> void:
	_mutex.lock()
	_items = _items.filter(func(item: Dictionary) -> bool:
		return not (is_error(item) and (item["where"].begins_with(path + ":") or item["text"].contains("\"%s\"" % path))))
	_mutex.unlock()


## Removes and returns everything. The running game sends its log to the editor this way.
func take() -> Array[Dictionary]:
	_mutex.lock()
	var out := _items
	_items = []
	_mutex.unlock()
	return out


static func is_error(item: Dictionary) -> bool:
	return item["kind"] in ["error", "script error", "shader error", "stderr"]


static func to_text(items: Array[Dictionary], max_chars := 9000) -> String:
	var lines: PackedStringArray = []
	for item in items:
		var line := str(item["text"]) if item["kind"] == "print" else "[%s] %s" % [str(item["kind"]).to_upper(), item["text"]]
		if not str(item["where"]).is_empty():
			line += "  (%s)" % item["where"]
		if item["count"] > 1:
			line += "  x%d" % item["count"]
		lines.append(line)
	var text := "\n".join(lines)
	return text if text.length() <= max_chars else "...\n" + text.right(max_chars)
