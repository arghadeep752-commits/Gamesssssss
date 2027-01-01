@tool
extends Node
# Gets all changed files of the game from the backup on GitHub. Only used in the editor.
# It works in a thread of its own, and the files wait in user://new until all have
# arrived, because the editor starts all scripts again when one of them changes.
const HOST := "raw.githubusercontent.com"
const FROM := "/arghadeep752-commits/Gamesssssss/%s/%s"
const WAIT := "user://new/"
const STATUS := "user://new/status.txt"
@export var commit := ""
@export var go := false:
	set(value):
		go = false
		if value:
			DirAccess.make_dir_recursive_absolute(WAIT)
			_say("starts")
			WorkerThreadPool.add_task(_run.bind(commit))
@export var report := "":
	get:
		return FileAccess.get_file_as_string(STATUS)


static func _say(text: String) -> void:
	var file := FileAccess.open(STATUS, FileAccess.WRITE)
	file.store_string(text)
	file.close()


static func _run(from: String) -> void:
	var list: Variant = JSON.parse_string(_load_from(FROM % [from, "phone_files.json"]).get_string_from_utf8())
	if list == null:
		_say("no list")
		return
	var new_ := []
	var size := 0
	var wrong := []
	for i in list.size():
		var file: Array = list[i]
		var path := "res://" + String(file[0])
		if FileAccess.file_exists(path) and FileAccess.get_sha256(path) == file[1]:
			continue
		var here: String = WAIT + String(file[1])
		if not FileAccess.file_exists(here) or FileAccess.get_sha256(here) != file[1]:
			var to := FileAccess.open(here, FileAccess.WRITE)
			to.store_buffer(_load_from(FROM % [from, "game/" + String(file[0]).uri_encode().replace("%2F", "/")]))
			to.close()
			if FileAccess.get_sha256(here) != file[1]:
				wrong.append(file[0])
				continue
		new_.append([here, path])
		size += int(file[2])
		_say("%d of %d, %d new, %.1f MB" % [i, list.size(), new_.size(), size / 1e6])
	if wrong.is_empty():
		for file: Array in new_:
			DirAccess.make_dir_recursive_absolute(String(file[1]).get_base_dir())
			DirAccess.copy_absolute(file[0], file[1])
			DirAccess.remove_absolute(file[0])
	_say("done: %d new, %.1f MB, wrong: %s" % [new_.size(), size / 1e6, wrong])


static func _load_from(path: String) -> PackedByteArray:
	var data := PackedByteArray()
	var client := HTTPClient.new()
	client.read_chunk_size = 262144
	client.connect_to_host(HOST, 443, TLSOptions.client())
	var until := Time.get_ticks_msec() + 20000
	while client.get_status() in [HTTPClient.STATUS_RESOLVING, HTTPClient.STATUS_CONNECTING] and Time.get_ticks_msec() < until:
		client.poll()
		OS.delay_msec(10)
	if client.get_status() != HTTPClient.STATUS_CONNECTED:
		return data
	client.request(HTTPClient.METHOD_GET, path, ["User-Agent: Godot"])
	until = Time.get_ticks_msec() + 240000
	while client.get_status() == HTTPClient.STATUS_REQUESTING and Time.get_ticks_msec() < until:
		client.poll()
		OS.delay_msec(5)
	if client.get_response_code() != 200:
		return data
	while client.get_status() == HTTPClient.STATUS_BODY and Time.get_ticks_msec() < until:
		client.poll()
		var part := client.read_response_body_chunk()
		if part.is_empty():
			OS.delay_msec(2)
		data.append_array(part)
	return data
