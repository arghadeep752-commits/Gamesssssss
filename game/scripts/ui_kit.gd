class_name UiKit
extends RefCounted
## The game's look: fonts, colours and the few widgets every screen uses.
## Morning Breeze (Szymon Furjan, SIL Open Font License) for all text, Baby Doll for the game's name.

const BG := Color(0.02, 0.022, 0.03)
const TEXT := Color(0.93, 0.92, 0.9)
const MUTED := Color(0.62, 0.62, 0.64)
const FAINT := Color(1, 1, 1, 0.14)
const RED := Color(0.78, 0.07, 0.06)
const RED_DIM := Color(0.5, 0.03, 0.03)
const PANEL := Color(0.05, 0.055, 0.07, 0.78)
const ICON_DIR := "res://game/ui/icons/"

static var f_regular: Font
static var f_bold: Font
static var f_light: Font
static var f_logo: Font
static var _icons := {}
static var _dot_tex: ImageTexture


static func setup() -> void:
	var fallback: Font = _load_font("res://assets/downloaded/fonts/Oswald.ttf", ThemeDB.fallback_font)
	f_regular = _load_font("res://game/fonts/morning_breeze.otf", fallback, fallback)
	f_bold = _load_font("res://game/fonts/morning_breeze_bold.otf", f_regular, fallback)
	f_light = _load_font("res://game/fonts/morning_breeze_light.otf", f_regular, fallback)
	f_logo = _load_font("res://game/fonts/baby_doll.ttf", _load_font("res://assets/downloaded/fonts/Creepster-Regular.ttf", f_bold), fallback)


static func _load_font(path: String, if_missing: Font, fallback: Font = null) -> Font:
	if not ResourceLoader.exists(path):
		return if_missing
	var f: Font = load(path)
	if f is FontFile and fallback != null and fallback != f:
		(f as FontFile).fallbacks = [fallback]
	return f


static var _spaced := {}


static func spaced(f: Font, spacing: int) -> Font:
	var k := "%d:%d" % [f.get_instance_id(), spacing]
	if not _spaced.has(k):
		var v := FontVariation.new()
		v.base_font = f
		v.spacing_glyph = spacing
		_spaced[k] = v
	return _spaced[k]


static func icon(n: String) -> Texture2D:
	if not _icons.has(n):
		var p := ICON_DIR + n + ".png"
		_icons[n] = load(p) if ResourceLoader.exists(p) else null
	return _icons[n]


static func dot_tex() -> ImageTexture:
	if _dot_tex == null:
		var r := 15
		var img := Image.create(r * 2, r * 2, false, Image.FORMAT_RGBA8)
		for x in r * 2:
			for y in r * 2:
				var d := Vector2(x - r + 0.5, y - r + 0.5).length()
				img.set_pixel(x, y, Color(1, 1, 1, clampf(r - 0.5 - d, 0.0, 1.0)))
		_dot_tex = ImageTexture.create_from_image(img)
	return _dot_tex


static func label(t: String, f: Font, size: int, c: Color = TEXT, align := HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = t
	l.add_theme_font_override("font", f)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	l.horizontal_alignment = align
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


static func box(c: Color, radius := 14, border := Color(0, 0, 0, 0), bw := 0) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = c
	sb.set_corner_radius_all(radius)
	if bw > 0:
		sb.border_color = border
		sb.set_border_width_all(bw)
	sb.anti_aliasing = true
	return sb


static func flat_button(t: String, f: Font, size: int, c: Color = TEXT) -> Button:
	## text-only button; it brightens when pressed
	var b := Button.new()
	b.text = t
	b.flat = true
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_override("font", f)
	b.add_theme_font_size_override("font_size", size)
	b.add_theme_color_override("font_color", c)
	b.add_theme_color_override("font_hover_color", Color(1, 1, 1))
	b.add_theme_color_override("font_pressed_color", RED.lightened(0.2))
	b.add_theme_color_override("font_hover_pressed_color", RED.lightened(0.2))
	b.add_theme_color_override("font_focus_color", c)
	var empty := StyleBoxEmpty.new()
	for k in ["normal", "hover", "pressed", "focus", "hover_pressed"]:
		b.add_theme_stylebox_override(k, empty)
	return b


static func pill_button(t: String, size: int, filled := false) -> Button:
	## rounded glass button (filled: white with dark text, for the main action on a screen)
	var b := Button.new()
	b.text = t
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", f_bold)
	b.add_theme_font_size_override("font_size", size)
	var fg := Color(0.06, 0.06, 0.07) if filled else TEXT
	for k in ["font_color", "font_hover_color", "font_focus_color"]:
		b.add_theme_color_override(k, fg)
	b.add_theme_color_override("font_pressed_color", fg.darkened(0.2) if filled else Color(1, 1, 1))
	b.add_theme_color_override("font_hover_pressed_color", fg.darkened(0.2) if filled else Color(1, 1, 1))
	var normal := box(Color(0.94, 0.93, 0.9) if filled else Color(1, 1, 1, 0.06), 40, Color(1, 1, 1, 0.22), 0 if filled else 2)
	var pressed := box(Color(0.8, 0.79, 0.76) if filled else Color(1, 1, 1, 0.16), 40, Color(1, 1, 1, 0.4), 0 if filled else 2)
	for sb in [normal, pressed]:
		sb.content_margin_left = 34
		sb.content_margin_right = 34
		sb.content_margin_top = 10
		sb.content_margin_bottom = 12
	for k in ["normal", "hover", "focus"]:
		b.add_theme_stylebox_override(k, normal)
	b.add_theme_stylebox_override("pressed", pressed)
	b.add_theme_stylebox_override("hover_pressed", pressed)
	return b


static func slider(v: float, lo: float, hi: float, step: float, width: float) -> HSlider:
	var s := HSlider.new()
	s.min_value = lo
	s.max_value = hi
	s.step = step
	s.value = v
	s.focus_mode = Control.FOCUS_NONE
	s.custom_minimum_size = Vector2(width, 44)
	s.add_theme_icon_override("grabber", dot_tex())
	s.add_theme_icon_override("grabber_highlight", dot_tex())
	var track := box(Color(1, 1, 1, 0.16), 3)
	track.content_margin_top = 3
	track.content_margin_bottom = 3
	var fill := box(Color(0.93, 0.92, 0.9, 0.9), 3)
	fill.content_margin_top = 3
	fill.content_margin_bottom = 3
	s.add_theme_stylebox_override("slider", track)
	s.add_theme_stylebox_override("grabber_area", fill)
	s.add_theme_stylebox_override("grabber_area_highlight", fill)
	return s


static func hgradient(left: Color, right: Color) -> TextureRect:
	var g := Gradient.new()
	g.set_color(0, left)
	g.set_color(1, right)
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.width = 256
	gt.height = 8
	var tr := TextureRect.new()
	tr.texture = gt
	tr.stretch_mode = TextureRect.STRETCH_SCALE
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return tr


static func vgradient(top: Color, bottom: Color) -> TextureRect:
	var tr := hgradient(top, bottom)
	var gt: GradientTexture2D = tr.texture
	gt.fill_from = Vector2(0, 0)
	gt.fill_to = Vector2(0, 1)
	gt.width = 8
	gt.height = 256
	return tr


class Toggle extends Control:
	## a small on/off switch
	signal toggled(on: bool)
	var on := false

	func _init(v: bool) -> void:
		on = v
		custom_minimum_size = Vector2(72, 40)
		mouse_filter = Control.MOUSE_FILTER_STOP

	func _gui_input(e: InputEvent) -> void:
		if (e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT) or (e is InputEventScreenTouch and e.pressed):
			on = not on
			toggled.emit(on)
			queue_redraw()
			accept_event()

	func _draw() -> void:
		var h := 36.0
		var r := Rect2(Vector2(0, (size.y - h) / 2), Vector2(68, h))
		var sb := UiKit.box(Color(0.93, 0.92, 0.9, 0.95) if on else Color(1, 1, 1, 0.12), int(h / 2), Color(1, 1, 1, 0.25), 0 if on else 2)
		draw_style_box(sb, r)
		var kx := r.position.x + (r.size.x - h / 2 - 2 if on else h / 2 + 2)
		draw_circle(Vector2(kx, r.get_center().y), h / 2 - 5, Color(0.07, 0.07, 0.08) if on else Color(0.9, 0.9, 0.9))


class Segmented extends HBoxContainer:
	## one choice out of a few (graphics quality)
	signal chosen(i: int)
	var buttons: Array = []
	var index := 0

	func _init(opts: Array, i: int, font_size: int) -> void:
		index = i
		add_theme_constant_override("separation", 6)
		for k in opts.size():
			var b := Button.new()
			b.text = opts[k]
			b.focus_mode = Control.FOCUS_NONE
			b.custom_minimum_size = Vector2(118, 46)
			b.add_theme_font_override("font", UiKit.f_bold)
			b.add_theme_font_size_override("font_size", font_size)
			b.pressed.connect(_pick.bind(k))
			add_child(b)
			buttons.append(b)
		_style()

	func _pick(k: int) -> void:
		index = k
		_style()
		chosen.emit(k)

	func _style() -> void:
		for k in buttons.size():
			var b: Button = buttons[k]
			var sel := k == index
			var sb := UiKit.box(Color(0.93, 0.92, 0.9, 0.95) if sel else Color(1, 1, 1, 0.06), 23, Color(1, 1, 1, 0.22), 0 if sel else 2)
			for st in ["normal", "hover", "pressed", "focus", "hover_pressed"]:
				b.add_theme_stylebox_override(st, sb)
			var fc := Color(0.07, 0.07, 0.08) if sel else UiKit.TEXT
			for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
				b.add_theme_color_override(c, fc)
