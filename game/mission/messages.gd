extends Control
## Short messages above the lower edge of the screen, in the same letters as the
## names of things.

const FONT: FontFile = preload("res://ui/game_text.ttf")
## The letters are a little narrower than the font.
const NARROW := 0.89

var _text := ""
var _seen := 0.0
var _left := 0.0
var _size := 40
var _height := 222.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


## Shows a text for some seconds. It replaces the one before.
func say(text: String, seconds := 2.6, letters := 40, height := 222.0) -> void:
	_text = text
	_left = seconds
	_size = letters
	_height = height
	queue_redraw()


func is_shown() -> bool:
	return _left > 0.5


func clear() -> void:
	_left = minf(_left, 0.25)


func _process(delta: float) -> void:
	if _text == "":
		return
	_left -= delta
	var wanted := 1.0 if _left > 0.3 else 0.0
	_seen = move_toward(_seen, wanted, delta / 0.3)
	if _left <= 0.0 and _seen == 0.0:
		_text = ""
	queue_redraw()


func _draw() -> void:
	if _text == "" or _seen <= 0.0:
		return
	var width := FONT.get_string_size(_text, HORIZONTAL_ALIGNMENT_LEFT, -1, _size).x * NARROW
	draw_set_transform(Vector2((size.x - width) * 0.5, size.y - _height), 0.0, Vector2(NARROW, 1.0))
	draw_string_outline(FONT, Vector2.ZERO, _text, HORIZONTAL_ALIGNMENT_LEFT, -1, _size, 6, Color(0, 0, 0, 0.30 * _seen))
	draw_string(FONT, Vector2.ZERO, _text, HORIZONTAL_ALIGNMENT_LEFT, -1, _size, Color(1, 1, 1, _seen))
