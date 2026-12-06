class_name Hud
extends Control
## The in-game controls: minimal, see-through, out of the way.
## Left: the joystick (it starts under your thumb; push it all the way forward to sprint, the arc around it is
## your breath). Right: the action button, which shows what it will do (pick up, open, unlock, hide...),
## the torch and crouch buttons, and the thing in your hand (tap it to drop it). Top: pause, the objective,
## the day and the diary pages found. A small ring in the middle of the view grows over what you can use.

signal interact
signal drop
signal crouch
signal pause
signal torch

var move := Vector2.ZERO
var look := Vector2.ZERO           # accumulated look drag, consumed by the player
var sprint := false                # the stick is pushed all the way forward
var crouched := false
var torch_on := false
var label_text := ""
var action_icon := "hand"
var can_interact := false
var holding := false
var held_name := ""
var held_icon := "hand"
var message := ""
var message_t := 0.0
var day_text := ""
var objective := ""
var _obj_shown := ""
var _obj_fade := 1.0
var pages := 0
var pages_total := 5
var stamina := 1.0
var marks: Array = []              # [{"p": screen point, "main": bool}] things you can use
var floating := true               # the stick starts under the thumb; off: it stays fixed in its corner
var _pulse := 0.0
var _press := {}                   # button -> time since pressed, for a little press animation
const JOY_R := 82.0                # thumb travel for full speed (on a 720-pixel-high screen)
const A := 0.85                    # how solid the controls are drawn

var _joy_id := -1
var _joy_target := Vector2.ZERO     # where the stick points (after the dead zone and curve)
var _knob := Vector2.ZERO           # where the knob is drawn (follows the thumb)
var _joy_origin := Vector2.ZERO
var _joy_pos := Vector2.ZERO
var _look_id := -1
var _sprint_hold := 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	resized.connect(_home_joy)


func _home_joy() -> void:
	if _joy_id == -1:
		_joy_origin = joy_center()


func u() -> float:
	return size.y / 720.0


func joy_center() -> Vector2:
	return Vector2(215 * u(), size.y - 190 * u())


func c_pause() -> Vector2:
	return Vector2(62 * u(), 58 * u())


func c_action() -> Vector2:
	return Vector2(size.x - 215 * u(), size.y - 185 * u())


func c_torch() -> Vector2:
	return Vector2(size.x - 82 * u(), size.y - 300 * u())


func c_crouch() -> Vector2:
	return Vector2(size.x - 82 * u(), size.y - 120 * u())


func r_held() -> Rect2:
	var w := 250 * u()
	return Rect2(c_action().x - w / 2 - 70 * u(), c_action().y - 190 * u(), w, 56 * u())


# rects used by the automated play test
func r_crouch() -> Rect2:
	return Rect2(c_crouch() - Vector2(40, 40) * u(), Vector2(80, 80) * u())


func r_hand() -> Rect2:
	return Rect2(c_action() - Vector2(66, 66) * u(), Vector2(132, 132) * u())


func r_drop() -> Rect2:
	return r_held()


func show_message(t: String, secs := 2.6) -> void:
	message = t
	message_t = secs
	queue_redraw()


func reset_touches() -> void:
	_joy_id = -1
	_look_id = -1
	move = Vector2.ZERO
	_joy_target = Vector2.ZERO
	_knob = Vector2.ZERO
	look = Vector2.ZERO
	sprint = false
	marks = []
	_joy_origin = joy_center()


func _process(dt: float) -> void:
	if message_t > 0.0:
		message_t -= dt
		if message_t <= 0.0:
			message = ""
	_pulse += dt
	for k in _press.keys():
		_press[k] += dt
		if _press[k] > 0.3:
			_press.erase(k)
	if objective != _obj_shown:
		_obj_fade -= dt * 3.0
		if _obj_fade <= 0.0:
			_obj_shown = objective
			_obj_fade = 0.0
	elif _obj_fade < 1.0:
		_obj_fade = minf(1.0, _obj_fade + dt * 2.0)
	# keyboard (desktop testing)
	if _joy_id == -1:
		var k := Vector2(Input.get_axis(&"ui_left", &"ui_right"), Input.get_axis(&"ui_up", &"ui_down"))
		_joy_target = k
		sprint = Input.is_key_pressed(KEY_SHIFT)
		_knob = _knob.lerp(Vector2.ZERO, 1.0 - exp(-dt * 18.0))
		_joy_origin = _joy_origin.lerp(joy_center(), 1.0 - exp(-dt * 18.0))
	else:
		# a stick held at the rim, pointing forward, for a moment: sprint
		var at_rim := _knob.length() > 0.93 and _knob.y < -0.7
		_sprint_hold = _sprint_hold + dt if at_rim else 0.0
		sprint = _sprint_hold > 0.12
	move = _joy_target
	queue_redraw()


func _hit(c: Vector2, r: float, p: Vector2) -> bool:
	return p.distance_to(c) <= r * u()


func _unhandled_input(e: InputEvent) -> void:
	if not is_visible_in_tree():
		return
	if e is InputEventScreenTouch:
		var p: Vector2 = e.position
		if e.pressed:
			if _hit(c_pause(), 44, p):
				_press["pause"] = 0.0
				pause.emit()
			elif can_interact and _hit(c_action(), 80, p):
				_press["action"] = 0.0
				interact.emit()
			elif _hit(c_torch(), 52, p):
				_press["torch"] = 0.0
				torch.emit()
			elif _hit(c_crouch(), 52, p):
				_press["crouch"] = 0.0
				crouch.emit()
			elif holding and r_held().grow(10 * u()).has_point(p):
				_press["held"] = 0.0
				drop.emit()
			elif p.x < size.x * 0.42 and p.y > size.y * 0.28 and _joy_id == -1:
				_joy_id = e.index
				_joy_origin = p if floating and p.distance_to(joy_center()) >= 34 * u() else joy_center()
				_joy_pos = p
				_update_joy()
			elif _look_id == -1:
				_look_id = e.index
		else:
			if e.index == _joy_id:
				_joy_id = -1
				_joy_target = Vector2.ZERO
				sprint = false
				_sprint_hold = 0.0
			if e.index == _look_id:
				_look_id = -1
		queue_redraw()
	elif e is InputEventScreenDrag:
		if e.index == _joy_id:
			_joy_pos = e.position
			_update_joy()
		elif e.index == _look_id:
			look += e.relative
	elif e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_E:
				interact.emit()
			KEY_Q:
				drop.emit()
			KEY_C:
				crouch.emit()
			KEY_F:
				torch.emit()
			KEY_ESCAPE:
				pause.emit()


func _update_joy() -> void:
	var r := JOY_R * u()
	var off := _joy_pos - _joy_origin
	if off.length() > r:
		# past the rim a floating stick follows the thumb, so turning back responds at once
		if floating:
			_joy_origin = _joy_pos - off.normalized() * r
		off = off.normalized() * r
	var d := off / r
	_knob = d
	var m := d.length()
	if m < 0.08:
		_joy_target = Vector2.ZERO
	else:
		var t := clampf((m - 0.08) / 0.92, 0.0, 1.0)
		_joy_target = d / m * (t * t * (3.0 - 2.0 * t) * 0.35 + t * 0.65)      # gentle near the centre, full at the rim


# ============================================================================================== drawing
func _bump(k: String) -> float:
	## 1 -> 0.9 -> 1 when a button is pressed
	if not _press.has(k):
		return 1.0
	return 1.0 - 0.1 * sin(clampf(_press[k] / 0.3, 0.0, 1.0) * PI)


func _circle_button(c: Vector2, r: float, icon_name: String, active: bool, k: String, filled := false) -> void:
	var s := u() * _bump(k)
	var rr := r * s
	draw_circle(c, rr, Color(0, 0, 0, 0.32 if not filled else 0.5))
	draw_arc(c, rr, 0, TAU, 64, Color(1, 1, 1, (0.55 if active else 0.28) * A), 2.0 * u(), true)
	if filled:
		draw_circle(c, rr - 5 * u(), Color(1, 1, 1, 0.1))
	var t := UiKit.icon(icon_name)
	if t:
		var isz := rr * 1.0
		draw_texture_rect(t, Rect2(c - Vector2(isz, isz) / 2, Vector2(isz, isz)), false, Color(1, 1, 1, (0.95 if active else 0.6) * A))


func _text_w(f: Font, t: String, fs: int) -> float:
	return f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x


func _pill(r: Rect2, a := 0.45) -> void:
	draw_style_box(UiKit.box(Color(0, 0, 0, a), int(r.size.y / 2)), r)


func _draw() -> void:
	var s := u()
	var fr: Font = UiKit.f_regular
	var fb: Font = UiKit.f_bold
	var fl: Font = UiKit.f_light
	# things you can use: a ring on the one you aim at, faint dots on items lying nearby
	var lab_at := Vector2(size.x / 2, size.y / 2 + 70 * s)
	for m in marks:
		var mp: Vector2 = m["p"]
		if m["main"]:
			var rr := (24.0 + 2.0 * sin(_pulse * 4.0)) * s
			draw_arc(mp, rr, 0, TAU, 48, Color(0, 0, 0, 0.3), 4.5 * s, true)
			draw_arc(mp, rr, 0, TAU, 48, Color(1, 1, 1, 0.9 * A), 2.2 * s, true)
			lab_at = Vector2(clampf(mp.x, 160 * s, size.x - 160 * s), clampf(mp.y + rr + 40 * s, size.y * 0.35, size.y * 0.8))
		else:
			draw_circle(mp, 4.5 * s, Color(0, 0, 0, 0.35))
			draw_circle(mp, 3.0 * s, Color(1, 1, 1, 0.65 * A))
	# the centre of the view
	if not can_interact:
		draw_circle(size / 2, 2.6 * s, Color(0, 0, 0, 0.35))
		draw_circle(size / 2, 1.8 * s, Color(1, 1, 1, 0.75 * A))
	if label_text != "":
		var fs := int(28 * s)
		var w := _text_w(fb, label_text, fs)
		_pill(Rect2(lab_at.x - w / 2 - 18 * s, lab_at.y - 30 * s, w + 36 * s, 44 * s), 0.4)
		draw_string(fb, Vector2(lab_at.x - w / 2, lab_at.y + 2 * s), label_text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(1, 1, 1, 0.95))
	# joystick: a thin ring under your thumb and the knob; the arc round it is your breath
	var jc := _joy_origin
	var ring := JOY_R * s + 14 * s
	draw_circle(jc, ring, Color(0, 0, 0, 0.18))
	draw_arc(jc, ring, 0, TAU, 72, Color(1, 1, 1, 0.3 * A), 2.0 * s, true)
	if stamina < 0.995:
		var c := Color(1, 1, 1, 0.8) if stamina > 0.3 else Color(0.95, 0.3, 0.25, 0.9)
		draw_arc(jc, ring + 7 * s, -PI / 2, -PI / 2 + TAU * stamina, 64, c, 3.0 * s, true)
	if sprint:
		var tip := jc + Vector2(0, -ring - 22 * s)
		draw_polyline(PackedVector2Array([tip + Vector2(-9, 6) * s, tip, tip + Vector2(9, 6) * s]), Color(1, 1, 1, 0.9), 2.4 * s, true)
		draw_polyline(PackedVector2Array([tip + Vector2(-9, 14) * s, tip + Vector2(0, 8) * s, tip + Vector2(9, 14) * s]), Color(1, 1, 1, 0.6), 2.4 * s, true)
	var kc := jc + _knob * JOY_R * s
	draw_circle(kc + Vector2(0, 3 * s), 36 * s, Color(0, 0, 0, 0.25))
	draw_circle(kc, 34 * s, Color(0.95, 0.95, 0.95, 0.8 * A))
	# right side buttons
	_circle_button(c_action(), 66, action_icon, can_interact, "action", can_interact)
	_circle_button(c_torch(), 40, "torch_on" if torch_on else "torch_off", torch_on, "torch")
	_circle_button(c_crouch(), 40, "stand" if crouched else "crouch", crouched, "crouch")
	draw_string(fl, Vector2(c_crouch().x - _text_w(fl, "STAND" if crouched else "CROUCH", int(15 * s)) / 2, c_crouch().y + 62 * s),
		"STAND" if crouched else "CROUCH", HORIZONTAL_ALIGNMENT_LEFT, -1, int(15 * s), Color(1, 1, 1, 0.55))
	# the thing in your hand: tap to drop
	if holding:
		var r := r_held()
		r = Rect2(r.get_center() - r.size * _bump("held") / 2, r.size * _bump("held"))
		draw_style_box(UiKit.box(Color(0, 0, 0, 0.42), int(r.size.y / 2), Color(1, 1, 1, 0.25), max(1, int(2 * s))), r)
		var it := UiKit.icon(held_icon)
		if it:
			draw_texture_rect(it, Rect2(r.position + Vector2(16, 12) * s, Vector2(32, 32) * s), false, Color(1, 1, 1, 0.9))
		var fs2 := int(22 * s)
		draw_string(fr, Vector2(r.position.x + 58 * s, r.get_center().y + 8 * s), held_name, HORIZONTAL_ALIGNMENT_LEFT, r.size.x - 110 * s, fs2, Color(1, 1, 1, 0.92))
		var dt := UiKit.icon("drop")
		if dt:
			draw_texture_rect(dt, Rect2(Vector2(r.end.x - 46 * s, r.position.y + 13 * s), Vector2(30, 30) * s), false, Color(1, 1, 1, 0.7))
	# pause
	_circle_button(c_pause(), 32, "pause", true, "pause")
	# objective, top left
	if _obj_shown != "":
		var a := _obj_fade
		var x := 112 * s
		draw_string(UiKit.spaced(fl, 3), Vector2(x, 44 * s), "OBJECTIVE", HORIZONTAL_ALIGNMENT_LEFT, -1, int(15 * s), Color(1, 1, 1, 0.55 * a))
		draw_line(Vector2(x, 54 * s), Vector2(x + 36 * s, 54 * s), Color(UiKit.RED, 0.9 * a), 2.0 * s)
		var fs3 := int(25 * s)
		draw_string(fr, Vector2(x + 1.5 * s, 86 * s + 1.5 * s), _obj_shown, HORIZONTAL_ALIGNMENT_LEFT, size.x * 0.45, fs3, Color(0, 0, 0, 0.5 * a))
		draw_string(fr, Vector2(x, 86 * s), _obj_shown, HORIZONTAL_ALIGNMENT_LEFT, size.x * 0.45, fs3, Color(1, 1, 1, 0.92 * a))
	# day and pages, top right
	if day_text != "":
		var fs4 := int(24 * s)
		var w4 := _text_w(UiKit.spaced(fb, 3), day_text, fs4)
		draw_string(UiKit.spaced(fb, 3), Vector2(size.x - 40 * s - w4, 50 * s), day_text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs4, Color(1, 1, 1, 0.9))
		var ptxt := "%d / %d" % [pages, pages_total]
		var fs5 := int(19 * s)
		var w5 := _text_w(fr, ptxt, fs5)
		draw_string(fr, Vector2(size.x - 40 * s - w5, 82 * s), ptxt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs5, Color(1, 1, 1, 0.65))
		var pt := UiKit.icon("page")
		if pt:
			draw_texture_rect(pt, Rect2(Vector2(size.x - 40 * s - w5 - 30 * s, 64 * s), Vector2(22, 22) * s), false, Color(1, 1, 1, 0.65))
	# messages
	if message != "":
		var fs6 := int(24 * s)
		var w6 := _text_w(fr, message, fs6)
		var a6 := clampf(message_t / 0.4, 0.0, 1.0)
		var c6 := Vector2(size.x / 2, size.y * 0.7)
		draw_style_box(UiKit.box(Color(0, 0, 0, 0.5 * a6), 22), Rect2(c6.x - w6 / 2 - 22 * s, c6.y - 30 * s, w6 + 44 * s, 46 * s))
		draw_string(fr, Vector2(c6.x - w6 / 2, c6.y + 1 * s), message, HORIZONTAL_ALIGNMENT_LEFT, -1, fs6, Color(1, 1, 1, 0.95 * a6))


func refresh() -> void:
	queue_redraw()
