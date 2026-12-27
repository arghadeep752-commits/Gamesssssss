extends Control
## On-screen controls: joystick (bottom left), stand/crouch button (top left),
## hand button for doors and things (right side, only when there is something to
## use), DROP (bottom middle, only while carrying something), and dragging
## anywhere else on the screen to look around.
## Each finger is tracked on its own, so walking and looking work together.

signal look_dragged(relative: Vector2)
signal crouch_pressed
signal hand_pressed
signal drop_pressed

const STAND_ICON: Texture2D = preload("res://ui/stand.svg")
const CROUCH_ICON: Texture2D = preload("res://ui/crouch.svg")
const HAND_ICON: Texture2D = preload("res://ui/hand.svg")
const DROP_ICON: Texture2D = preload("res://ui/drop.svg")
## The pictures of names are three times as large as they are shown.
const NAME_SCALE := 1.0 / 3.0
## Line the letters stand on, from the top of a name picture.
const NAME_BASELINE := 44.0
## Names without a picture are written with this font, in the same letters and size.
const TITLE_FONT: FontFile = preload("res://ui/game_text.ttf")
const TITLE_SIZE := 50
const TITLE_NARROW := 0.89

@export_group("Joystick")
## Middle of the joystick, measured from the bottom left corner of the screen.
@export var stick_offset := Vector2(181.0, 162.0)
@export var ring_radius := 84.0
@export var ring_width := 9.0
@export var knob_radius := 69.5
## How far the knob moves. Pushing it all the way gives full speed,
## half way gives half the speed.
@export var knob_travel := 101.7

@export_group("Stand and crouch button")
## Middle of the icon, measured from the top left corner of the screen.
@export var icon_position := Vector2(104.0, 142.0)
@export var stand_icon_scale := 0.63
@export var crouch_icon_scale := 0.6
## Size of the area that reacts to a tap.
@export var icon_touch_size := Vector2(150.0, 170.0)

@export_group("Hand button")
## Middle of the hand, measured from the top right corner of the screen.
@export var hand_position := Vector2(142.0, 203.0)
@export var hand_scale := 0.45
## Colour of the hand and of DROP while a finger is on it.
@export var hand_pressed_color := Color(0.78, 0.78, 0.78)

@export_group("Carrying things")
## Middle of DROP, measured from the middle of the bottom edge of the screen.
@export var drop_position := Vector2(2.4, 86.2)
@export var drop_scale := 0.3
## The name of a thing stands this high above the bottom edge.
@export var name_height := 150.3
## Ring around the aiming dot, shown together with the name.
@export var aim_ring_radius := 18.0
@export var aim_ring_width := 1.8

## Joystick direction, length 0 to 1. Up on the stick is negative y.
var move := Vector2.ZERO

## Set by the player, only changes the icon.
var crouched := false:
	set(value):
		crouched = value
		queue_redraw()

## Set by reach.gd while there is something to use in front of the player.
var hand_shown := false:
	set(value):
		if value == hand_shown:
			return
		hand_shown = value
		if not hand_shown:
			_hand_touch = -1
			_hand_dark = 0.0
		queue_redraw()

## Set by reach.gd: name of the thing behind the aiming dot, null for none.
var aimed_name: Texture2D = null:
	set(value):
		if value != aimed_name:
			aimed_name = value
			queue_redraw()

## The same for a thing without a picture of its name, empty for none.
var aimed_title := "":
	set(value):
		if value != aimed_title:
			aimed_title = value
			queue_redraw()

## Set by hand.gd while something is carried.
var drop_shown := false:
	set(value):
		if value == drop_shown:
			return
		drop_shown = value
		_drop_touch = -1
		_drop_dark = 0.0
		queue_redraw()

var _stick_touch := -1
var _look_touch := -1
var _button_touch := -1
var _hand_touch := -1
var _hand_dark := 0.0
var _drop_touch := -1
var _drop_dark := 0.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


func _notification(what: int) -> void:
	# A finger that was down when the app lost focus never sends its release.
	if what == NOTIFICATION_WM_WINDOW_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_release_all()


func _process(delta: float) -> void:
	# The hand and DROP turn a little darker within a tenth of a second.
	var wanted := 1.0 if _hand_touch != -1 else 0.0
	if _hand_dark != wanted:
		_hand_dark = move_toward(_hand_dark, wanted, delta / 0.1)
		queue_redraw()
	wanted = 1.0 if _drop_touch != -1 else 0.0
	if _drop_dark != wanted:
		_drop_dark = move_toward(_drop_dark, wanted, delta / 0.1)
		queue_redraw()


## New touches come here, after menus and buttons had their chance to use them.
func _unhandled_input(event: InputEvent) -> void:
	var touch := event as InputEventScreenTouch
	if touch == null or not touch.pressed:
		return
	if _stick_touch == -1 and touch.position.distance_to(_stick_center()) <= ring_radius * 1.6:
		_stick_touch = touch.index
		_move_stick(touch.position)
	elif _button_touch == -1 and _button_rect().has_point(touch.position):
		_button_touch = touch.index
		crouch_pressed.emit()
		queue_redraw()
	elif hand_shown and _hand_touch == -1 and _hand_rect().grow(8.0).has_point(touch.position):
		_hand_touch = touch.index
	elif drop_shown and _drop_touch == -1 and _drop_rect().grow(12.0).has_point(touch.position):
		_drop_touch = touch.index
	elif _look_touch == -1:
		_look_touch = touch.index


## Drags and releases of fingers that already belong to a control.
func _input(event: InputEvent) -> void:
	if event is InputEventScreenDrag:
		if event.index == _stick_touch:
			_move_stick(event.position)
		elif event.index == _look_touch:
			look_dragged.emit(event.relative)
	elif event is InputEventScreenTouch and not event.pressed:
		if event.index == _stick_touch:
			_stick_touch = -1
			move = Vector2.ZERO
			queue_redraw()
		elif event.index == _look_touch:
			_look_touch = -1
		elif event.index == _button_touch:
			_button_touch = -1
			queue_redraw()
		elif event.index == _hand_touch:
			_hand_touch = -1
			# Works when the finger is lifted, not when it slid away from the hand.
			if not event.canceled and _hand_rect().grow(40.0).has_point(event.position):
				hand_pressed.emit()
		elif event.index == _drop_touch:
			_drop_touch = -1
			if not event.canceled and _drop_rect().grow(40.0).has_point(event.position):
				drop_pressed.emit()


## Forgets all fingers on the screen, so nothing goes on by itself.
func let_go() -> void:
	_release_all()


func _release_all() -> void:
	_stick_touch = -1
	_look_touch = -1
	_button_touch = -1
	_hand_touch = -1
	_drop_touch = -1
	move = Vector2.ZERO
	queue_redraw()


func _move_stick(at: Vector2) -> void:
	move = ((at - _stick_center()) / knob_travel).limit_length(1.0)
	queue_redraw()


func _stick_center() -> Vector2:
	return Vector2(stick_offset.x, size.y - stick_offset.y)


func _button_rect() -> Rect2:
	return Rect2(icon_position - icon_touch_size * 0.5, icon_touch_size)


func _hand_rect() -> Rect2:
	var hand_size := HAND_ICON.get_size() * hand_scale
	return Rect2(Vector2(size.x - hand_position.x, hand_position.y) - hand_size * 0.5, hand_size)


func _drop_rect() -> Rect2:
	var drop_size := DROP_ICON.get_size() * drop_scale
	return Rect2(Vector2(size.x * 0.5 + drop_position.x, size.y - drop_position.y) - drop_size * 0.5, drop_size)


func _draw() -> void:
	# Aiming dot.
	draw_circle(size * 0.5, 3.0, Color(1, 1, 1, 0.75), true, -1.0, true)

	# Joystick: an empty, see-through ring with the white knob on top of it.
	var center := _stick_center()
	draw_circle(center, ring_radius - ring_width * 0.5, Color.WHITE, false, ring_width, true)
	draw_circle(center + move * knob_travel, knob_radius, Color.WHITE, true, -1.0, true)

	# Shows how the player is now: standing or crouching.
	var icon := CROUCH_ICON if crouched else STAND_ICON
	var icon_size := icon.get_size() * (crouch_icon_scale if crouched else stand_icon_scale)
	var icon_rect := Rect2(icon_position - icon_size * 0.5, icon_size)
	# A thin soft edge keeps the white icon readable in front of a bright sky.
	for side: Vector2 in [Vector2(-2, 0), Vector2(2, 0), Vector2(0, -2), Vector2(0, 2)]:
		draw_texture_rect(icon, Rect2(icon_rect.position + side, icon_size), false, Color(0, 0, 0, 0.22))
	draw_texture_rect(icon, icon_rect, false)

	if hand_shown:
		draw_texture_rect(HAND_ICON, _hand_rect(), false, Color.WHITE.lerp(hand_pressed_color, _hand_dark))
	if aimed_name != null or aimed_title != "":
		draw_circle(size * 0.5, aim_ring_radius, Color.WHITE, false, aim_ring_width, true)
	if aimed_name != null:
		var name_size := aimed_name.get_size() * NAME_SCALE
		draw_texture_rect(aimed_name, Rect2(Vector2(size.x * 0.5 - name_size.x * 0.5,
				size.y - name_height - NAME_BASELINE), name_size), false)
	elif aimed_title != "":
		var width := TITLE_FONT.get_string_size(aimed_title, HORIZONTAL_ALIGNMENT_LEFT, -1, TITLE_SIZE).x * TITLE_NARROW
		draw_set_transform(Vector2((size.x - width) * 0.5, size.y - name_height), 0.0, Vector2(TITLE_NARROW, 1.0))
		draw_string(TITLE_FONT, Vector2.ZERO, aimed_title, HORIZONTAL_ALIGNMENT_LEFT, -1, TITLE_SIZE)
		draw_set_transform(Vector2.ZERO)
	if drop_shown:
		draw_texture_rect(DROP_ICON, _drop_rect(), false, Color.WHITE.lerp(hand_pressed_color, _drop_dark))
