extends Control
## On-screen joystick. Read `value` from other scripts:
## x is left/right, y is up/down (up is negative), length is 0 to 1.

@export var ring_color := Color(0, 0, 0, 0.305)
@export var knob_color := Color(0, 0, 0, 0.39)
## Knob size compared with the ring.
@export_range(0.2, 0.8) var knob_ratio := 0.5
## How far the knob can travel, compared with the ring. Above 1 it leaves the ring.
@export_range(0.5, 1.5) var travel := 1.2
## Small movements below this are ignored.
@export_range(0.0, 0.5) var dead_zone := 0.1

var value := Vector2.ZERO

var _touch_index := -1
var _knob_offset := Vector2.ZERO


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed and _touch_index == -1:
			var point := _to_local(event.position)
			if point.length() <= _radius() * 1.3:
				_touch_index = event.index
				_move_knob(point)
				get_viewport().set_input_as_handled()
		elif not event.pressed and event.index == _touch_index:
			_release()
			get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag and event.index == _touch_index:
		_move_knob(_to_local(event.position))
		get_viewport().set_input_as_handled()


func _notification(what: int) -> void:
	# Do not keep walking if the app loses focus while a finger is down.
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_release()


func _draw() -> void:
	var center := size * 0.5
	draw_circle(center, _radius(), ring_color, true, -1.0, true)
	draw_circle(center + _knob_offset, _radius() * knob_ratio, knob_color, true, -1.0, true)


## Touch position measured from the middle of the joystick.
func _to_local(screen_position: Vector2) -> Vector2:
	return get_global_transform_with_canvas().affine_inverse() * screen_position - size * 0.5


func _radius() -> float:
	return minf(size.x, size.y) * 0.5


func _move_knob(point: Vector2) -> void:
	var reach := _radius() * travel
	_knob_offset = point.limit_length(reach)
	var raw := _knob_offset / reach
	var strength := clampf((raw.length() - dead_zone) / (0.9 - dead_zone), 0.0, 1.0)
	value = raw.normalized() * strength
	queue_redraw()


func _release() -> void:
	_touch_index = -1
	_knob_offset = Vector2.ZERO
	value = Vector2.ZERO
	queue_redraw()
