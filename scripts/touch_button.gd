extends Control
## Round on-screen button with a drawn icon.
## Jump: call `take_press()`. Run: read `active`. A short tap switches running on
## or off, a long press runs only while the finger stays down.

enum Icon { JUMP, RUN }

const HOLD_TIME := 0.35
const ICON_COLOR := Color(0.9, 0.9, 0.9)

@export var icon := Icon.JUMP
@export var circle_color := Color(0, 0, 0, 0.4)
@export var pressed_color := Color(0, 0, 0, 0.58)

var active := false:
	set(new_value):
		active = new_value
		queue_redraw()

var _touch_index := -1
var _was_active := false
var _pressed_at := 0
var _press_waiting := false


## True once for every press.
func take_press() -> bool:
	var waiting := _press_waiting
	_press_waiting = false
	return waiting


func is_held() -> bool:
	return _touch_index != -1


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed and _touch_index == -1:
			var point: Vector2 = get_global_transform_with_canvas().affine_inverse() * event.position
			if point.distance_to(size * 0.5) <= size.x * 0.55:
				_touch_index = event.index
				_pressed_at = Time.get_ticks_msec()
				_press_waiting = true
				_was_active = active
				active = true
				get_viewport().set_input_as_handled()
		elif not event.pressed and event.index == _touch_index:
			_let_go(false)
			get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag and event.index == _touch_index:
		get_viewport().set_input_as_handled()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_let_go(true)


func _let_go(cancelled: bool) -> void:
	_touch_index = -1
	var held := (Time.get_ticks_msec() - _pressed_at) / 1000.0
	if cancelled or icon == Icon.JUMP or held > HOLD_TIME or _was_active:
		active = false


func _draw() -> void:
	var down := active and (icon == Icon.RUN or _touch_index != -1)
	draw_circle(size * 0.5, size.x * 0.5, pressed_color if down else circle_color, true, -1.0, true)
	if icon == Icon.RUN:
		_dot(Vector2(0.31, -0.54), 0.15)
		_line([Vector2(0.13, -0.24), Vector2(0.0, 0.02)], 0.23)
		_line([Vector2(0.17, -0.30), Vector2(-0.13, -0.44), Vector2(-0.35, -0.27)], 0.12)
		_line([Vector2(0.20, -0.29), Vector2(0.40, -0.05), Vector2(0.62, -0.05)], 0.12)
		_line([Vector2(0.0, 0.06), Vector2(0.23, 0.29), Vector2(0.05, 0.65)], 0.13)
		_line([Vector2(-0.10, 0.17), Vector2(-0.22, 0.31), Vector2(-0.58, 0.31)], 0.12)
	else:
		_dot(Vector2(0.29, -0.42), 0.15)
		_line([Vector2(0.06, -0.18), Vector2(-0.08, 0.0)], 0.24)
		_line([Vector2(0.10, -0.26), Vector2(-0.26, -0.52)], 0.09)
		_line([Vector2(0.02, -0.22), Vector2(-0.41, -0.33)], 0.09)
		_line([Vector2(-0.08, 0.04), Vector2(0.14, 0.18), Vector2(0.32, 0.48)], 0.13)
		_line([Vector2(-0.10, 0.12), Vector2(-0.02, 0.28), Vector2(-0.38, 0.21)], 0.12)


## Icon points are given relative to the button's middle, 1 = its edge.
func _line(points: Array[Vector2], width: float) -> void:
	var radius := size.x * 0.5
	var scaled := PackedVector2Array()
	for point in points:
		scaled.append(size * 0.5 + point * radius)
		draw_circle(scaled[-1], width * radius * 0.5, ICON_COLOR, true, -1.0, true)
	draw_polyline(scaled, ICON_COLOR, width * radius, true)


func _dot(point: Vector2, dot_radius: float) -> void:
	draw_circle(size * 0.5 + point * size.x * 0.5, dot_radius * size.x * 0.5, ICON_COLOR, true, -1.0, true)
