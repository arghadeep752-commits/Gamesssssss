class_name Menus
extends Control
## Every screen outside play: the main menu over the live 3D school, difficulty, settings, credits, pause,
## the end screens and the diary-page reader. Minimal and modern: thin lines, soft glass, Morning Breeze text.

signal play(mode: int)
signal resume
signal to_menu
signal retry
signal page_closed
signal changed(key: String)

const VERSION := "v2.0"
const MODES := [
	["Easy", 1, "Moulika ma'am walks slowly and hears less. For your first night."],
	["Normal", 2, "The way it is meant to be played."],
	["Hard", 3, "She is quicker, hears everything and sees further in the dark."],
]

var settings: Dictionary          # shared with the game (main.gd keeps and saves it)
var audio: GameAudio
var screen: Control
var paused_from_game := false


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	process_mode = Node.PROCESS_MODE_ALWAYS


func clear() -> void:
	for c in get_children():
		c.queue_free()
	screen = null


func _new_screen(dim := 0.0) -> Control:
	clear()
	screen = Control.new()
	screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(screen)
	if dim > 0.0:
		var r := ColorRect.new()
		r.color = Color(0, 0, 0, dim)
		r.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		r.mouse_filter = Control.MOUSE_FILTER_STOP
		screen.add_child(r)
	screen.modulate.a = 0.0
	create_tween().tween_property(screen, "modulate:a", 1.0, 0.45)
	return screen


func _tap() -> void:
	if audio:
		audio.play("sfx_ui" if audio.has("sfx_ui") else "pickup", -14.0, 1.5)


func _at(c: Control, x: float, y: float, w := 0.0, h := 0.0) -> Control:
	c.position = Vector2(x, y)
	if w > 0.0 or h > 0.0:
		c.size = Vector2(w, h)
	return c


func _back_button(parent: Control, cb: Callable) -> void:
	var b := UiKit.flat_button("  Back", UiKit.f_bold, 26)
	b.icon = UiKit.icon("back")
	b.expand_icon = true
	b.add_theme_constant_override("icon_max_width", 26)
	b.position = Vector2(52, 38)
	b.size = Vector2(170, 56)
	b.pressed.connect(func():
		_tap()
		cb.call())
	parent.add_child(b)


func _menu_item(parent: VBoxContainer, t: String, size: int, cb: Callable) -> void:
	## left-aligned text button; a red bar slides in beside it when pressed
	var row := Control.new()
	row.custom_minimum_size = Vector2(420, size * 1.75)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bar := ColorRect.new()
	bar.color = UiKit.RED
	bar.position = Vector2(0, size * 0.55)
	bar.size = Vector2(3, size * 0.75)
	bar.modulate.a = 0.0
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(bar)
	var b := UiKit.flat_button(t, UiKit.f_bold, size)
	b.position = Vector2(0, 0)
	b.size = Vector2(420, size * 1.75)
	b.button_down.connect(func():
		bar.modulate.a = 1.0
		create_tween().tween_property(b, "position:x", 18.0, 0.12))
	b.button_up.connect(func():
		create_tween().tween_property(bar, "modulate:a", 0.0, 0.25)
		create_tween().tween_property(b, "position:x", 0.0, 0.2))
	b.pressed.connect(func():
		_tap()
		cb.call())
	row.add_child(b)
	parent.add_child(row)


# ============================================================================================== main menu
func show_main() -> void:
	var s := _new_screen()
	var g := UiKit.hgradient(Color(0, 0, 0, 0.92), Color(0, 0, 0, 0.0))
	g.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	g.anchor_right = 0.62
	s.add_child(g)
	var gb := UiKit.vgradient(Color(0, 0, 0, 0.0), Color(0, 0, 0, 0.75))
	gb.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	gb.offset_top = -220
	s.add_child(gb)
	var title := UiKit.label("MOULIKA", UiKit.f_logo, 124, Color(0.76, 0.05, 0.04))
	title.add_theme_color_override("font_shadow_color", Color(0.6, 0.0, 0.0, 0.35))
	title.add_theme_constant_override("shadow_outline_size", 26)
	title.add_theme_constant_override("shadow_offset_x", 0)
	title.add_theme_constant_override("shadow_offset_y", 0)
	s.add_child(_at(title, 104, 70, 760, 170))
	s.add_child(_at(UiKit.label("THE INDIAN HORROR GAME", UiKit.spaced(UiKit.f_light, 7), 21, UiKit.MUTED), 112, 236, 700, 34))
	var line := ColorRect.new()
	line.color = UiKit.RED
	s.add_child(_at(line, 113, 292, 52, 3))
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 0)
	col.position = Vector2(110, 318)
	_menu_item(col, "Play", 44, show_modes)
	_menu_item(col, "Settings", 32, show_settings.bind(false))
	_menu_item(col, "Credits", 32, show_credits)
	s.add_child(col)
	var by := UiKit.label("A game by Arghadeep Das", UiKit.f_light, 20, Color(1, 1, 1, 0.6))
	by.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	by.offset_left = 112
	by.offset_top = -74
	by.offset_bottom = -40
	by.offset_right = 600
	s.add_child(by)
	var hp := HBoxContainer.new()
	hp.add_theme_constant_override("separation", 12)
	var ic := TextureRect.new()
	ic.texture = UiKit.icon("headphones")
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.custom_minimum_size = Vector2(24, 24)
	ic.modulate = Color(1, 1, 1, 0.55)
	hp.add_child(ic)
	hp.add_child(UiKit.label("Best with headphones      " + VERSION, UiKit.f_light, 18, Color(1, 1, 1, 0.5)))
	hp.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	hp.offset_left = -420
	hp.offset_top = -74
	hp.offset_right = -48
	hp.offset_bottom = -40
	hp.alignment = BoxContainer.ALIGNMENT_END
	s.add_child(hp)


# ============================================================================================== difficulty
func show_modes() -> void:
	var s := _new_screen(0.55)
	_back_button(s, show_main)
	var t := UiKit.label("Choose difficulty", UiKit.f_bold, 44, UiKit.TEXT, HORIZONTAL_ALIGNMENT_CENTER)
	t.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	t.offset_top = 70
	t.offset_bottom = 140
	s.add_child(t)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 30)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	row.offset_left = -560
	row.offset_right = 560
	row.offset_top = -120
	row.offset_bottom = 210
	for i in 3:
		row.add_child(_mode_card(i))
	s.add_child(row)


func _mode_card(i: int) -> Button:
	var m: Array = MODES[i]
	var b := Button.new()
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = Vector2(330, 270)
	var normal := UiKit.box(Color(0.05, 0.055, 0.07, 0.82), 24, Color(1, 1, 1, 0.16), 2)
	var pressed := UiKit.box(Color(0.12, 0.12, 0.14, 0.9), 24, Color(0.9, 0.3, 0.25, 0.8), 2)
	for k in ["normal", "hover", "focus"]:
		b.add_theme_stylebox_override(k, normal)
	b.add_theme_stylebox_override("pressed", pressed)
	b.add_theme_stylebox_override("hover_pressed", pressed)
	var v := VBoxContainer.new()
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.position = Vector2(30, 30)
	v.size = Vector2(270, 240)
	v.add_theme_constant_override("separation", 14)
	var dots := HBoxContainer.new()
	dots.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dots.add_theme_constant_override("separation", 8)
	for k in 3:
		var d := ColorRect.new()
		d.custom_minimum_size = Vector2(26, 5)
		d.color = UiKit.RED if k < m[1] else Color(1, 1, 1, 0.15)
		d.mouse_filter = Control.MOUSE_FILTER_IGNORE
		dots.add_child(d)
	v.add_child(dots)
	v.add_child(UiKit.label(m[0], UiKit.f_bold, 42))
	var desc := UiKit.label(m[2], UiKit.f_regular, 23, UiKit.MUTED)
	desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	desc.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	desc.custom_minimum_size = Vector2(270, 120)
	v.add_child(desc)
	b.add_child(v)
	b.pressed.connect(func():
		_tap()
		play.emit(i))
	return b


# ============================================================================================== settings
func show_settings(from_pause: bool) -> void:
	paused_from_game = from_pause
	var s := _new_screen(0.7 if from_pause else 0.6)
	_back_button(s, show_pause_again if from_pause else show_main)
	var t := UiKit.label("Settings", UiKit.f_bold, 44, UiKit.TEXT, HORIZONTAL_ALIGNMENT_CENTER)
	t.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	t.offset_top = 40
	t.offset_bottom = 110
	s.add_child(t)
	var sc := ScrollContainer.new()
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sc.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	sc.offset_left = -430
	sc.offset_right = 430
	sc.offset_top = 112
	sc.offset_bottom = 712
	var v := VBoxContainer.new()
	v.custom_minimum_size = Vector2(860, 0)
	v.add_theme_constant_override("separation", 4)
	sc.add_child(v)
	s.add_child(sc)
	_section(v, "CONTROLS")
	var sens := UiKit.slider(float(settings["sensitivity"]), 0.3, 2.5, 0.05, 330)
	var sens_val := UiKit.label("%.2f" % settings["sensitivity"], UiKit.f_regular, 22, UiKit.MUTED, HORIZONTAL_ALIGNMENT_RIGHT)
	sens_val.custom_minimum_size = Vector2(64, 0)
	sens.value_changed.connect(func(x):
		settings["sensitivity"] = x
		sens_val.text = "%.2f" % x
		changed.emit("sensitivity"))
	_row(v, "Look sensitivity", [sens, sens_val])
	var fj := UiKit.Toggle.new(bool(settings["floating_joystick"]))
	fj.toggled.connect(func(on):
		settings["floating_joystick"] = on
		changed.emit("floating_joystick"))
	_row(v, "Joystick follows your thumb", [fj])
	_section(v, "GRAPHICS")
	var q := UiKit.Segmented.new(["Low", "Medium", "High"], int(settings["quality"]), 22)
	q.chosen.connect(func(i):
		_tap()
		settings["quality"] = i
		changed.emit("quality"))
	_row(v, "Quality", [q])
	_section(v, "SOUND")
	for k in [["music", "Music"], ["sfx", "Effects"], ["voice", "Voices"]]:
		var sl := UiKit.slider(float(settings[k[0]]), 0.0, 1.0, 0.05, 330)
		var key: String = k[0]
		sl.value_changed.connect(func(x):
			settings[key] = x
			changed.emit(key))
		_row(v, k[1], [sl])
	var st := UiKit.Toggle.new(bool(settings["subtitles"]))
	st.toggled.connect(func(on):
		settings["subtitles"] = on
		changed.emit("subtitles"))
	_row(v, "Subtitles", [st])


func _section(v: VBoxContainer, t: String) -> void:
	var c := VBoxContainer.new()
	c.add_theme_constant_override("separation", 6)
	var sp := Control.new()
	sp.custom_minimum_size = Vector2(0, 6)
	c.add_child(sp)
	c.add_child(UiKit.label(t, UiKit.spaced(UiKit.f_light, 4), 17, UiKit.MUTED))
	var ln := ColorRect.new()
	ln.color = Color(1, 1, 1, 0.12)
	ln.custom_minimum_size = Vector2(0, 1)
	c.add_child(ln)
	v.add_child(c)


func _row(v: VBoxContainer, t: String, ctrls: Array) -> void:
	var h := HBoxContainer.new()
	h.custom_minimum_size = Vector2(0, 54)
	h.add_theme_constant_override("separation", 14)
	var l := UiKit.label(t, UiKit.f_regular, 26)
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(l)
	for c in ctrls:
		c.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		h.add_child(c)
	v.add_child(h)


# ============================================================================================== credits
func show_credits() -> void:
	var s := _new_screen(0.72)
	_back_button(s, show_main)
	var sc := ScrollContainer.new()
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sc.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	sc.offset_left = -520
	sc.offset_right = 520
	sc.offset_top = 40
	sc.offset_bottom = 700
	var v := VBoxContainer.new()
	v.custom_minimum_size = Vector2(1040, 0)
	v.add_theme_constant_override("separation", 6)
	sc.add_child(v)
	s.add_child(sc)
	var add := func(t: String, f: Font, size: int, c: Color, gap := 0):
		if gap > 0:
			var sp := Control.new()
			sp.custom_minimum_size = Vector2(0, gap)
			v.add_child(sp)
		var l := UiKit.label(t, f, size, c, HORIZONTAL_ALIGNMENT_CENTER)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.custom_minimum_size = Vector2(1040, 0)
		v.add_child(l)
	add.call("MOULIKA", UiKit.f_logo, 76, Color(0.76, 0.05, 0.04), 30)
	add.call("THE INDIAN HORROR GAME", UiKit.spaced(UiKit.f_light, 6), 18, UiKit.MUTED)
	add.call("A game by", UiKit.f_light, 22, UiKit.MUTED, 40)
	add.call("Arghadeep Das", UiKit.f_bold, 40, UiKit.TEXT)
	for pair in [["Characters, furniture and props", "Hyper3D Rodin"],
				 ["Hindi voices, sound effects and chase music", "ElevenLabs"],
				 ["School building", "Built in Blender for this game"],
				 ["Photo textures", "Poly Haven and ambientCG (CC0)"],
				 ["Recorded sounds and music", "Openverse and Wikimedia Commons contributors (see CREDITS.md)"],
				 ["Fonts", "Morning Breeze by Szymon Furjan (SIL Open Font License)\nBaby Doll (the game's name)"],
				 ["Engine", "Godot Engine (MIT License)\nCopyright (c) 2014-present Godot Engine contributors,\n(c) 2007-2014 Juan Linietsky, Ariel Manzur"]]:
		add.call(pair[0], UiKit.spaced(UiKit.f_light, 2), 18, UiKit.MUTED, 34)
		add.call(pair[1], UiKit.f_regular, 26, UiKit.TEXT)
	add.call("Thank you for playing.", UiKit.f_light, 24, UiKit.MUTED, 50)
	add.call("", UiKit.f_light, 20, UiKit.MUTED, 60)
	# drift slowly upwards on its own; a finger can still scroll it
	var tw := sc.create_tween()
	tw.tween_interval(1.5)
	tw.tween_property(sc, "scroll_vertical", 900, 40.0)


# ============================================================================================== pause
var _pause_info := {}


func show_pause(objective: String, pages: int, total: int) -> void:
	_pause_info = {"objective": objective, "pages": pages, "total": total}
	show_pause_again()


func show_pause_again() -> void:
	paused_from_game = true
	var s := _new_screen(0.72)
	var g := UiKit.hgradient(Color(0, 0, 0, 0.6), Color(0, 0, 0, 0.0))
	g.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	g.anchor_right = 0.6
	g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	s.add_child(g)
	s.add_child(_at(UiKit.label("Paused", UiKit.f_bold, 56), 110, 80, 600, 80))
	var line := ColorRect.new()
	line.color = UiKit.RED
	s.add_child(_at(line, 113, 168, 52, 3))
	s.add_child(_at(UiKit.label("OBJECTIVE", UiKit.spaced(UiKit.f_light, 4), 16, UiKit.MUTED), 112, 196, 600, 26))
	var ob := UiKit.label(String(_pause_info.get("objective", "")), UiKit.f_regular, 26)
	ob.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ob.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	s.add_child(_at(ob, 112, 224, 640, 80))
	s.add_child(_at(UiKit.label("Diary pages   %d / %d" % [_pause_info.get("pages", 0), _pause_info.get("total", 5)], UiKit.f_regular, 22, UiKit.MUTED), 112, 300, 600, 34))
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 16)
	col.position = Vector2(110, 372)
	for b in [["Resume", true, func(): resume.emit()], ["Settings", false, func(): show_settings(true)], ["Main menu", false, func(): to_menu.emit()]]:
		var btn := UiKit.pill_button(b[0], 26, b[1])
		btn.custom_minimum_size = Vector2(300, 0)
		var cb: Callable = b[2]
		btn.pressed.connect(func():
			_tap()
			cb.call())
		col.add_child(btn)
	s.add_child(col)


# ============================================================================================== end screens
func show_end(won: bool, stats: String) -> void:
	var s := _new_screen(0.0)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.0)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	s.add_child(dim)
	create_tween().tween_property(dim, "color:a", 0.78, 1.2)
	var title := UiKit.label("You escaped" if won else "Game over", UiKit.f_bold if won else UiKit.f_logo, 84 if won else 96,
		UiKit.TEXT if won else Color(0.78, 0.06, 0.05), HORIZONTAL_ALIGNMENT_CENTER)
	title.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 150
	title.offset_bottom = 270
	s.add_child(title)
	var sub := UiKit.label("A game by Arghadeep Das" if won else "No one leaves Moulika ma'am's school.", UiKit.f_light, 26, UiKit.MUTED, HORIZONTAL_ALIGNMENT_CENTER)
	sub.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	sub.offset_top = 278
	sub.offset_bottom = 320
	s.add_child(sub)
	var st := UiKit.label(stats, UiKit.spaced(UiKit.f_regular, 2), 22, Color(1, 1, 1, 0.75), HORIZONTAL_ALIGNMENT_CENTER)
	st.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	st.offset_top = 352
	st.offset_bottom = 392
	s.add_child(st)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 22)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	row.offset_top = 450
	row.offset_bottom = 520
	var again := UiKit.pill_button("Play again" if won else "Try again", 28, true)
	again.pressed.connect(func():
		_tap()
		retry.emit())
	var menu_b := UiKit.pill_button("Main menu", 28, false)
	menu_b.pressed.connect(func():
		_tap()
		to_menu.emit())
	row.add_child(again)
	row.add_child(menu_b)
	s.add_child(row)


# ============================================================================================== a diary page
func show_page(index: int, total: int, date: String, text: String) -> void:
	var s := _new_screen(0.75)
	var paper := PanelContainer.new()
	var sb := UiKit.box(Color(0.87, 0.83, 0.72), 10)
	sb.content_margin_left = 60
	sb.content_margin_right = 60
	sb.content_margin_top = 44
	sb.content_margin_bottom = 44
	sb.shadow_color = Color(0, 0, 0, 0.6)
	sb.shadow_size = 24
	paper.add_theme_stylebox_override("panel", sb)
	paper.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	paper.offset_left = -440
	paper.offset_right = 320
	paper.offset_top = -250
	paper.offset_bottom = 170
	paper.rotation = deg_to_rad(-1.2)
	paper.pivot_offset = Vector2(380, 250)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	v.add_child(UiKit.label("Page %d of %d      %s" % [index + 1, total, date], UiKit.f_light, 20, Color(0.3, 0.25, 0.2)))
	var body := UiKit.label(text, UiKit.f_regular, 35, Color(0.12, 0.12, 0.22))
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	body.custom_minimum_size = Vector2(640, 250)
	v.add_child(body)
	paper.add_child(v)
	s.add_child(paper)
	var close := UiKit.pill_button("Close", 26, true)
	close.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	close.offset_left = 370
	close.offset_right = 550
	close.offset_top = 110
	close.offset_bottom = 170
	close.pressed.connect(func():
		_tap()
		page_closed.emit())
	s.add_child(close)


# ============================================================================================== loading
func show_loading(t: String) -> void:
	var s := _new_screen(1.0)
	var l := UiKit.label(t, UiKit.spaced(UiKit.f_light, 5), 22, UiKit.MUTED, HORIZONTAL_ALIGNMENT_CENTER)
	l.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	l.offset_left = -300
	l.offset_right = 300
	l.offset_top = 40
	l.offset_bottom = 80
	s.add_child(l)
	var bar_bg := ColorRect.new()
	bar_bg.color = Color(1, 1, 1, 0.1)
	bar_bg.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	bar_bg.offset_left = -120
	bar_bg.offset_right = 120
	bar_bg.offset_top = 0
	bar_bg.offset_bottom = 2
	s.add_child(bar_bg)
	var bar := ColorRect.new()
	bar.color = Color(1, 1, 1, 0.8)
	bar.position = Vector2(0, 0)
	bar.size = Vector2(60, 2)
	bar_bg.add_child(bar)
	var tw := bar.create_tween().set_loops()
	tw.tween_property(bar, "position:x", 180.0, 0.9).set_trans(Tween.TRANS_SINE)
	tw.tween_property(bar, "position:x", 0.0, 0.9).set_trans(Tween.TRANS_SINE)
