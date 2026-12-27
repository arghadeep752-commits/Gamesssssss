extends Control
## Round buttons on the right side of the screen, only shown at the lift.

signal pressed(index: int)

const RADIUS := 46.0

## Text of every button, from top to bottom. Empty hides them all.
var labels: PackedStringArray = []:
	set(value):
		if value != labels:
			labels = value
			_down = -1
			queue_redraw()

## The button that is lit up, -1 for none.
var lit := -1:
	set(value):
		if value != lit:
			lit = value
			queue_redraw()

var _down := -1
var _down_touch := -1


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


## The first button is always below the hand button, so both can be used.
func _center(index: int) -> Vector2:
	return Vector2(size.x - 120.0, size.y * 0.5 + (6.0 + index * 110.0 if labels.size() > 1 else 0.0))


func _input(event: InputEvent) -> void:
	if not event is InputEventScreenTouch:
		return
	if event.pressed:
		for i in labels.size():
			if event.position.distance_to(_center(i)) <= RADIUS * 1.2:
				_down = i
				_down_touch = event.index
				queue_redraw()
				pressed.emit(i)
				# Keep this finger from also turning the view.
				get_viewport().set_input_as_handled()
				return
	elif event.index == _down_touch:
		_down = -1
		_down_touch = -1
		queue_redraw()


func _draw() -> void:
	var font := get_theme_default_font()
	for i in labels.size():
		var at := _center(i)
		var bright := i == _down or i == lit
		draw_circle(at, RADIUS, Color(1, 1, 1, 0.92) if bright else Color(0, 0, 0, 0.45), true, -1.0, true)
		draw_circle(at, RADIUS, Color.WHITE, false, 5.0, true)
		var font_size := 40 if labels[i].length() == 1 else 26
		var width := font.get_string_size(labels[i], HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
		draw_string(font, at + Vector2(-width * 0.5, font_size * 0.36), labels[i], HORIZONTAL_ALIGNMENT_LEFT, -1,
				font_size, Color(0.05, 0.05, 0.05) if bright else Color.WHITE)
