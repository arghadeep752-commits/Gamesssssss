@tool
extends Node
# Gets all changed files of the game from the backup on GitHub. Only used in the editor.
const FROM := "https://raw.githubusercontent.com/arghadeep752-commits/Gamesssssss/%s/%s"
@export var commit := ""
@export var go := false:
	set(value):
		go = false
		if value:
			_run()
@export var report := ""


func _run() -> void:
	report = "starts"
	var list: Variant = JSON.parse_string((await _get(FROM % [commit, "phone_files.json"])).get_string_from_utf8())
	if list == null:
		report = "no list"
		return
	var changed := 0
	var loaded := 0
	var wrong := []
	for i in list.size():
		var file: Array = list[i]
		var path := "res://" + String(file[0])
		if FileAccess.file_exists(path) and FileAccess.get_sha256(path) == file[1]:
			continue
		var data := await _get(FROM % [commit, "game/" + String(file[0]).uri_encode().replace("%2F", "/")])
		var hash := HashingContext.new()
		hash.start(HashingContext.HASH_SHA256)
		if not data.is_empty():
			hash.update(data)
		if data.is_empty() or hash.finish().hex_encode() != file[1]:
			wrong.append(file[0])
			continue
		DirAccess.make_dir_recursive_absolute(path.get_base_dir())
		var to := FileAccess.open(path, FileAccess.WRITE)
		to.store_buffer(data)
		to.close()
		changed += 1
		loaded += data.size()
		report = "%d of %d, %d new, %.1f MB" % [i, list.size(), changed, loaded / 1e6]
	report = "done: %d new, %.1f MB, wrong: %s" % [changed, loaded / 1e6, wrong]
	EditorInterface.get_resource_filesystem().scan()


func _get(url: String) -> PackedByteArray:
	var request := HTTPRequest.new()
	request.timeout = 240.0
	add_child(request)
	request.request(url)
	var answer: Array = await request.request_completed
	request.queue_free()
	return answer[3] if answer[1] == 200 else PackedByteArray()
