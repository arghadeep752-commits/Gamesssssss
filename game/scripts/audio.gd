class_name GameAudio
extends Node
## Plays the recorded sounds (assets/downloaded/sounds/*.ogg) and the ElevenLabs sound effects and music
## (assets/downloaded/voice/sfx_*.ogg, music_*.ogg). Missing files are simply silent.
## Music, effects and voices go to their own buses, so each has its own volume in Settings.

const DIRS := ["res://assets/downloaded/sounds/", "res://assets/downloaded/voice/"]
const MUSIC := ["menu_music", "game_music", "music_raga", "drone", "music_chase"]
var cache := {}
var loops := {}
var _fades := {}                    # loop name -> [target db, db per second, stop at the end]


static func make_buses() -> void:
	for b in ["Music", "SFX", "Voice"]:
		if AudioServer.get_bus_index(b) == -1:
			AudioServer.add_bus()
			var i := AudioServer.bus_count - 1
			AudioServer.set_bus_name(i, b)
			AudioServer.set_bus_send(i, &"Master")


static func set_volume(bus: String, linear: float) -> void:
	var i := AudioServer.get_bus_index(bus)
	if i >= 0:
		AudioServer.set_bus_volume_db(i, linear_to_db(maxf(linear, 0.0001)))
		AudioServer.set_bus_mute(i, linear <= 0.001)


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS


func stream(n: String) -> AudioStream:
	if cache.has(n):
		return cache[n]
	var s: AudioStream = null
	for d in DIRS:
		var p: String = d + n + ".ogg"
		if ResourceLoader.exists(p):
			s = load(p)
			break
	cache[n] = s
	return s


func has(n: String) -> bool:
	return stream(n) != null


func _bus(n: String) -> StringName:
	return &"Music" if n in MUSIC else &"SFX"


func play(n: String, vol := 0.0, pitch := 1.0) -> void:
	var s := stream(n)
	if s == null:
		return
	var p := AudioStreamPlayer.new()
	p.stream = s
	p.volume_db = vol
	p.pitch_scale = pitch
	p.bus = _bus(n)
	add_child(p)
	p.finished.connect(p.queue_free)
	p.play()


func play3d(n: String, pos: Vector3, vol := 0.0, pitch := 1.0) -> void:
	var s := stream(n)
	if s == null:
		return
	var p := AudioStreamPlayer3D.new()
	p.stream = s
	p.volume_db = vol
	p.pitch_scale = pitch
	p.unit_size = 5.0
	p.max_distance = 40.0
	p.bus = &"SFX"
	add_child(p)
	p.global_position = pos
	p.finished.connect(p.queue_free)
	p.play()


func loop(n: String, vol := 0.0) -> void:
	_fades.erase(n)
	if loops.has(n):
		loops[n].volume_db = vol
		if not loops[n].playing:
			loops[n].play()
		return
	var s := stream(n)
	if s == null:
		return
	if s is AudioStreamOggVorbis:
		s.loop = true
	var p := AudioStreamPlayer.new()
	p.stream = s
	p.volume_db = vol
	p.bus = _bus(n)
	add_child(p)
	p.play()
	loops[n] = p


func fade_in(n: String, vol: float, secs := 1.5) -> void:
	## starts a loop silently (or keeps it) and raises it to vol
	if not loops.has(n) or not loops[n].playing:
		loop(n, -50.0)
	if loops.has(n):
		_fades[n] = [vol, absf(vol - loops[n].volume_db) / maxf(secs, 0.05), false]


func fade_out(n: String, secs := 1.5) -> void:
	if loops.has(n) and loops[n].playing:
		_fades[n] = [-50.0, absf(-50.0 - loops[n].volume_db) / maxf(secs, 0.05), true]


func playing(n: String) -> bool:
	return loops.has(n) and loops[n].playing and not (_fades.has(n) and _fades[n][2])


func _process(dt: float) -> void:
	for n in _fades.keys():
		var p: AudioStreamPlayer = loops.get(n)
		if p == null:
			_fades.erase(n)
			continue
		var f: Array = _fades[n]
		p.volume_db = move_toward(p.volume_db, f[0], f[1] * dt)
		if is_equal_approx(p.volume_db, f[0]):
			if f[2]:
				p.stop()
			_fades.erase(n)


func stop(n: String) -> void:
	_fades.erase(n)
	if loops.has(n):
		loops[n].stop()


func stop_all() -> void:
	_fades.clear()
	for k in loops:
		loops[k].stop()
	for c in get_children():
		if c is AudioStreamPlayer3D or (c is AudioStreamPlayer and not loops.values().has(c)):
			c.queue_free()


func set_vol(n: String, vol: float) -> void:
	if loops.has(n):
		loops[n].volume_db = vol
