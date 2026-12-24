@tool
extends EditorDebuggerPlugin
## Talks to runtime.gd inside the running game over Godot's own debugger connection.

var sink: Logger
var _replies := {}
var _next := 0


func _has_capture(prefix: String) -> bool:
	return prefix == "gmcp"


func _capture(message: String, data: Array, _session: int) -> bool:
	if message == "gmcp:log":
		for item: Dictionary in data[0]:
			sink.add(item)
	elif message == "gmcp:reply":
		_replies[data[0]] = data[1]
	return true


func _setup_session(session_id: int) -> void:
	var session := get_session(session_id)
	# A script error should show up in the log, not freeze the game on the phone.
	session.started.connect(func() -> void: session.send_message("set_ignore_error_breaks", [true]))


func _active() -> EditorDebuggerSession:
	for session: EditorDebuggerSession in get_sessions():
		if session.is_active():
			return session
	return null


func connected() -> bool:
	return _active() != null


## Asks the game for something. Returns null when it does not answer in time.
func request(kind: String, payload: Dictionary, seconds := 8.0) -> Variant:
	var tree := Engine.get_main_loop() as SceneTree
	var until := Time.get_ticks_msec() + int(seconds * 1000)
	while _active() == null:
		if Time.get_ticks_msec() > until:
			return null
		await tree.process_frame
	_next += 1
	var id := _next
	_active().send_message("gmcp:request", [id, kind, payload])
	while not _replies.has(id):
		if Time.get_ticks_msec() > until or _active() == null:
			return null
		await tree.process_frame
	var reply: Variant = _replies[id]
	_replies.erase(id)
	return reply
