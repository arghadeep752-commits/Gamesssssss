extends Node
## MOULIKA - The Indian Horror Game.  A game by Arghadeep Das.
## Splash -> main menu over the live school at night -> difficulty -> intro cutscene -> three nights to escape
## Moulika ma'am's school -> caught / game over / escape cutscenes. Hindi voice-overs (ElevenLabs) with English
## subtitles; the girl you play is seen in the cutscenes.

enum { S_BOOT, S_MENU, S_PLAY, S_CUT, S_PAUSE, S_READ, S_END }

const SETTINGS_FILE := "user://settings.cfg"
const PAGES := [
	["15 July 1998", "The new teacher, Moulika ma'am, says no one leaves her class until the lesson is learnt. Today we stayed until it was dark."],
	["2 August 1998", "She locks the gate after the last bell and counts us twice. Today she counted one more child than we are."],
	["19 August 1998", "Priya did not come back from detention. Ma'am says she is still in class. Her bag is still on the bench."],
	["3 September 1998", "Ma'am hears everything. Walk softly. Never run in the corridor. Never let a door slam. Never shine a light in her face."],
	["Undated", "If you find the key, do not stop and do not look back. She cannot cross the main door. She can only call your name."],
]
const ITEM_ICON := {"hammer": "hammer", "main_key": "key", "office_key": "key", "store_key": "key"}
const ITEM_LINE := {"hammer": "g_hammer", "main_key": "g_mainkey", "office_key": "g_officekey", "store_key": "g_storekey"}

var state := S_BOOT
var mode := 1
var day := 1
var settings := {"sensitivity": 1.0, "floating_joystick": true, "quality": 1, "music": 0.8, "sfx": 1.0, "voice": 1.0, "subtitles": true}
var held := ""
var hide_ref = null
var skip := false
var busy := false
var amb_t := 18.0
var said := {}
var pages_found := 0
var play_time := 0.0
var first_seen := false
var spot_line_t := 0.0
var chase_t := 0.0
var hide_said := false
var menu_t := 0.0
var shots_dir := ""
var test_mode := false
var cut_arg := ""

var world: Node3D
var level: Level
var player: Player
var ragini: Ragini
var girl: Girl
var audio: GameAudio
var voice: VoiceOver
var cut_cam: Camera3D
var env: WorldEnvironment
var dust: CPUParticles3D
var fx: ScreenFx
var noise := FastNoiseLite.new()

var ui: CanvasLayer
var hud: Hud
var menus: Menus
var fade: ColorRect
var flash: ColorRect
var big: Label
var sub: Label
var skip_btn: Button
var _preloaded: Array = []
var _menu_lamp := {}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shots="):
			shots_dir = a.substr(8)
		elif a == "--playtest":
			test_mode = true
		elif a.begins_with("--cut="):
			cut_arg = a.substr(6)
	_load_settings()
	UiKit.setup()
	GameAudio.make_buses()
	noise.frequency = 0.9
	audio = GameAudio.new()
	add_child(audio)
	voice = VoiceOver.new()
	add_child(voice)
	fx = ScreenFx.new()
	add_child(fx)
	ui = CanvasLayer.new()
	ui.layer = 10
	add_child(ui)
	hud = Hud.new()
	hud.visible = false
	ui.add_child(hud)
	hud.interact.connect(_interact)
	hud.drop.connect(_drop)
	hud.crouch.connect(_crouch)
	hud.pause.connect(_pause)
	hud.torch.connect(_toggle_torch)
	fade = _rect(Color(0, 0, 0, 1))
	flash = _rect(Color(0.6, 0, 0, 0))
	menus = Menus.new()
	menus.settings = settings
	menus.audio = audio
	ui.add_child(menus)
	menus.play.connect(_start_game)
	menus.resume.connect(_resume)
	menus.to_menu.connect(_quit_to_menu)
	menus.retry.connect(func(): _start_game(mode))
	menus.page_closed.connect(_close_page)
	menus.changed.connect(_setting_changed)
	big = UiKit.label("", UiKit.f_bold, 92, UiKit.TEXT, HORIZONTAL_ALIGNMENT_CENTER)
	big.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	big.offset_bottom = -60
	ui.add_child(big)
	sub = UiKit.label("", UiKit.f_light, 30, UiKit.MUTED, HORIZONTAL_ALIGNMENT_CENTER)
	sub.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sub.offset_top = 110
	sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ui.add_child(sub)
	voice.make_subtitles(ui)
	_make_skip_button()
	_apply_all_settings()
	if shots_dir != "":
		_run_shots()
	elif test_mode:
		_run_test()
	elif OS.has_feature("autotest") or "--autotest" in OS.get_cmdline_user_args():
		_autotest()
	else:
		_boot()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		if state == S_PLAY and not test_mode and shots_dir == "":
			_pause()
	elif what == NOTIFICATION_WM_GO_BACK_REQUEST:
		match state:
			S_PLAY:
				_pause()
			S_PAUSE:
				if menus.paused_from_game and menus.screen != null and menus.screen.get_child_count() > 0:
					_resume()
			S_MENU:
				if not busy:
					menus.show_main()
			S_CUT:
				if skip_btn.visible:
					_on_skip()
			S_READ:
				_close_page()
			S_END:
				_quit_to_menu()


func _rect(c: Color) -> ColorRect:
	var r := ColorRect.new()
	r.color = c
	r.set_anchors_preset(Control.PRESET_FULL_RECT)
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(r)
	return r


# ============================================================================================== settings
func _load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SETTINGS_FILE) == OK:
		for k in settings:
			settings[k] = cfg.get_value("game", k, settings[k])
		if not cfg.has_section_key("game", "quality") and cfg.has_section_key("game", "floating_joystick"):
			settings["floating_joystick"] = bool(cfg.get_value("game", "floating_joystick", true))


func _save_settings() -> void:
	var cfg := ConfigFile.new()
	for k in settings:
		cfg.set_value("game", k, settings[k])
	cfg.save(SETTINGS_FILE)


func _apply_all_settings() -> void:
	for k in settings:
		_apply(k)


func _setting_changed(k: String) -> void:
	_apply(k)
	_save_settings()


func _apply(k: String) -> void:
	match k:
		"sensitivity":
			if player:
				player.sensitivity = float(settings[k])
		"floating_joystick":
			hud.floating = bool(settings[k])
		"music":
			GameAudio.set_volume("Music", float(settings[k]))
		"sfx":
			GameAudio.set_volume("SFX", float(settings[k]))
		"voice":
			GameAudio.set_volume("Voice", float(settings[k]))
		"subtitles":
			voice.subtitles = bool(settings[k])
		"quality":
			_apply_quality()


func _apply_quality() -> void:
	var q := int(settings["quality"])
	var vp := get_viewport()
	vp.scaling_3d_scale = [0.72, 0.86, 1.0][q]
	vp.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_DISABLED, Viewport.MSAA_2X][q]
	RenderingServer.global_shader_parameter_set("fx_detail", 0.0 if q == 0 else 1.0)
	fx.set_quality(q)
	if level:
		level.set_effects(q > 0)
	if dust:
		dust.visible = q > 0
	if env:
		env.environment.glow_enabled = q == 2


# ============================================================================================== boot
func _boot() -> void:
	state = S_BOOT
	fade.color.a = 1.0
	for p in ["res://assets/models/school.glb", Ragini.MODEL, Girl.MODEL]:
		if ResourceLoader.exists(p):
			ResourceLoader.load_threaded_request(p)
	var a := UiKit.label("ARGHADEEP DAS", UiKit.spaced(UiKit.f_bold, 12), 40, UiKit.TEXT, HORIZONTAL_ALIGNMENT_CENTER)
	var b := UiKit.label("presents", UiKit.f_light, 24, UiKit.MUTED, HORIZONTAL_ALIGNMENT_CENTER)
	for l in [a, b]:
		l.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		l.modulate.a = 0.0
		ui.add_child(l)
	b.offset_top = 90
	var tw := create_tween()
	tw.tween_interval(0.4)
	tw.tween_property(a, "modulate:a", 1.0, 1.0)
	tw.parallel().tween_property(b, "modulate:a", 1.0, 1.4)
	tw.tween_interval(1.2)
	tw.tween_property(a, "modulate:a", 0.0, 0.8)
	tw.parallel().tween_property(b, "modulate:a", 0.0, 0.8)
	await tw.finished
	var hint := UiKit.label("Headphones recommended", UiKit.spaced(UiKit.f_light, 4), 22, UiKit.MUTED, HORIZONTAL_ALIGNMENT_CENTER)
	hint.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hint.modulate.a = 0.0
	ui.add_child(hint)
	create_tween().tween_property(hint, "modulate:a", 1.0, 0.6)
	# wait for the school and the characters, loading in the background
	var t := 0.0
	while t < 30.0:
		var done := true
		for p in ["res://assets/models/school.glb", Ragini.MODEL, Girl.MODEL]:
			if ResourceLoader.exists(p) and ResourceLoader.load_threaded_get_status(p) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
				done = false
		if done and t > 1.2:
			break
		await get_tree().process_frame
		t += get_process_delta_time()
	for p in ["res://assets/models/school.glb", Ragini.MODEL, Girl.MODEL]:
		if ResourceLoader.exists(p) and ResourceLoader.load_threaded_get_status(p) == ResourceLoader.THREAD_LOAD_LOADED:
			_preloaded.append(ResourceLoader.load_threaded_get(p))
	var tw2 := create_tween()
	tw2.tween_property(hint, "modulate:a", 0.0, 0.5)
	await tw2.finished
	for l in [a, b, hint]:
		l.queue_free()
	await _enter_menu()


# ============================================================================================== main menu over the live school
func _enter_menu() -> void:
	state = S_MENU
	get_tree().paused = false
	hud.visible = false
	big.text = ""
	sub.text = ""
	fx.cinema(false)
	fx.hiding(false)
	fx.danger = 0.0
	if world == null or player == null:
		if not _build_world():
			menus.show_loading("GAME FILES MISSING")
			return
	_menu_scene()
	audio.stop_all()
	audio.loop("menu_music", -9.0)
	audio.loop("night", -18.0)
	menus.show_main()
	_fade_to(0.0, 1.4)


func _menu_scene() -> void:
	player.frozen = true
	player.hidden = false
	player.torch_on = false
	ragini.freeze(true)
	ragini.visible = true
	ragini.global_position = Vector3(7.2, 0, -2.2)
	ragini.rotation.y = atan2(1.0, 0.0)              # facing down the veranda, towards the camera
	ragini.play("idle")
	if girl:
		girl.visible = false
	cut_cam.current = true
	cut_cam.fov = 52
	menu_t = 0.0
	_menu_lamp = level.lamp_near(ragini.global_position)
	if not _menu_lamp.is_empty():
		level.set_flicker(_menu_lamp, true)


func _menu_camera(dt: float) -> void:
	menu_t += dt
	var k := 0.5 - 0.5 * cos(menu_t * TAU / 48.0)       # a slow push in and out along the veranda
	var p := Vector3(-7.4, 1.38, -2.95).lerp(Vector3(-3.6, 1.36, -2.9), k)
	var hn := Vector3(noise.get_noise_2d(menu_t * 0.35, 0.0), noise.get_noise_2d(0.0, menu_t * 0.35), 0.0) * 0.05
	cut_cam.global_position = p + hn
	cut_cam.look_at(Vector3(8.0, 1.25, -1.95) + hn * 3.0)
	# she is only there while the bulb above her is lit
	if not _menu_lamp.is_empty():
		ragini.visible = _menu_lamp["on"] > 0.5
	if menu_t > 22.0 and not said.has("menu_whisper") and voice.has_audio("m_menu"):
		said["menu_whisper"] = true
		voice.say("m_menu", ragini.eyes(), -6.0)


# ============================================================================================== world
func _free_world() -> void:
	if world:
		world.queue_free()
	world = null
	level = null
	player = null
	ragini = null
	girl = null
	cut_cam = null
	env = null
	dust = null
	held = ""
	hide_ref = null


func _build_world() -> bool:
	_free_world()
	world = Node3D.new()
	world.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(world)
	env = WorldEnvironment.new()
	var e := Environment.new()
	var hdr := "res://assets/downloaded/sky/night.hdr"
	if ResourceLoader.exists(hdr):
		var sky := Sky.new()
		var pm := PanoramaSkyMaterial.new()
		pm.panorama = load(hdr)
		pm.energy_multiplier = 0.45
		sky.sky_material = pm
		e.sky = sky
		e.background_mode = Environment.BG_SKY
	else:
		e.background_mode = Environment.BG_COLOR
		e.background_color = Color(0.012, 0.016, 0.03)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.5, 0.55, 0.7)
	e.ambient_light_energy = 0.3
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	e.tonemap_exposure = 1.05
	e.fog_enabled = true
	e.fog_light_color = Color(0.016, 0.021, 0.034)
	e.fog_density = 0.022
	e.adjustment_enabled = true
	e.adjustment_contrast = 1.06
	e.adjustment_saturation = 0.9
	e.glow_intensity = 0.6
	e.glow_bloom = 0.04
	e.glow_hdr_threshold = 0.9
	env.environment = e
	world.add_child(env)
	level = Level.new()
	level.audio = audio
	level.effects = int(settings["quality"]) > 0
	world.add_child(level)
	if not level.build():
		return false
	level.build_pages(PAGES.size())
	player = Player.new()
	player.hud = hud
	player.audio = audio
	player.sensitivity = float(settings["sensitivity"])
	world.add_child(player)
	ragini = Ragini.new()
	ragini.level = level
	ragini.player = player
	ragini.audio = audio
	ragini.voice = voice
	ragini.setup(mode)
	world.add_child(ragini)
	ragini.build()
	ragini.caught.connect(_on_caught)
	ragini.spotted.connect(_on_spotted)
	level.noise.connect(ragini.hear)
	player.noise.connect(ragini.hear)
	girl = Girl.new()
	girl.audio = audio
	world.add_child(girl)
	if not girl.build():
		girl.queue_free()
		girl = null
	else:
		girl.visible = false
	cut_cam = Camera3D.new()
	cut_cam.fov = 55
	cut_cam.near = 0.05
	cut_cam.far = 150
	world.add_child(cut_cam)
	dust = level.make_dust()
	world.add_child(dust)
	_apply_quality()
	return true


func _place_start() -> void:
	var sp = level.meta["spawn"]["pos"]
	player.global_position = Vector3(sp[0], 0.05, sp[2])
	player.face(player.global_position + Vector3(-5, 0, 0))
	player.set_crouch(false)
	player.hidden = false
	player.frozen = false
	player.stamina = 1.0
	var pts: Array = level.meta["patrol"]
	var far = pts[0]
	var best := 0.0
	for p in pts:
		var d := Vector3(p[0], 0, p[2]).distance_to(player.global_position)
		if d > best:
			best = d
			far = p
	ragini.visible = true
	ragini.global_position = Vector3(far[0], 0, far[2])
	ragini.freeze(false)
	ragini._pick_patrol()


func _start_game(m: int) -> void:
	if busy:
		return
	busy = true
	mode = m
	day = 1
	said = {}
	pages_found = 0
	play_time = 0.0
	first_seen = false
	spot_line_t = 0.0
	menus.clear()
	await _fade_to(1.0, 0.6)
	audio.stop_all()
	menus.show_loading("LOADING")
	state = S_BOOT
	_free_world()                         # let the old world go completely before the new one is made
	await get_tree().process_frame
	await get_tree().process_frame
	var ok := _build_world()
	busy = false
	menus.clear()
	if not ok:
		menus.show_loading("GAME FILES MISSING")
		return
	audio.loop("night", -13.0)
	audio.loop("wind", -24.0)
	audio.loop("music_raga", -10.0)        # the intro plays over a real raga recording
	_place_start()
	await _intro()
	audio.fade_out("music_raga", 2.0)
	audio.loop("game_music" if audio.has("game_music") else "drone", -18.0)
	_begin_day()


func _begin_day() -> void:
	menus.clear()
	state = S_PLAY
	fx.cinema(false)
	player.cam.current = true
	player.frozen = false
	hud.day_text = "DAY %d" % day
	hud.pages = pages_found
	hud.pages_total = PAGES.size()
	hud.torch_on = player.torch_on
	hud.reset_touches()
	hud.visible = true
	_update_objective()
	big.text = ""
	sub.text = ""


# ============================================================================================== play
func _process(dt: float) -> void:
	if flash.color.a > 0.0:
		flash.color.a = maxf(0.0, flash.color.a - dt * 1.5)
	if state == S_MENU and cut_cam and player:
		_menu_camera(dt)
		return
	if state != S_PLAY or player == null:
		return
	play_time += dt
	spot_line_t -= dt
	var lab := ""
	var icon := "hand"
	var can := false
	var marks: Array = []
	if player.hidden:
		lab = "Leave"
		icon = "leave"
		can = true
	else:
		var t := level.target(player.head(), player.forward(), held)
		if not t.is_empty():
			lab = t["label"]
			icon = _icon_for(t)
			can = true
			_mark(marks, _use_point(t), true)
		_near_t -= dt
		if _near_t <= 0.0:
			_near_t = 0.12
			_near_items()
		for th in _near:
			if t.is_empty() or t["ref"] != th["ref"]:
				_mark(marks, th["c"], false)
	hud.marks = marks
	hud.label_text = lab
	hud.action_icon = icon
	hud.can_interact = can
	hud.holding = held != ""
	hud.held_name = String(level.items[held]["label"]) if held != "" else ""
	hud.held_icon = ITEM_ICON.get(held, "hand")
	hud.crouched = player.crouched
	hud.torch_on = player.torch_on
	hud.stamina = player.stamina
	if hide_ref != null:
		hide_ref["t"] = move_toward(hide_ref["t"], hide_ref["target"], dt * 3.0)
		level.set_hide_doors(hide_ref, hide_ref["t"])
	fx.hiding(player.hidden)
	_danger(dt)
	amb_t -= dt
	if amb_t <= 0.0:
		amb_t = randf_range(22.0, 45.0)
		var pick: String = ["dog_howl", "owl", "dog_howl", "laugh", "door_slam"][randi() % 5]
		var off := Vector3(randf_range(-1, 1), 0, randf_range(-1, 1)).normalized() * randf_range(12.0, 22.0)
		audio.play3d(pick, player.global_position + off + Vector3(0, 3, 0), -10.0 if pick != "laugh" else -14.0)


func _danger(dt: float) -> void:
	var d := ragini.global_position.distance_to(player.global_position)
	var near := clampf(1.0 - d / 12.0, 0.0, 1.0)
	var chasing := ragini.state == Ragini.CHASE
	var want := maxf(near * 0.7, 0.45 if chasing else 0.0)
	fx.danger = lerpf(fx.danger, want, 1.0 - exp(-dt * 3.0))
	player.danger = near
	audio.loop("heartbeat", lerpf(-40.0, -3.0, maxf(near, 0.6 if chasing else 0.0)) if (chasing or near > 0.2) else -60.0)
	# chase music while she is after you, and a little after
	if chasing:
		chase_t = 4.0
	else:
		chase_t -= dt
	var track := "music_chase" if audio.has("music_chase") else "drone"
	if chase_t > 0.0 and not audio.playing(track):
		audio.fade_in(track, -6.0 if track == "music_chase" else -8.0, 0.8)
	elif chase_t <= 0.0 and audio.playing(track) and track == "music_chase":
		audio.fade_out(track, 3.0)
	# whisper when hiding while she is near
	if player.hidden and d < 9.0 and not hide_said:
		hide_said = true
		_girl_says("g_hide", false)


func _icon_for(t: Dictionary) -> String:
	match t["kind"]:
		"item":
			return "hand"
		"page":
			return "page"
		"door":
			var d: Dictionary = t["ref"]
			if d["lock"] != null and d["lock"] != "":
				return "key" if held == d["lock"] else "lock"
			return "door" if d["open"] else "door_open"
		"hide":
			return "hide"
		"plank":
			return "hammer" if held == "hammer" else "hand"
		"maindoor":
			return "lock"
		"padlock":
			return "key" if held == "main_key" else "lock"
	return "hand"


func _update_objective() -> void:
	var o := ""
	if level.planks_left > 0:
		if held == "hammer":
			o = "Pull the planks off the main door  (%d left)" % level.planks_left
		elif said.has("g_nailed"):
			o = "Find something to pull the planks off the main door"
		else:
			o = "Find a way out of the school"
	elif held == "main_key":
		o = "Unlock the main door"
	else:
		o = "Find the main door key"
	hud.objective = o


func _girl_says(id: String, once := true) -> void:
	if once and said.has(id):
		return
	said[id] = true
	voice.say(id, null, 0.0, true)


var _near: Array = []
var _near_t := 0.0


func _mark(marks: Array, wp: Vector3, main: bool) -> void:
	if not player.cam.is_position_behind(wp):
		marks.append({"p": player.cam.unproject_position(wp), "main": main})


func _centre(n: Node3D) -> Vector3:
	## middle of a thing's meshes, for the highlight ring
	var box := AABB()
	var have := false
	var stack: Array = [n]
	while not stack.is_empty():
		var c: Node = stack.pop_back()
		if c is MeshInstance3D and (c as MeshInstance3D).mesh:
			var b: AABB = (c as MeshInstance3D).global_transform * (c as MeshInstance3D).get_aabb()
			box = b if not have else box.merge(b)
			have = true
		stack.append_array(c.get_children())
	return box.get_center() if have else n.global_position


func _use_point(t: Dictionary) -> Vector3:
	if t["kind"] == "item":
		return _centre(t["ref"]["node"])
	if t["kind"] == "page":
		return t["ref"]["pos"]
	return t["pos"]


func _near_items() -> void:
	## items and diary pages lying in view nearby get a faint dot
	_near = []
	var space := player.get_world_3d().direct_space_state
	var eye := player.head()
	var things: Array = []
	for id in level.items:
		var it: Dictionary = level.items[id]
		if not it["held"] and (it["node"] as Node3D).visible:
			things.append({"ref": it, "c": _centre(it["node"])})
	for pg in level.pages:
		if not pg["taken"]:
			things.append({"ref": pg, "c": pg["pos"]})
	for th in things:
		var c: Vector3 = th["c"]
		var to := c - eye
		var d := to.length()
		if d > 5.0 or d < 0.2 or player.forward().dot(to / d) < 0.35:
			continue
		var hit := space.intersect_ray(PhysicsRayQueryParameters3D.create(eye, c, 1))
		if hit.is_empty() or (hit["position"] as Vector3).distance_to(c) < 0.25:
			_near.append(th)


func _crouch() -> void:
	if state == S_PLAY and not player.hidden:
		player.set_crouch(not player.crouched)


func _toggle_torch() -> void:
	if state == S_PLAY:
		player.set_torch(not player.torch_on)


func _interact() -> void:
	if state != S_PLAY:
		return
	if player.hidden:
		_leave_hide()
		return
	var t := level.target(player.head(), player.forward(), held)
	if t.is_empty():
		return
	match t["kind"]:
		"item":
			_pick(t["ref"])
		"page":
			_read_page(t["ref"])
		"door":
			var d: Dictionary = t["ref"]
			if d["lock"] != null and d["lock"] != "":
				if held == d["lock"]:
					d["lock"] = null
					audio.play3d("unlock", d["pos"], 0.0)
					hud.show_message("Unlocked")
					_consume_held()
				else:
					audio.play3d("door_locked", d["pos"], -2.0)
					hud.show_message("Locked  ·  needs the %s" % String(level.meta["items"][d["lock"]]["label"]).capitalize())
					if randf() < 0.5:
						_girl_says("g_locked", false)
			else:
				level.toggle_door(d)
		"hide":
			_enter_hide(t["ref"])
		"plank":
			if held == "hammer":
				_hit_plank(t["ref"])
			else:
				hud.show_message("Nailed shut  ·  needs the Hammer")
				_girl_says("g_nailed")
				_update_objective()
		"maindoor":
			hud.show_message("Planks are nailed across the door")
			_girl_says("g_nailed")
			_update_objective()
		"padlock":
			if held == "main_key":
				_escape()
			else:
				audio.play3d("door_locked", level.doors["door_main"]["pos"], -2.0)
				hud.show_message("Locked  ·  needs the Main Door Key")
				_girl_says("g_locked", false)


func _pick(it: Dictionary) -> void:
	if held != "":
		_drop(true)
	var n: Node3D = it["node"]
	n.get_parent().remove_child(n)
	player.cam.get_node("Hold").add_child(n)
	n.position = Vector3.ZERO
	n.rotation = Vector3(deg_to_rad(-20), deg_to_rad(110), deg_to_rad(15))
	if it["id"] != "hammer":
		n.scale = Vector3(1.6, 1.6, 1.6)
	it["held"] = true
	held = it["id"]
	level._relight(n, 0.55)
	audio.play("pickup", -6.0)
	if ITEM_LINE.has(held):
		_girl_says(ITEM_LINE[held])
	_update_objective()


func _drop(quiet := false) -> void:
	if held == "" or player == null:
		return
	var it: Dictionary = level.items[held]
	var n: Node3D = it["node"]
	n.get_parent().remove_child(n)
	level.model.add_child(n)
	var f := player.forward()
	f.y = 0
	f = f.normalized() if f.length() > 0.01 else Vector3(0, 0, -1)
	var p := player.global_position + f * 0.7
	var q := PhysicsRayQueryParameters3D.create(player.head(), Vector3(p.x, player.head().y, p.z), 1)
	if not player.get_world_3d().direct_space_state.intersect_ray(q).is_empty():
		p = player.global_position
	n.global_position = Vector3(p.x, 0.03, p.z)
	n.rotation = Vector3(0, randf() * TAU, 0)
	n.scale = Vector3.ONE
	it["held"] = false
	held = ""
	level._relight(n)
	if not quiet:
		audio.play3d("drop", n.global_position, 0.0)
		level.noise.emit(n.global_position, 9.0)
	_update_objective()


func _consume_held() -> void:
	if held == "":
		return
	var it: Dictionary = level.items[held]
	it["node"].visible = false
	it["held"] = true
	held = ""
	_update_objective()


func _hit_plank(p: Dictionary) -> void:
	p["hits"] += 1
	audio.play3d("hammer_hit", p["pos"], 3.0)
	level.noise.emit(p["pos"], 16.0)
	player.kick(0.25)
	if p["hits"] >= 2:
		p["gone"] = true
		level.planks_left -= 1
		var n: Node3D = p["node"]
		audio.play3d("nail_creak", p["pos"], 0.0)
		var tw := create_tween()
		tw.tween_property(n, "position", Vector3(n.position.x + randf_range(-0.2, 0.2), 0.03, n.position.z + 0.45), 0.45).set_ease(Tween.EASE_IN)
		tw.parallel().tween_property(n, "rotation", Vector3(deg_to_rad(88), randf_range(-0.4, 0.4), 0), 0.45)
		tw.tween_callback(func(): audio.play3d("plank_fall", p["pos"], 2.0))
		if level.planks_left == 0:
			hud.show_message("The planks are off")
			_girl_says("g_planks")
	_update_objective()


func _enter_hide(h: Dictionary) -> void:
	hide_ref = h
	hide_said = false
	h["target"] = 0.22
	player.set_crouch(false)
	player.hidden = true
	player.global_position = h["pos"] + Vector3(0, 0.12, 0)
	var f: Vector3 = h["front"]
	player.yaw = atan2(-f.x, -f.z)
	player.pitch = 0.0
	fx.hiding(true)
	audio.play3d("door_close", h["pos"], -14.0)


func _leave_hide() -> void:
	if hide_ref == null:
		player.hidden = false
		return
	var h: Dictionary = hide_ref
	player.global_position = h["pos"] + h["front"] * 0.95 + Vector3(0, 0.05, 0)
	player.hidden = false
	h["target"] = 0.0
	fx.hiding(false)
	audio.play3d("door_open", h["pos"], -14.0)
	level.noise.emit(h["pos"], 5.0)


func _on_spotted() -> void:
	if state != S_PLAY:
		return
	if not first_seen:
		first_seen = true
		audio.play("sfx_stinger" if audio.has("sfx_stinger") else "spotted", -2.0)
		player.kick(0.9)
		flash.color = Color(0.5, 0.0, 0.0, 0.0)
		flash.color.a = 0.35
		voice.say("m_first", null, 0.0, true)
		spot_line_t = 10.0
		get_tree().create_timer(2.6).timeout.connect(func():
			if state == S_PLAY:
				_girl_says("g_spotted"))
	elif spot_line_t <= 0.0:
		spot_line_t = 12.0
		voice.say(["m_spot1", "m_spot2", "m_spot3"][randi() % 3], ragini.eyes(), 0.0, false)


# ============================================================================================== diary pages
func _read_page(pg: Dictionary) -> void:
	pg["taken"] = true
	(pg["node"] as Node3D).visible = false
	pages_found += 1
	hud.pages = pages_found
	audio.play("pickup", -8.0, 0.8)
	state = S_READ
	get_tree().paused = true
	hud.visible = false
	var e: Array = PAGES[pg["index"]]
	menus.show_page(pg["index"], PAGES.size(), e[0], e[1])
	if not said.has("g_page"):
		_girl_says("g_page")


func _close_page() -> void:
	if state != S_READ:
		return
	menus.clear()
	get_tree().paused = false
	hud.reset_touches()
	hud.visible = true
	state = S_PLAY


# ============================================================================================== pause
func _pause() -> void:
	if state != S_PLAY:
		return
	state = S_PAUSE
	get_tree().paused = true
	hud.visible = false
	voice.stop()
	menus.show_pause(hud.objective, pages_found, PAGES.size())


func _resume() -> void:
	menus.clear()
	get_tree().paused = false
	hud.reset_touches()
	hud.visible = true
	state = S_PLAY


func _quit_to_menu() -> void:
	get_tree().paused = false
	voice.stop()
	busy = false
	skip = true
	skip_btn.visible = false
	await _fade_to(1.0, 0.5)
	skip = false
	_free_world()
	menus.clear()
	await get_tree().process_frame
	await _enter_menu()


# ============================================================================================== cutscene tools
func _make_skip_button() -> void:
	skip_btn = UiKit.pill_button("Skip  ›", 24, false)
	skip_btn.anchor_left = 1.0
	skip_btn.anchor_right = 1.0
	skip_btn.offset_left = -200
	skip_btn.offset_right = -40
	skip_btn.offset_top = 30
	skip_btn.offset_bottom = 90
	skip_btn.visible = false
	skip_btn.pressed.connect(_on_skip)
	ui.add_child(skip_btn)


func _on_skip() -> void:
	skip = true
	skip_btn.visible = false
	voice.stop()


func _wait(t: float) -> void:
	var left := t
	while left > 0.0 and not skip:
		await get_tree().process_frame
		left -= get_process_delta_time()


func _fade_to(a: float, t: float) -> void:
	var from := fade.color.a
	var k := 0.0
	while k < 1.0:
		await get_tree().process_frame
		k += get_process_delta_time() / maxf(t, 0.01) * (4.0 if skip else 1.0)
		fade.color.a = lerpf(from, a, clampf(k, 0, 1))


func _run(dur: float, fn: Callable) -> void:
	## calls fn(progress 0..1, dt) every frame for dur seconds (or until skipped)
	var t := 0.0
	while t < dur and not skip:
		await get_tree().process_frame
		var dt := get_process_delta_time()
		t += dt
		fn.call(minf(t / dur, 1.0), dt)


func _hand(t: float, amount: float) -> Vector3:
	## hand-held camera wobble
	return Vector3(noise.get_noise_2d(t * 1.3, 11.0), noise.get_noise_2d(37.0, t * 1.3), 0.0) * amount


func _ease(k: float) -> float:
	return k * k * (3.0 - 2.0 * k)


func _cut_begin() -> void:
	state = S_CUT
	skip = false
	skip_btn.visible = true
	hud.visible = false
	fx.cinema(true)
	fx.hiding(false)
	ragini.freeze(true)
	player.frozen = true
	cut_cam.current = true
	cut_cam.fov = 50


func _cut_end() -> void:
	skip_btn.visible = false
	skip = false
	voice.stop()
	if girl:
		girl.visible = false


func _card(title: String, line: String, secs: float, voice_id := "") -> void:
	## a quiet title card on black: "Day 2" and a line under it
	big.text = title
	sub.text = line
	big.modulate.a = 0.0
	sub.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(big, "modulate:a", 1.0, 0.6)
	tw.parallel().tween_property(sub, "modulate:a", 1.0, 1.0)
	if voice_id != "":
		get_tree().create_timer(0.6).timeout.connect(func(): voice.say(voice_id))
	var left := secs
	while left > 0.0:
		await get_tree().process_frame
		left -= get_process_delta_time()
	var tw2 := create_tween()
	tw2.tween_property(big, "modulate:a", 0.0, 0.5)
	tw2.parallel().tween_property(sub, "modulate:a", 0.0, 0.5)
	await tw2.finished
	big.text = ""
	sub.text = ""
	big.modulate.a = 1.0
	sub.modulate.a = 1.0


# ============================================================================================== intro
func _intro() -> void:
	_cut_begin()
	fade.color.a = 1.0
	var o: Dictionary = level.meta["outside"]
	var gate := level.v3(o["gate"])
	var door := level.v3(o["door"])
	# 1. outside the gate at night
	var cap := UiKit.label("Adarsh Vidyalaya.  Shut since 1998.", UiKit.spaced(UiKit.f_light, 3), 26, Color(1, 1, 1, 0.8), HORIZONTAL_ALIGNMENT_CENTER)
	cap.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	cap.offset_top = -150
	cap.offset_bottom = -100
	ui.add_child(cap)
	_fade_to(0.0, 1.2)
	await _run(6.0, func(k, dt):
		var e := _ease(k)
		cut_cam.global_position = (gate + Vector3(0.35, 1.75, 8.0)).lerp(gate + Vector3(0.1, 1.62, 3.0), e) + _hand(k * 6.0, 0.03)
		cut_cam.look_at(door + Vector3(0, 2.2 + 0.2 * e, 0)))
	cap.queue_free()
	if not skip:
		audio.play("bell", -6.0)
		await _fade_to(1.0, 0.6)
	if girl and not skip:
		# 2. in the classroom after the last bell: the girl, alone
		var sp := level.v3(level.meta["spawn"]["pos"])
		girl.visible = true
		girl.global_position = sp
		girl.rotation.y = atan2(1.0, 0.0)               # looking towards the blackboard end of the room
		girl.play("sad", 0.0)
		ragini.visible = false
		_fade_to(0.0, 0.8)
		get_tree().create_timer(1.6).timeout.connect(func():
			if not skip:
				voice.say("g_intro1"))
		await _run(6.0, func(k, dt):
			var e := _ease(k)
			cut_cam.global_position = (sp + Vector3(-2.3, 1.42, 1.5)).lerp(sp + Vector3(-1.45, 1.36, 0.85), e) + _hand(k * 6.0, 0.02)
			cut_cam.look_at(girl.global_position + Vector3(0, 1.25, 0)))
		if not skip:
			await _fade_to(1.0, 0.5)
		# 3. the veranda: she creeps towards the entrance; far behind her, under a flickering bulb, Moulika ma'am
		if not skip:
			girl.global_position = Vector3(-5.1, 0, -2.2)
			girl.rotation.y = atan2(-1.0, 0.0)          # facing +x, down the veranda
			girl.play("tiptoe", 0.0, 1.5)
			ragini.visible = true
			ragini.global_position = Vector3(-7.7, 0, -2.4)
			ragini.rotation.y = atan2(-1.0, 0.0)
			ragini.play("idle", 0.0)
			var lamp := level.lamp_near(ragini.global_position)
			_fade_to(0.0, 0.6)
			var sp_tip: float = girl.speed_of("tiptoe", 0.29) * 1.5
			var st := {"said": false}
			await _run(7.0, func(k, dt):
				girl.move_on(dt, Vector3(1, 0, 0), sp_tip)
				cut_cam.global_position = Vector3(-1.2, 1.25, -2.05) + _hand(k * 7.0, 0.02)
				cut_cam.look_at(girl.global_position + Vector3(-1.5 * (1.0 - k), 1.1, 0))
				# the bulb over her goes out; when it comes back she is gone
				if k > 0.35 and not st["said"]:
					st["said"] = true
					voice.say("m_intro", null, -2.0)
				if k > 0.72:
					ragini.visible = false
				elif not lamp.is_empty():
					ragini.visible = lamp["on"] > 0.5 or k < 0.4)
			if not skip:
				await _fade_to(1.0, 0.45)
		# 4. the main door: nailed shut and padlocked
		if not skip:
			ragini.visible = false
			girl.global_position = door + Vector3(-0.35, 0, -4.4)
			girl.rotation.y = atan2(0.0, -1.0)          # facing the door (+z)
			girl.play("walk", 0.0)
			_fade_to(0.0, 0.5)
			var sp_w: float = girl.speed_of("walk", 1.4)
			var st4 := {"walked": 0.0, "told": false}
			await _run(5.5, func(k, dt):
				if st4["walked"] < 3.0:
					girl.move_on(dt, Vector3(0, 0, 1), sp_w * 0.8)
					girl.play("walk", 0.25, 0.8)
					st4["walked"] += sp_w * 0.8 * dt
				else:
					girl.play("idle", 0.4)
					if not st4["told"]:
						st4["told"] = true
						voice.say("g_intro2")
				cut_cam.global_position = door + Vector3(1.75, 1.5, -4.9) + _hand(k * 5.0, 0.02)
				cut_cam.look_at(door + Vector3(0.0, 1.2, 0.0).lerp(girl.global_position + Vector3(0, 1.2, 0), 0.45)))
			if not skip:
				await _wait(1.2)
	elif not skip:
		# without the girl's model: the old camera-only shots
		_fade_to(0.0, 0.6)
		await _run(6.0, func(k, dt):
			var e := _ease(k)
			cut_cam.global_position = Vector3(-7.8, 1.5, -2.2).lerp(Vector3(-2.0, 1.5, -2.2), e)
			cut_cam.look_at(Vector3(8, 1.4, -2.2 - 0.4 * e)))
		voice.say("m_intro")
		await _wait(2.0)
	await _fade_to(1.0, 0.5)
	_cut_end()
	_place_start()
	player.cam.current = true
	fx.cinema(false)
	audio.play("bell", -8.0)
	await _card("Day 1", "Find a way out before she finds you.", 2.6)
	skip = false
	_begin_day()
	await _fade_to(0.0, 1.0)


# ============================================================================================== caught
func _on_caught() -> void:
	if state != S_PLAY:
		return
	state = S_CUT
	skip = false
	hud.visible = false
	hud.reset_touches()
	player.frozen = true
	if player.hidden:
		_leave_hide()
		player.global_position = ragini.global_position + ragini.face_dir() * 1.0
	hide_ref = null
	fx.hiding(false)
	var to := ragini.eyes() - player.head()
	player.yaw = atan2(-to.x, -to.z)
	player.pitch = atan2(to.y, Vector2(to.x, to.z).length())
	audio.play("scream", 0.0)
	voice.say(["m_caught1", "m_caught2"][randi() % 2], null, 0.0, true)
	player.kick(1.0)
	await get_tree().create_timer(0.55).timeout
	audio.play("whack", 4.0)
	flash.color = Color(0.6, 0, 0, 0.85)
	player.kick(1.0)
	await get_tree().create_timer(0.3).timeout
	audio.play("whack", 4.0, 0.9)
	flash.color.a = 0.85
	await _fade_to(1.0, 0.5)
	audio.set_vol("heartbeat", -60.0)
	audio.fade_out("music_chase", 1.0)
	fx.danger = 0.0
	if held != "":
		_drop(true)
	voice.stop()
	day += 1
	if day > 3:
		await _game_over()
		return
	_place_start()
	ragini.freeze(true)
	await get_tree().create_timer(0.8).timeout
	await _card("Day %d" % day, "She let you live. This time." if day == 2 else "This is your last night.", 3.2, "g_day2" if day == 2 else "g_day3")
	ragini.freeze(false)
	ragini._pick_patrol()
	_begin_day()
	await _fade_to(0.0, 1.0)


# ============================================================================================== game over
func _game_over() -> void:
	_cut_begin()
	skip_btn.visible = false
	var p := Vector3(0, 0, -2.2)
	ragini.visible = true
	if girl:
		# the veranda: she sinks to her knees; Moulika ma'am stands over her
		girl.visible = true
		girl.global_position = p
		girl.rotation.y = atan2(-1.0, 0.0)
		girl.restart("fall", 0.0)
		ragini.global_position = p + Vector3(-1.25, 0, 0.25)
		ragini.face_towards(p)
		ragini.play("scream", 0.1)
		audio.play("scream", -2.0, 0.85)
		_fade_to(0.0, 0.6)
		get_tree().create_timer(1.4).timeout.connect(func(): voice.say("m_gameover", null, 0.0, true))
		await _run(6.5, func(k, dt):
			var e := _ease(k)
			cut_cam.global_position = (p + Vector3(1.1, 0.75, -1.05)).lerp(p + Vector3(2.7, 1.45, -0.95), e)
			cut_cam.look_at(p + Vector3(-0.35, 0.95 - 0.45 * e, 0.05)))
	else:
		ragini.global_position = p
		cut_cam.global_position = p + Vector3(0.25, 1.5, -2.2)
		ragini.face_towards(cut_cam.global_position)
		ragini.play("scream", 0.1)
		audio.play("scream", 2.0, 0.85)
		voice.say("m_gameover", null, 0.0, true)
		_fade_to(0.0, 0.3)
		await _run(4.0, func(k, dt):
			cut_cam.global_position = cut_cam.global_position.lerp(p + Vector3(0.05, 1.56, -0.75), dt * 1.6)
			cut_cam.look_at(p + Vector3(0, 1.58, 0)))
	skip = false
	_end_screen(false)


func _end_screen(won: bool) -> void:
	state = S_END
	fx.cinema(false)
	var mins := int(play_time) / 60
	var secs := int(play_time) % 60
	var stats := "Night %d of 3      Diary pages %d / %d      %d:%02d" % [mini(day, 3), pages_found, PAGES.size(), mins, secs]
	menus.show_end(won, stats)


# ============================================================================================== the escape
func _escape() -> void:
	state = S_CUT
	skip = false
	hud.visible = false
	player.frozen = true
	ragini.freeze(true)
	for n in level.padlock_nodes:
		n.visible = false
	audio.play("unlock", 2.0)
	_consume_held()
	audio.fade_out("music_chase", 1.0)
	audio.set_vol("heartbeat", -60.0)
	fx.danger = 0.0
	await get_tree().create_timer(0.7).timeout
	level.open_main()
	await get_tree().create_timer(1.1).timeout
	voice.say("g_escape_run")
	await get_tree().create_timer(0.9).timeout
	await _fade_to(1.0, 0.35)
	_cut_begin()
	var o: Dictionary = level.meta["outside"]
	var gate := level.v3(o["gate"])
	var door := level.v3(o["door"])
	audio.loop("wind", -16.0)
	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.62, 0.72, 1.0)
	moon.light_energy = 0.45
	moon.shadow_enabled = false
	world.add_child(moon)
	var md = level.meta.get("moon_dir", [0, 0.7, -0.7])
	moon.look_at_from_position(Vector3.ZERO, -Vector3(md[0], md[1], md[2]).normalized(), Vector3.UP)
	if girl:
		await _escape_run(door, gate)
	else:
		_fade_to(0.0, 0.6)
		await _run(5.0, func(k, dt):
			var e := _ease(k)
			cut_cam.global_position = (door + Vector3(0, 1.6, 1.2)).lerp(gate + Vector3(0, 1.6, -1.5), e)
			cut_cam.look_at(gate + Vector3(0, 1.5, 6)))
		voice.say("m_escape")
		await _wait(2.5)
	skip = false
	await _fade_to(1.0, 1.2)
	_cut_end()
	audio.stop("sfx_breath")
	_end_screen(true)
	await _fade_to(0.0, 0.8)


func _escape_run(door: Vector3, gate: Vector3) -> void:
	## she runs for her life: out of the door, across the yard, a look back, through the gate, then she stops
	var sprint: float = girl.speed_of("sprint", 6.0)
	var run_v := minf(sprint, 5.4)
	girl.visible = true
	girl.global_position = door + Vector3(0.1, 0, -4.2)
	girl.rotation.y = atan2(0.0, -1.0)                  # facing +z, out of the door
	girl.restart("sprint", 0.0, run_v / sprint)
	ragini.visible = false
	audio.loop("sfx_breath", -4.0)
	# A. from just outside the door: she bursts out of the dark hall towards us; the camera backs away in front
	var sa := {"cam_z": door.z + 1.2}
	_fade_to(0.0, 0.25)
	await _run(2.6, func(k, dt):
		girl.move_on(dt, Vector3(0, 0, 1), run_v)
		if k > 0.3:
			sa["cam_z"] = maxf(sa["cam_z"], girl.global_position.z + 2.6 - 1.2 * k)
		var shake := _hand(k * 9.0, 0.06)
		cut_cam.global_position = Vector3(0.55, 0.95 + 0.08 * sin(k * 30.0), sa["cam_z"]) + shake
		cut_cam.look_at(girl.global_position + Vector3(0, 1.05, 0) + shake * 0.5))
	# B. from the gate, looking back: she runs at us, glancing over her shoulder; Moulika ma'am fills the doorway
	if not skip:
		var rb: float = girl.speed_of("run_back", 2.0)
		var rb_v := clampf(run_v * 0.68, 3.0, 4.0)
		girl.global_position = Vector3(0.35, 0, door.z + 1.4)
		girl.play("run_back", 0.15, rb_v / rb)
		ragini.visible = true
		ragini.global_position = door + Vector3(0, 0, -0.35)
		ragini.rotation.y = PI                          # facing out, towards the yard
		ragini.play("scream", 0.1)
		audio.play("scream", -1.0, 0.85)
		var sb := {"yelled": false}
		await _run(2.0, func(k, dt):
			girl.move_on(dt, Vector3(0, 0, 1), rb_v)
			if k > 0.15 and not sb["yelled"]:
				sb["yelled"] = true
				voice.say("m_escape", ragini.eyes(), 2.0, true)
			var gp := girl.global_position
			cut_cam.global_position = Vector3(1.1, 1.3, gate.z - 1.2 - k * 0.3) + _hand(k * 7.0, 0.04)
			cut_cam.look_at(gp.lerp(door, 0.35) + Vector3(0, 1.25, 0)))
	# C. through the gate: she slows, stops, turns, and gets her breath back
	if not skip:
		var jog: float = girl.speed_of("jog", 2.0)
		var walk: float = girl.speed_of("walk", 1.5)
		girl.global_position = Vector3(1.6, 0, gate.z + 0.7)       # through the gap beside the gate
		ragini.visible = false
		audio.play3d("sfx_gate" if audio.has("sfx_gate") else "door_open", gate + Vector3(1.6, 1, 0), -2.0)
		var sc := {"v": 4.2}
		await _run(3.2, func(k, dt):
			sc["v"] = move_toward(sc["v"], 0.0, dt * 1.55)
			var v: float = sc["v"]
			if v > 2.4:
				girl.play("jog", 0.35, v / jog)
			elif v > 0.35:
				girl.play("walk", 0.4, maxf(v / walk, 0.6))
			else:
				girl.play("idle", 0.5)
			girl.move_on(dt, Vector3(-0.3, 0, 1), v)
			var gp := girl.global_position
			cut_cam.global_position = Vector3(-0.8, 1.35, gate.z + 6.2 - k * 1.0) + _hand(k * 4.0, 0.025)
			cut_cam.look_at(gp + Vector3(0, 1.15, 0)))
		audio.stop("sfx_breath")
		audio.play("sfx_pant" if audio.has("sfx_pant") else "heartbeat", -3.0)
	# D. close on her face: she turns back to the school
	if not skip:
		var target_yaw := 0.0                             # facing -z, back towards the school
		girl.play("idle", 0.4)
		var gp: Vector3 = girl.global_position
		var sd := {"said": false}
		await _run(4.6, func(k, dt):
			girl.rotation.y = lerp_angle(girl.rotation.y, target_yaw, clampf(dt * 2.4, 0, 1))
			if k > 0.25 and not sd["said"]:
				sd["said"] = true
				voice.say("g_escape_end", null, 0.0, true)
			cut_cam.global_position = gp + Vector3(0.75, 1.32, -1.0) + _hand(k * 3.0, 0.012)
			cut_cam.look_at(gp + Vector3(0, 1.28, 0)))
	# E. over her shoulder: the school, and Moulika ma'am in the doorway... then not
	if not skip:
		var gp2: Vector3 = girl.global_position
		ragini.play("idle", 0.3)
		var lamp := level.lamp_near(door)
		await _run(4.5, func(k, dt):
			var e := _ease(k)
			cut_cam.global_position = (gp2 + Vector3(0.5, 1.45, 0.9)).lerp(gp2 + Vector3(0.95, 2.0, 2.3), e) + _hand(k * 3.0, 0.015)
			cut_cam.look_at(door + Vector3(0, 1.6, 0))
			if k > 0.7:
				ragini.visible = false)


# ============================================================================================== build check (not used in play)
func _snap(n: String) -> void:
	await RenderingServer.frame_post_draw
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(shots_dir.path_join(n + ".png"))
	print("MOULIKA shot ", n)


func _snap_during(prefix: String, every: float, total: float) -> void:
	var t := 0.0
	var i := 0
	while t < total:
		await get_tree().create_timer(every).timeout
		t += every
		i += 1
		await _snap("%s_%02d" % [prefix, i])


func _run_shots() -> void:
	DirAccess.make_dir_recursive_absolute(shots_dir)
	fade.color.a = 0.0
	if not _build_world():
		print("MOULIKA shots: world failed")
		get_tree().quit(1)
		return
	if cut_arg != "":
		await _run_cut_shots()
		get_tree().quit()
		return
	state = S_MENU
	_menu_scene()
	menus.show_main()
	await get_tree().create_timer(1.0).timeout
	await _snap("01_menu")
	menus.show_modes()
	await get_tree().create_timer(0.6).timeout
	await _snap("02_modes")
	menus.show_settings(false)
	await get_tree().create_timer(0.6).timeout
	await _snap("03_settings")
	menus.show_credits()
	await get_tree().create_timer(0.8).timeout
	await _snap("04_credits")
	menus.clear()
	mode = 1
	_place_start()
	ragini.freeze(true)
	_begin_day()
	var views := [["05_spawn", Vector3(-10.5, 0, 2.6), Vector3(-14, 1.3, 2.6), false], ["06_spawn_torch", Vector3(-10.5, 0, 2.6), Vector3(-14, 1.0, 2.6), true],
		["07_veranda", Vector3(-7.8, 0, -2.2), Vector3(8, 1.3, -2.2), false], ["08_veranda_torch", Vector3(-7.8, 0, -2.2), Vector3(8, 0.9, -2.2), true],
		["09_courtyard", Vector3(6.2, 0, -13.6), Vector3(-3, 1.6, -7), false], ["10_hall_torch", Vector3(2, 0, -16), Vector3(-6, 1.0, -21), true],
		["11_library_torch", Vector3(-9.6, 0, -11.5), Vector3(-14, 1.0, -11.5), true], ["12_main_door", Vector3(0, 0, 1.6), Vector3(0, 1.3, 6), false]]
	for v in views:
		player.global_position = v[1] + Vector3(0, 0.05, 0)
		player.face(v[2])
		player.pitch = atan2(v[2].y - 1.55, Vector2(v[2].x - v[1].x, v[2].z - v[1].z).length())
		player.torch_on = v[3]
		await get_tree().create_timer(0.35).timeout
		await _snap(v[0])
	# Moulika in the veranda, lit by the torch
	player.global_position = Vector3(-2.5, 0.05, -2.2)
	player.face(Vector3(3, 0, -2.2))
	player.pitch = 0.0
	player.torch_on = true
	ragini.global_position = Vector3(1.0, 0, -2.2)
	ragini.rotation.y = atan2(1.0, 0.0)
	ragini.play("walk")
	fx.danger = 0.6
	await get_tree().create_timer(0.5).timeout
	await _snap("13_moulika_torch")
	fx.danger = 0.0
	player.torch_on = false
	# an item in hand + the action button
	var it: Dictionary = level.items["hammer"]
	player.global_position = it["node"].global_position + Vector3(-1.2, 0.05 - it["node"].global_position.y, 0.3)
	player.face(it["node"].global_position)
	player.pitch = atan2(it["node"].global_position.y - 1.55, 1.25)
	await get_tree().create_timer(0.4).timeout
	await _snap("14_item_prompt")
	_interact()
	player.global_position = Vector3(0, 0.05, 3.9)
	player.face(Vector3(0, 0, 6))
	player.pitch = -0.1
	hud.stamina = 0.4
	await get_tree().create_timer(0.4).timeout
	await _snap("15_planks_hammer")
	# a diary page
	if not level.pages.is_empty():
		var pg: Dictionary = level.pages[0]
		player.global_position = pg["pos"] + Vector3(0.9, 0.0, 0.6)
		player.global_position.y = 0.05
		player.face(pg["pos"])
		player.pitch = atan2(pg["pos"].y - 1.55, 1.08)
		await get_tree().create_timer(0.4).timeout
		await _snap("16_page_prompt")
		_read_page(pg)
		await get_tree().create_timer(0.6).timeout
		await _snap("17_page_read")
		_close_page()
	# hiding
	_enter_hide(level.hides[0])
	await get_tree().create_timer(0.6).timeout
	await _snap("18_hiding")
	_leave_hide()
	_pause()
	await get_tree().create_timer(0.6).timeout
	await _snap("19_pause")
	_resume()
	var bad := 0
	for p in level.meta["patrol"]:
		if level.find_path(Vector3(0, 0, -8), Vector3(p[0], 0, p[2])).is_empty():
			bad += 1
	print("MOULIKA patrol points unreachable: ", bad, " items: ", level.items.size(), " doors: ", level.doors.size(), " hides: ", level.hides.size(),
		" planks: ", level.planks.size(), " pages: ", level.pages.size(), " lamps: ", level.lamps.size(), " anim: ", ragini.anim != null,
		" girl: ", girl != null, " girl clips: ", girl.native if girl else {})
	get_tree().quit()


func _run_cut_shots() -> void:
	## frames from one cutscene: --cut=intro | escape | gameover | caught
	mode = 1
	_place_start()
	match cut_arg:
		"chase":
			# her chase as it plays in the game (normal difficulty), seen from where you stand
			_begin_day()
			hud.visible = false
			ragini.freeze(true)
			player.global_position = Vector3(4.5, 0.05, -2.2)
			player.face(Vector3(-8, 0, -2.2))
			player.pitch = -0.05
			player.torch_on = true
			print("MOULIKA chase speed %.1f, run native %.2f m/s -> play speed %.2f" % [ragini.chase_speed, ragini.native["run"], ragini.chase_speed / ragini.native["run"]])
			ragini.global_position = Vector3(-7.0, 0, -2.2)
			ragini.rotation.y = atan2(-1.0, 0.0)
			for f in 10:
				var tt := 0.0
				while tt < 0.12:
					await get_tree().process_frame
					var dt := get_process_delta_time()
					tt += dt
					ragini._move_anim(ragini.chase_speed)
					ragini.global_position.x += ragini.chase_speed * dt
				await _snap("chase_%d" % f)
			get_tree().quit()
			return
		"runs":
			# Moulika's run candidates, seen from where you stand as she comes at you down the veranda
			_begin_day()
			hud.visible = false
			ragini.freeze(true)
			var src := {"carry": ["human_000049", false], "jog": ["human_000029", false], "injured": ["human_000028", false], "sprint": ["human_000067", true]}
			for nm in src:
				var c: Array = src[nm]
				if c[1]:
					ragini.borrow(Girl.MODEL, c[0], "try_" + nm, true, Girl.HEIGHT)
				else:
					var lib: AnimationLibrary = ragini.anim.get_animation_library("g")
					var a: Animation = ragini.anim.get_animation(c[0]).duplicate(true)
					var d := ragini._strip_root(a)
					a.loop_mode = Animation.LOOP_LINEAR
					ragini.native["try_" + nm] = d / a.length * ragini.model.scale.x
					lib.add_animation("try_" + nm, a)
				print("MOULIKA run %s native %.2f m/s" % [nm, ragini.native.get("try_" + nm, 0.0)])
			player.global_position = Vector3(3.5, 0.05, -2.2)
			player.face(Vector3(-8, 0, -2.2))
			player.pitch = -0.05
			player.torch_on = true
			for nm in src:
				var speed := 3.3
				var nat: float = ragini.native.get("try_" + nm, 3.3)
				ragini.global_position = Vector3(-6.0, 0, -2.2)
				ragini.rotation.y = atan2(-1.0, 0.0)
				ragini.restart("try_" + nm, 0.0, speed / maxf(nat, 0.1))
				for f in 6:
					var tt := 0.0
					while tt < 0.22:
						await get_tree().process_frame
						var dt := get_process_delta_time()
						tt += dt
						ragini.global_position.x += speed * dt
					await _snap("run_%s_%d" % [nm, f])
			get_tree().quit()
			return
		"torch":
			_begin_day()
			ragini.freeze(true)
			ragini.global_position = Vector3(12, 0, -20)
			for v in [["a", Vector3(-10.5, 0, 2.6), Vector3(-14, 1.2, 2.6)], ["b", Vector3(-7.8, 0, -2.2), Vector3(8, 0.6, -2.2)], ["c", Vector3(2, 0, -16), Vector3(-6, 0.8, -21)]]:
				player.global_position = v[1] + Vector3(0, 0.05, 0)
				player.face(v[2])
				player.pitch = atan2(v[2].y - 1.55, Vector2(v[2].x - v[1].x, v[2].z - v[1].z).length())
				for on in [false, true]:
					player.torch_on = on
					await get_tree().create_timer(0.4).timeout
					await _snap("torch_%s_%s" % [v[0], "on" if on else "off"])
			get_tree().quit()
			return
		"intro":
			_snap_during("cut_intro", 1.5, 30.0)
			await _intro()
		"escape":
			for i in level.planks.size():
				level.planks[i]["gone"] = true
			level.planks_left = 0
			state = S_PLAY
			player.global_position = Vector3(0, 0.05, 4.4)
			player.face(level.doors["door_main"]["pos"])
			_snap_during("cut_escape", 1.0, 26.0)
			await _escape()
		"gameover":
			state = S_PLAY
			day = 3
			_snap_during("cut_gameover", 1.0, 9.0)
			await _on_caught()
		"caught":
			state = S_PLAY
			day = 1
			_snap_during("cut_caught", 0.8, 8.0)
			await _on_caught()
	await get_tree().create_timer(1.5).timeout
	await _snap("cut_%s_end" % cut_arg)


# ============================================================================================== emulator check (the "Android test" build only)
func _hold(n: String) -> void:
	## the emulator script takes a screenshot when it sees this line; keep the picture for a moment
	print("MOULIKA SNAP ", n)
	await get_tree().create_timer(3.0).timeout


func _autotest() -> void:
	print("MOULIKA-TEST start")
	_boot()
	while state != S_MENU:
		await get_tree().process_frame
	await get_tree().create_timer(4.0).timeout
	await _hold("01_menu")
	menus.show_settings(false)
	await get_tree().create_timer(1.0).timeout
	await _hold("02_settings")
	menus.show_modes()
	await get_tree().create_timer(1.0).timeout
	await _hold("03_modes")
	_start_game(1)
	while state != S_CUT:
		await get_tree().process_frame
	await get_tree().create_timer(7.0).timeout
	await _hold("04_intro_a")
	await get_tree().create_timer(4.0).timeout
	await _hold("05_intro_b")
	while state != S_PLAY:
		skip = true
		await get_tree().process_frame
	await get_tree().create_timer(2.0).timeout
	await _hold("06_play")
	player.global_position = Vector3(-7.8, 0.05, -2.2)
	player.face(Vector3(8, 0, -2.2))
	player.pitch = -0.15
	player.torch_on = true
	ragini.freeze(true)
	ragini.global_position = Vector3(-1.0, 0, -2.2)
	ragini.rotation.y = atan2(1.0, 0.0)
	ragini.play("walk")
	await get_tree().create_timer(1.5).timeout
	await _hold("07_torch_moulika")
	_pause()
	await get_tree().create_timer(1.0).timeout
	await _hold("08_pause")
	_resume()
	for p in level.planks:
		p["gone"] = true
		(p["node"] as Node3D).visible = false
	level.planks_left = 0
	_pick(level.items["main_key"])
	player.global_position = Vector3(0, 0.05, 4.4)
	player.face(level.doors["door_main"]["pos"])
	print("MOULIKA-TEST play ok, voice lines with recordings: %d" % voice.lines.keys().filter(func(k): return voice.has_audio(k)).size())
	_escape()
	for i in 5:
		await get_tree().create_timer(2.2).timeout
		await _hold("%02d_escape" % (9 + i))
	var t := 0.0
	while state != S_END and t < 40.0:
		await get_tree().process_frame
		t += get_process_delta_time()
	await get_tree().create_timer(2.0).timeout
	await _hold("14_end")
	print("MOULIKA-TEST DONE")


# ============================================================================================== automated play test (build check)
func _touch(i: int, p: Vector2, pressed: bool) -> void:
	var e := InputEventScreenTouch.new()
	e.index = i
	e.position = p
	e.pressed = pressed
	Input.parse_input_event(e)


func _drag(i: int, p: Vector2, rel: Vector2) -> void:
	var e := InputEventScreenDrag.new()
	e.index = i
	e.position = p
	e.relative = rel
	Input.parse_input_event(e)


func _t(msg: String) -> void:
	print("MOULIKA_TEST ", msg)


func _run_test() -> void:
	await get_tree().create_timer(0.3).timeout
	fade.color.a = 0.0
	if not _build_world():
		_t("world failed")
		get_tree().quit(1)
		return
	state = S_MENU
	_menu_scene()
	menus.show_main()
	_t("menu ok")
	_start_game(1)
	await get_tree().create_timer(0.8).timeout
	while state != S_PLAY:
		skip = true
		await get_tree().process_frame
	_t("day %d started, state play, objective='%s'" % [day, hud.objective])
	var vs := get_viewport().get_visible_rect().size
	var p0 := player.global_position
	var jc := hud.joy_center()
	_touch(0, jc, true)
	_drag(0, jc + Vector2(0, -60), Vector2(0, -60))
	await get_tree().create_timer(1.0).timeout
	_touch(0, jc + Vector2(0, -60), false)
	_t("joystick moved player %.2f m" % player.global_position.distance_to(p0))
	# sprint: the stick pushed to the rim
	player.global_position = Vector3(-7.8, 0.05, -2.2)
	player.face(Vector3(8, 0, -2.2))
	await get_tree().physics_frame
	var s0 := player.global_position
	_touch(0, jc, true)
	_drag(0, jc + Vector2(0, -140), Vector2(0, -140))
	await get_tree().create_timer(1.5).timeout
	_t("sprint: hud.sprint=%s player.sprinting=%s stamina=%.2f moved %.2f m in 1.5 s" % [hud.sprint, player.sprinting, player.stamina, player.global_position.distance_to(s0)])
	_touch(0, jc + Vector2(0, -140), false)
	for fl in [true, false]:
		hud.floating = fl
		await get_tree().create_timer(0.3).timeout
		var q0 := player.global_position
		_touch(0, jc + Vector2(0, 70), true)
		await get_tree().create_timer(0.6).timeout
		_touch(0, jc + Vector2(0, 70), false)
		_t("press off-centre, floating joystick %s: moved %.2f m" % ["on" if fl else "off", player.global_position.distance_to(q0)])
	hud.floating = bool(settings["floating_joystick"])
	var y0 := player.yaw
	_touch(1, Vector2(vs.x * 0.6, vs.y * 0.4), true)
	_drag(1, Vector2(vs.x * 0.6 + 120, vs.y * 0.4), Vector2(120, 0))
	await get_tree().create_timer(0.2).timeout
	_touch(1, Vector2(vs.x * 0.6 + 120, vs.y * 0.4), false)
	_t("look drag turned %.2f rad" % absf(player.yaw - y0))
	_touch(2, hud.r_crouch().get_center(), true)
	_touch(2, hud.r_crouch().get_center(), false)
	await get_tree().process_frame
	_t("crouch button -> crouched=%s" % player.crouched)
	_crouch()
	_touch(2, hud.c_torch(), true)
	_touch(2, hud.c_torch(), false)
	await get_tree().process_frame
	_t("torch button -> torch_on=%s" % player.torch_on)
	for id in ["office_key", "store_key", "hammer", "main_key"]:
		var it: Dictionary = level.items[id]
		var ip: Vector3 = it["node"].global_position
		player.global_position = Vector3(ip.x, 0.05, ip.z) + Vector3(0.9, 0, 0.9)
		player.face(ip)
		player.pitch = atan2(ip.y - player.eye - 0.05, Vector2(0.9, 0.9).length())
		await get_tree().create_timer(0.15).timeout
		var tg := level.target(player.head(), player.forward(), held)
		_t("%s target=%s can_interact=%s icon=%s" % [id, tg.get("label", "-"), hud.can_interact, hud.action_icon])
		if hud.can_interact:
			_touch(3, hud.c_action(), true)
			_touch(3, hud.c_action(), false)
			await get_tree().process_frame
		_t("  held=%s objective='%s'" % [held, hud.objective])
	_touch(4, hud.r_held().get_center(), true)
	_touch(4, hud.r_held().get_center(), false)
	await get_tree().process_frame
	_t("drop (tap the held item) -> held='%s'" % held)
	# a diary page
	if not level.pages.is_empty():
		var pg: Dictionary = level.pages[1 if level.pages.size() > 1 else 0]
		player.global_position = Vector3(pg["pos"].x + 0.8, 0.05, pg["pos"].z + 0.5)
		player.face(pg["pos"])
		player.pitch = atan2(pg["pos"].y - player.head().y, 0.95)
		await get_tree().create_timer(0.15).timeout
		var tp := level.target(player.head(), player.forward(), held)
		_t("page target=%s" % tp.get("kind", "-"))
		_interact()
		_t("reading=%s pages=%d" % [state == S_READ, pages_found])
		_close_page()
	for pg2 in level.pages:
		pg2["taken"] = true                # a page lying near the door would take the tap
	var d: Dictionary = level.doors["door_principal"]
	_pick(level.items["office_key"])
	player.global_position = d["pos"] + Vector3(1.0, -1.1, 0.0)
	player.face(d["pos"])
	player.pitch = 0.0
	await get_tree().physics_frame
	await get_tree().physics_frame
	_interact()
	_t("office door lock after key: %s" % str(d["lock"]))
	_interact()
	await get_tree().create_timer(0.8).timeout
	_t("office door open=%s" % d["open"])
	var h: Dictionary = level.hides[0]
	_enter_hide(h)
	_t("hidden=%s" % player.hidden)
	_leave_hide()
	_t("left hide, hidden=%s" % player.hidden)
	player.global_position = Vector3(-4, 0.05, -2.2)
	ragini.global_position = Vector3(4, 0, -2.2)
	ragini.freeze(false)
	ragini._pick_patrol()
	player.face(ragini.global_position)
	await get_tree().create_timer(1.0).timeout
	ragini.rotation.y = atan2(1.0, 0.0)
	var tw := 0.0
	while state == S_PLAY and tw < 12.0:
		await get_tree().process_frame
		tw += get_process_delta_time()
	_t("ragini state=%d game state=%d after %.1fs first_seen=%s" % [ragini.state, state, tw, first_seen])
	while state != S_PLAY:
		skip = true
		await get_tree().process_frame
	_t("now day %d" % day)
	var it2: Dictionary = level.items["hammer"]
	it2["held"] = false
	if it2["node"].get_parent() != level.model:
		it2["node"].get_parent().remove_child(it2["node"])
		level.model.add_child(it2["node"])
	_pick(it2)
	player.global_position = Vector3(0, 0.05, 4.5)
	for p in level.planks:
		player.face(p["pos"])
		player.pitch = atan2(p["pos"].y - player.head().y, (p["pos"] - player.global_position).length())
		await get_tree().process_frame
		for k in 2:
			var tg2 := level.target(player.head(), player.forward(), held)
			if tg2.get("kind", "") == "plank":
				_hit_plank(tg2["ref"])
			else:
				_hit_plank(p)
	await get_tree().create_timer(0.6).timeout
	_t("planks left=%d objective='%s'" % [level.planks_left, hud.objective])
	var mk: Dictionary = level.items["main_key"]
	mk["held"] = false
	if mk["node"].get_parent() != level.model:
		mk["node"].get_parent().remove_child(mk["node"])
		level.model.add_child(mk["node"])
	_pick(mk)
	player.face(level.doors["door_main"]["pos"])
	player.pitch = 0.0
	await get_tree().process_frame
	var tg3 := level.target(player.head(), player.forward(), held)
	_t("main door target=%s objective='%s'" % [tg3.get("kind", "-"), hud.objective])
	_interact()
	var tt := 0.0
	while state != S_END and tt < 40.0:
		skip = true
		await get_tree().process_frame
		tt += get_process_delta_time()
	_t("after escape state=%d (6 = end screen)" % state)
	_t("voice lines with recordings: %d of %d" % [voice.lines.keys().filter(func(k): return voice.has_audio(k)).size(), voice.lines.size()])
	_t("done")
	get_tree().quit()
