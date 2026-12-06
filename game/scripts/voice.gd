class_name VoiceOver
extends Node
## Hindi voice-overs (ElevenLabs) with English subtitles.
## The lines are in game/data/voice_lines.json; the recordings in assets/downloaded/voice/<id>.ogg.
## A line without a recording still shows its subtitle for as long as it would take to say.

const DIR := "res://assets/downloaded/voice/"
const COLORS := {"moulika": Color(0.95, 0.36, 0.3), "girl": Color(0.72, 0.84, 1.0)}

var lines := {}
var speakers := {}
var subtitles := true
var subs: PanelContainer
var subs_text: RichTextLabel
var _player: Node = null
var _sub_t := 0.0
var _busy_t := 0.0
var _cache := {}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var f := FileAccess.open("res://game/data/voice_lines.json", FileAccess.READ)
	if f:
		var d = JSON.parse_string(f.get_as_text())
		if d is Dictionary:
			lines = d.get("lines", {})
			speakers = d.get("speakers", {})


func make_subtitles(parent: Node) -> void:
	subs = PanelContainer.new()
	var sb := UiKit.box(Color(0, 0, 0, 0.55), 16)
	sb.content_margin_left = 26
	sb.content_margin_right = 26
	sb.content_margin_top = 10
	sb.content_margin_bottom = 12
	subs.add_theme_stylebox_override("panel", sb)
	subs.mouse_filter = Control.MOUSE_FILTER_IGNORE
	subs_text = RichTextLabel.new()
	subs_text.bbcode_enabled = true
	subs_text.fit_content = true
	subs_text.scroll_active = false
	subs_text.autowrap_mode = TextServer.AUTOWRAP_OFF
	subs_text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	subs_text.add_theme_font_override("normal_font", UiKit.f_regular)
	subs_text.add_theme_font_override("bold_font", UiKit.f_bold)
	subs_text.add_theme_font_size_override("normal_font_size", 30)
	subs_text.add_theme_font_size_override("bold_font_size", 30)
	subs.add_child(subs_text)
	subs.visible = false
	parent.add_child(subs)


func has_audio(id: String) -> bool:
	return _stream(id) != null


func _stream(id: String) -> AudioStream:
	if not _cache.has(id):
		var p := DIR + id + ".ogg"
		_cache[id] = load(p) if ResourceLoader.exists(p) else null
	return _cache[id]


func busy() -> bool:
	return _busy_t > 0.0


func length(id: String) -> float:
	var s := _stream(id)
	if s:
		return s.get_length()
	var ln: Dictionary = lines.get(id, {})
	return 1.2 + String(ln.get("en", "")).length() * 0.06


func say(id: String, at = null, vol := 0.0, interrupt := true) -> float:
	## plays a line (at a 3D point when `at` is a Vector3) and shows its subtitle; returns how long it lasts
	if not lines.has(id):
		return 0.0
	if busy() and not interrupt:
		return 0.0
	stop()
	var ln: Dictionary = lines[id]
	var s := _stream(id)
	var dur := length(id)
	if s:
		if at is Vector3:
			var p3 := AudioStreamPlayer3D.new()
			p3.stream = s
			p3.volume_db = vol + 4.0
			p3.unit_size = 7.0
			p3.max_distance = 45.0
			p3.bus = &"Voice"
			add_child(p3)
			p3.global_position = at
			p3.finished.connect(p3.queue_free)
			p3.play()
			_player = p3
		else:
			var p := AudioStreamPlayer.new()
			p.stream = s
			p.volume_db = vol
			p.bus = &"Voice"
			add_child(p)
			p.finished.connect(p.queue_free)
			p.play()
			_player = p
	_busy_t = dur
	_show(String(ln.get("speaker", "")), String(ln.get("en", "")), dur + 0.4)
	return dur


func stop() -> void:
	if is_instance_valid(_player):
		_player.queue_free()
	_player = null
	_busy_t = 0.0


func _show(spk: String, text: String, t: float) -> void:
	if subs == null or not subtitles:
		return
	var nm := String(speakers.get(spk, {}).get("name", ""))
	var col: Color = COLORS.get(spk, UiKit.TEXT)
	subs_text.text = "[b][color=#%s]%s[/color][/b]   %s" % [col.to_html(false), nm, text] if nm != "" else text
	subs.visible = true
	subs.modulate.a = 1.0
	_sub_t = t
	_place()


func _place() -> void:
	if subs == null:
		return
	var vs := subs.get_viewport_rect().size
	subs.reset_size()
	subs.position = Vector2((vs.x - subs.size.x) / 2.0, vs.y - subs.size.y - 34.0)


func _process(dt: float) -> void:
	if _busy_t > 0.0:
		_busy_t -= dt
	if _sub_t > 0.0:
		_sub_t -= dt
		_place()
		if _sub_t < 0.3:
			subs.modulate.a = clampf(_sub_t / 0.3, 0.0, 1.0)
		if _sub_t <= 0.0:
			subs.visible = false
