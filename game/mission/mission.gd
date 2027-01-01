extends Node3D
## The mission: the player has to escape from the hotel. The gate of the garden is
## kept shut by planks, a chain, a padlock, a code lock and an old lock behind a
## steel plate. The tools and keys for them lie around in the hotel, at other
## places in every new game. When nothing holds the gate any more, escape.gd shows
## how he gets out.

const Item := preload("res://items/item.gd")
const GateLock := preload("res://mission/gate_lock.gd")
const Messages := preload("res://mission/messages.gd")
const Escape := preload("res://mission/escape.gd")
const PROP := preload("res://mission/prop.gdshader")
const DISPLAY := preload("res://hotel/air_light.gdshader")
const SHADOW := preload("res://items/shadow.gdshader")
const PROPS := preload("res://mission/props.glb")
const OUTLINES := preload("res://hotel/model/outlines.scn")
const GATE := preload("res://hotel/outside/gate.glb")
const Highlight := preload("res://items/highlight.gd")
const SOUND := "res://mission/sounds/%s.wav"
## What things are made of can be heard: [when it is taken, when it lands, louder]
const HEARD := {
	"crowbar": ["pick_metal", "land_metal", 0.0], "cutter": ["pick_metal", "land_metal", 0.0], "wrench": ["pick_metal", "land_metal", -2.0],
	"small_key": ["pick_keys", "land_keys", -5.0], "big_key": ["pick_keys", "land_keys", -4.0],
	"battery": ["pick_battery", "land_battery", -3.0], "note": ["pick_note", "land_note", -4.0],
}
## Middle of the gate on the ground.
const GATE_AT := Vector3(0.0, -0.45, 46.0)

## kind: [name, how it is called in a hint, large, in the hand: place, direction of its
## head, direction of its flat side]
const ITEMS := {
	"crowbar": ["Crowbar", "a crowbar", true, Vector3(0.27, -0.19, -0.52), Vector3(-0.34, 0.62, -0.70), Vector3(0.80, 0.55, 0.10)],
	"cutter": ["Bolt cutter", "a bolt cutter", true, Vector3(0.25, -0.22, -0.52), Vector3(-0.28, 0.40, -0.87), Vector3(0.35, 0.90, 0.25)],
	"wrench": ["Wrench", "a wrench", false, Vector3(0.23, -0.15, -0.42), Vector3(-0.36, 0.70, -0.62), Vector3(0.45, 0.60, 0.66)],
	"small_key": ["Padlock key", "the padlock key", false, Vector3(0.145, -0.095, -0.27), Vector3(-0.50, 0.62, -0.60), Vector3(0.25, 0.75, 0.60)],
	"big_key": ["Gate key", "the gate key", false, Vector3(0.145, -0.095, -0.27), Vector3(-0.50, 0.62, -0.60), Vector3(0.25, 0.75, 0.60)],
	"battery": ["Battery", "a battery", false, Vector3(0.20, -0.20, -0.38), Vector3(0.90, 0.05, 0.42), Vector3(-0.10, 1.0, 0.16)],
	"note": ["Note", "the code", false, Vector3(0.175, -0.075, -0.31), Vector3(0.99, 0.0, 0.12), Vector3(-0.12, 0.20, 0.97)],
}

## Places where things can lie: [place, turn in degrees, there is room for large things].
const PLACES := [
	[Vector3(-6.45, 1.100, -0.12), 90.0, true], [Vector3(13.40, 0.815, 11.70), 0.0, true],
	[Vector3(-15.95, 0.918, -9.28), 0.0, true], [Vector3(-12.70, 0.912, -14.55), 0.0, true],
	[Vector3(15.40, 0.785, -10.25), 0.0, true], [Vector3(-1.90, 0.621, -11.65), 90.0, true],
	[Vector3(10.10, -2.955, 2.62), 0.0, true], [Vector3(10.90, -2.672, 7.20), 90.0, true],
	[Vector3(-16.90, 5.185, 7.60), 0.0, true], [Vector3(-9.40, 5.185, -14.60), 0.0, true],
	[Vector3(18.15, 4.858, -8.00), 90.0, false], [Vector3(6.40, 0.450, 12.00), 0.0, false],
	[Vector3(-6.30, 0.450, 12.40), 0.0, false], [Vector3(-11.10, 0.815, -2.70), 0.0, false],
	[Vector3(18.90, 0.503, 6.40), 0.0, false], [Vector3(20.90, 0.497, -9.20), 0.0, false],
	[Vector3(1.42, -2.570, 9.15), 0.0, false], [Vector3(16.35, 5.215, -4.78), 0.0, false],
	[Vector3(-13.20, 5.215, -4.78), 0.0, false], [Vector3(21.72, 5.215, -7.25), 0.0, false],
	[Vector3(17.20, 5.677, -14.60), 0.0, false], [Vector3(-19.00, 0.912, -14.60), 0.0, false],
	[Vector3(8.72, 0.815, 8.75), 0.0, false],
	[Vector3(-8.12, 0.04, 24.45), 40.0, true], [Vector3(17.30, -0.36, -19.40), 25.0, true],
	[Vector3(30.50, 0.04, 6.00), 90.0, true], [Vector3(8.12, 0.04, 24.45), 50.0, false],
]

## The keys of the code lock, as they are seen.
const KEYS := ["123", "456", "789", "C0E"]
const PAD := Vector3(-0.42, 1.42, -0.0)

var player: CharacterBody3D
var code := [0, 0, 0, 0]

var _hotel: Node3D
var _hand: Node3D
var _controls: Control
var _messages := Messages.new()
var _gate := Node3D.new()
## The two halves of the gate: Node3D at the hinge.
var _leaves := {}
var _parts := {}
var _locks := {}
var _materials := {}
var _lights: Array[ShaderMaterial] = []
var _planks := 3
var _nuts: Array[Node3D] = []
var _left := 5
var _busy := false
var _power := false
var _typing := false
var _typed: Array[int] = []
## Where he looked before: to the side, up and down.
var _looked := Vector2.ZERO
var _digits: ShaderMaterial
var _led := ShaderMaterial.new()
var _meshes := {}
var _outlines: Node


## Called by hotel.gd when the rest of the hotel is ready.
func setup(hotel: Node3D) -> void:
	_hotel = hotel
	player = hotel.player
	_hand = player.get_node("Head/Camera3D/Hand")
	_controls = player.get_node("HUD/TouchControls")
	var screen := CanvasLayer.new()
	screen.layer = 6
	add_child(screen)
	_messages.modulate.a = 0.75
	screen.add_child(_messages)
	for i in 4:
		code[i] = randi() % 10
	var model := PROPS.instantiate()
	for node in model.find_children("*", "MeshInstance3D", true, false):
		_meshes[String(node.name)] = [node.mesh, node.transform]
	model.free()
	_build_gate()
	_outlines = OUTLINES.instantiate()
	_lay_out_items()
	_outlines.free()
	_light_gate.call_deferred()


## Shown when the player has got up for the first time.
func tell() -> void:
	_messages.say("Escape from the hotel", 3.4, 50)
	await get_tree().create_timer(3.8).timeout
	if _left == 5 and not _typing and not _messages.is_shown():
		_messages.say("Break all the locks on the garden gate", 4.2, 42)


func say(text: String, seconds := 2.6, letters := 40, height := 222.0) -> void:
	_messages.say(text, seconds, letters, height)


# ---- Building ----

func _material(atlas: String) -> ShaderMaterial:
	if not _materials.has(atlas):
		var made := ShaderMaterial.new()
		made.shader = PROP
		if atlas == "note":
			made.set_shader_parameter("note", true)
			made.set_shader_parameter("ink", load("res://mission/note_ink.png"))
			made.set_shader_parameter("code", Vector4i(code[0], code[1], code[2], code[3]))
		var pictures := "items" if atlas == "note" else atlas
		made.set_shader_parameter("albedo", load("res://mission/prop_%s.jpg" % pictures))
		made.set_shader_parameter("data", load("res://mission/prop_%s_data.jpg" % pictures))
		if atlas == "planks":
			made.set_shader_parameter("depth", 0.003)
		if pictures == "items":
			made.set_shader_parameter("lift", 1.8)
		_materials[atlas] = made
	return _materials[atlas]


## A part of the model as a new node, at its place on the gate.
func _part(title: String, leaf: String, atlas := "locks") -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = _meshes["Lock_" + title][0]
	node.material_override = _material(atlas)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var home: Node3D = _leaves[leaf] if leaf != "" else _gate
	# Too small to be seen from far away.
	node.visibility_range_end = 9.0 if title.begins_with("key_") else (60.0 if atlas == "planks" else 26.0)
	home.add_child(node)
	node.transform = _meshes["Lock_" + title][1]
	if leaf != "":
		node.position -= home.position
	_parts[title] = node
	return node


func _build_gate() -> void:
	# Hidden together with the wall it belongs to.
	var outside := _hotel.get_node("Outside")
	outside.piece("ws").add_child(_gate)
	_gate.global_transform = Transform3D(Basis.IDENTITY, GATE_AT)
	_hotel.show_with_pieces(_gate, "ws", GATE_AT + Vector3.UP)
	var iron: ShaderMaterial = outside.iron()
	var model := GATE.instantiate()
	for leaf: String in ["a", "b"]:
		var hinge := Node3D.new()
		hinge.position = Vector3(-2.48 if leaf == "a" else 2.48, 0.0, 0.0)
		_gate.add_child(hinge)
		_leaves[leaf] = hinge
		var bars := MeshInstance3D.new()
		bars.mesh = model.find_child("Gate_" + leaf, true, false).mesh
		bars.material_override = iron
		bars.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		hinge.add_child(bars)
	model.free()
	for title: String in ["keypad", "strike", "staple_a", "bolt", "magnet"]:
		_part(title, "a")
	for title: String in ["case", "deadbolt", "staple_b", "armature"]:
		_part(title, "b")
	for row in KEYS:
		for key in row:
			_part("key_" + key, "a")
	for title: String in ["chain", "padlock", "shackle", "cover"]:
		_part(title, "")
	_part("chain_heap", "").hide()
	for i in 3:
		_part("plank_%d" % (i + 1), "", "planks")
	var first := _part("nut", "")
	for at: Vector2 in [Vector2(0, 0), Vector2(0.22, 0), Vector2(0.22, -0.26), Vector2(0, -0.26)]:
		var nut: MeshInstance3D = first if at == Vector2.ZERO else first.duplicate()
		if nut != first:
			_gate.add_child(nut)
			nut.position = first.position + Vector3(at.x, at.y, 0.0)
		_nuts.append(nut)
	_led.shader = SHADOW
	_led.set_shader_parameter("kind", 3)
	_led.set_shader_parameter("strength", 1.0)
	_led.set_shader_parameter("color", Vector3(0.05, 0.008, 0.006))
	_part("led", "a").material_override = _led
	var shown := MeshInstance3D.new()
	shown.mesh = QuadMesh.new()
	shown.mesh.size = Vector2(0.060, 0.021)
	_digits = ShaderMaterial.new()
	_digits.shader = DISPLAY
	_digits.set_shader_parameter("kind", 4)
	_digits.set_shader_parameter("color", Vector3(0.10, 0.85, 0.30))
	_digits.set_shader_parameter("strength", 0.0)
	shown.material_override = _digits
	_leaves["a"].add_child(shown)
	shown.position = Vector3(PAD.x + 0.008, PAD.y + 0.073, -0.0734) - _leaves["a"].position
	shown.rotation.y = PI

	_add_lock("plank_1", Vector3(0.05, 1.90, -0.18), Vector3(2.30, 0.18, 0.16), 4.0)
	_add_lock("plank_2", Vector3(-0.06, 0.42, -0.18), Vector3(2.15, 0.20, 0.16), -5.0)
	_add_lock("plank_3", Vector3(0.0, 1.08, -0.22), Vector3(2.75, 0.18, 0.18), 23.0)
	_add_lock("chain", Vector3(0.0, 1.44, -0.19), Vector3(0.34, 0.36, 0.14))
	_add_lock("padlock", Vector3(-0.08, 0.71, -0.19), Vector3(0.40, 0.26, 0.14))
	_add_lock("code", Vector3(-0.42, 1.34, -0.19), Vector3(0.22, 0.50, 0.14))
	_add_lock("case", Vector3(0.215, 1.10, -0.19), Vector3(0.30, 0.34, 0.14))


func _add_lock(part: String, middle: Vector3, size: Vector3, turn := 0.0) -> void:
	var lock := GateLock.new()
	lock.mission = self
	lock.setup(part, middle, size, deg_to_rad(turn))
	_gate.add_child(lock)
	_locks[part] = lock


## The lanterns next to the gate, and the moon.
func _light_gate() -> void:
	await get_tree().physics_frame
	await get_tree().physics_frame
	var light: Array[Vector3] = _hotel.get_node("NightLights").light_at(GATE_AT + Vector3(0.0, 1.3, -0.75))
	for atlas: String in ["locks", "planks"]:
		var material := _material(atlas)
		material.set_shader_parameter("light_from", (light[0] + Vector3(0.0, 0.0, -0.55)).normalized())
		material.set_shader_parameter("light_color", light[1] * 1.8)
		material.set_shader_parameter("light_around", light[2] * 2.1)
		material.set_shader_parameter("air_density", 0.015)


func _lay_out_items() -> void:
	var places := PLACES.duplicate()
	places.shuffle()
	for large: bool in [true, false]:
		for kind: String in ITEMS:
			if ITEMS[kind][2] != large:
				continue
			for place: Array in places:
				if place[2] or not large:
					_put_item(kind, place[0], deg_to_rad(place[1] + randf_range(-14.0, 14.0)))
					places.erase(place)
					break


func _put_item(kind: String, at: Vector3, turn: float) -> void:
	var info: Array = ITEMS[kind]
	var item := Item.new()
	item.name = kind.to_pascal_case()
	item.kind = kind
	item.title = info[0]
	item.mass = 2.0
	item.gravity_scale = 0.8
	var head: Vector3 = info[4].normalized()
	var flat: Vector3 = (info[5] - head * info[5].dot(head)).normalized()
	item.place_in_hand = Transform3D(Basis(head, flat, head.cross(flat)), info[3])
	var mesh := MeshInstance3D.new()
	mesh.name = "Mesh"
	mesh.mesh = _meshes["Item_" + kind][0]
	mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mesh.set_surface_override_material(0, _material("note" if kind == "note" else "items"))
	item.add_child(mesh)
	# Small things are easier to aim at than they are large.
	var box := mesh.mesh.get_aabb()
	var shape := CollisionShape3D.new()
	shape.name = "Shape"
	shape.shape = BoxShape3D.new()
	shape.shape.size = Vector3(maxf(box.size.x, 0.17), 0.13, maxf(box.size.z, 0.17))
	# A little below the thing itself, because the physics lets it sink into the floor.
	shape.position = Vector3(box.get_center().x, box.position.y - 0.009 + shape.shape.size.y * 0.5, box.get_center().z)
	item.add_child(shape)
	var shadow := MeshInstance3D.new()
	shadow.name = "Shadow"
	shadow.mesh = PlaneMesh.new()
	shadow.mesh.size = Vector2(box.size.x + 0.05, box.size.z + 0.05)
	shadow.position = Vector3(box.get_center().x, box.position.y + 0.002, box.get_center().z)
	shadow.material_override = ShaderMaterial.new()
	shadow.material_override.shader = SHADOW
	shadow.material_override.set_shader_parameter("kind", 2)
	shadow.material_override.set_shader_parameter("color", Vector3(0.001, 0.0012, 0.002))
	shadow.material_override.set_shader_parameter("strength", 0.62)
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	item.add_child(shadow)
	# The knock on the floor, and on top of it the sound of what it is made of.
	for title: String in ["LandSound", "LandLayer"]:
		var sound := AudioStreamPlayer3D.new()
		sound.name = title
		sound.stream = load("res://hotel/sounds/item_land.wav") if title == "LandSound" else load(SOUND % HEARD[kind][1])
		sound.volume_db = (-9.0 if kind == "note" else -2.0) if title == "LandSound" else -4.0 + HEARD[kind][2]
		sound.unit_size = 2.0
		sound.max_distance = 25.0
		item.add_child(sound)
	var taken := AudioStreamPlayer.new()
	taken.name = "PickSound"
	taken.stream = load(SOUND % HEARD[kind][0])
	taken.volume_db = -9.0 + HEARD[kind][2]
	item.add_child(taken)
	item.grip = Vector3(box.position.x + box.size.x * (0.30 if ITEMS[kind][2] else 0.38), box.get_center().y, box.get_center().z)
	var highlight := Highlight.new()
	highlight.name = "Highlight"
	highlight.setup(mesh.mesh, _outlines.get_node("Item_" + kind).mesh)
	item.add_child(highlight)
	item.lie_still = true
	item.transform = Transform3D(Basis(Vector3.UP, turn), at - Vector3.UP * (box.position.y - 0.001))
	_hotel.add_child(item)


# ---- Using the locks ----

func can_use(_lock: Node) -> bool:
	return not _busy and not _typing


func _holds(kind: String) -> bool:
	return _hand.item != null and _hand.item.kind == kind


func use_lock(lock: Node) -> void:
	var needed := "crowbar"
	match lock.part:
		"chain":
			needed = "cutter"
		"padlock":
			needed = "small_key"
		"code":
			needed = "" if _power else "battery"
		"case":
			needed = "wrench" if not _nuts.is_empty() else "big_key"
	if needed != "" and not _holds(needed):
		say("You need %s" % ITEMS[needed][1])
		play_sound("gate_rattle", lock.to_global(lock.place_on_gate()), -4.0, randf_range(0.95, 1.06))
		return
	_busy = true
	match lock.part:
		"chain":
			await _cut_chain()
		"padlock":
			await _open_padlock()
		"code":
			if _power:
				_start_typing()
			else:
				await _put_battery()
		"case":
			if needed == "wrench":
				await _take_off_plate()
			else:
				await _turn_gate_key()
		_:
			await _pry_off(lock)
	_busy = false


## Only things that are still good for something are shown from far away.
func _mark_things() -> void:
	for item in _hotel.find_children("*", "RigidBody3D", true, false) + player.find_children("*", "RigidBody3D", true, false):
		if item is Item:
			match item.kind:
				"crowbar":
					item.wanted = _planks > 0
				"cutter":
					item.wanted = not _locks["chain"].finished
				"wrench":
					item.wanted = not _nuts.is_empty()
				"note":
					item.wanted = not _locks["code"].finished


## One of the locks is gone.
func _broken() -> void:
	_mark_things()
	_left -= 1
	if _left > 1:
		say("%d locks left" % _left)
	elif _left == 1:
		say("One lock left")
	else:
		_busy = true
		await get_tree().create_timer(0.9).timeout
		_messages.clear()
		var escape := Escape.new()
		add_child(escape)
		escape.play(_hotel, self, _leaves)


## The thing in the hand moves to the lock and back again.
func _swing(way: Vector3, turn: Vector3, seconds: float) -> void:
	var item: Node3D = _hand.item
	if item == null:
		return
	var home: Transform3D = item.place_in_hand
	var move := func(k: float) -> void:
		if is_instance_valid(item) and item.carried:
			var share := sin(k * PI)
			item.transform = Transform3D(Basis.from_euler(turn * share), way * share) * home
	create_tween().tween_method(move, 0.0, 1.0, seconds)


## The thing stays in the lock, the hand is empty.
func _spend() -> void:
	var item: Node3D = _hand.item
	_hand.item = null
	_controls.drop_shown = false
	item.queue_free()


func play_sound(title: String, at: Vector3, volume := 0.0, pitch := 1.0) -> void:
	var sound := AudioStreamPlayer3D.new()
	sound.stream = load(SOUND % title)
	sound.volume_db = volume
	sound.pitch_scale = pitch
	sound.unit_size = 3.5
	sound.max_distance = 45.0
	add_child(sound)
	sound.global_position = at
	sound.finished.connect(sound.queue_free)
	sound.play()


func _at(place: Vector3) -> Vector3:
	return _gate.to_global(place)


func _wait(seconds: float) -> Signal:
	return get_tree().create_timer(seconds).timeout


func _pry_off(lock: Node) -> void:
	var plank: MeshInstance3D = _parts[lock.part]
	play_sound("plank_pry_%d" % randi_range(1, 3), plank.global_position, 2.0, randf_range(0.94, 1.05))
	_swing(Vector3(-0.10, 0.10, -0.12), Vector3(-0.35, 0.10, 0.45), 1.15)
	var rest := plank.transform
	var side := 1.0 if player.global_position.x > plank.global_position.x else -1.0
	var bend := func(k: float) -> void:
		plank.transform = rest * Transform3D(Basis(Vector3.UP, side * 0.035 * k), Vector3(0.0, 0.0, -0.02 * k))
	var pull := create_tween()
	pull.tween_method(bend, 0.0, 0.55, 0.40).set_trans(Tween.TRANS_SINE)
	pull.tween_method(bend, 0.55, 0.25, 0.16)
	pull.tween_method(bend, 0.25, 1.0, 0.34).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	await pull.finished
	lock.finish()
	_fall_down(plank, "plank_fall_%d" % randi_range(1, 2), Vector3(side * 0.25, 0.15, -0.55), Vector3(randf_range(0.8, 1.6), 0.0, side * randf_range(0.3, 0.9)))
	_planks -= 1
	if _planks == 0:
		_broken()


## Becomes a real body that falls in front of the gate.
func _fall_down(mesh: MeshInstance3D, sound: String, speed: Vector3, spin: Vector3) -> void:
	var box := mesh.mesh.get_aabb()
	var body := RigidBody3D.new()
	body.collision_layer = 0
	body.collision_mask = 1
	body.mass = 5.0
	body.continuous_cd = true
	body.contact_monitor = true
	body.max_contacts_reported = 2
	var shape := CollisionShape3D.new()
	shape.shape = BoxShape3D.new()
	shape.shape.size = box.size
	shape.position = box.get_center()
	body.add_child(shape)
	_gate.add_child(body)
	# In front of the gate, which is solid.
	body.transform = mesh.transform
	body.position.z = minf(body.position.z, -0.32)
	mesh.reparent(body, false)
	mesh.transform = Transform3D.IDENTITY
	body.linear_velocity = speed
	body.angular_velocity = spin
	var heard := [0]
	body.body_entered.connect(func(_other: Node) -> void:
		if heard[0] < 2 and body.linear_velocity.length() + body.angular_velocity.length() > 0.5:
			play_sound(sound, body.global_position, 1.0 - heard[0] * 9.0, 1.0 - heard[0] * 0.08)
			heard[0] += 1)
	get_tree().create_timer(6.0).timeout.connect(func() -> void: body.freeze = true)


func _cut_chain() -> void:
	_swing(Vector3(-0.17, 0.13, -0.16), Vector3(0.10, 0.30, 0.0), 1.1)
	await _wait(0.50)
	play_sound("chain_cut", _at(Vector3(0, 1.45, 0)), 3.0)
	_locks["chain"].finish()
	var chain: Node3D = _parts["chain"]
	var down := create_tween().set_parallel()
	down.tween_property(chain, "position", Vector3(0.02, 0.18, -0.30), 0.52).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	down.tween_property(chain, "scale", Vector3(1.0, 1.35, 0.7), 0.52)
	await down.finished
	chain.hide()
	var heap: Node3D = _parts["chain_heap"]
	heap.position = Vector3(0.02, 0.012, -0.34)
	heap.show()
	play_sound("chain_fall", heap.global_position, 4.0)
	await _wait(0.4)
	_broken()


## A copy of a thing that sticks in a lock. Its head points into the lock.
func _key_in_lock(kind: String, hole: Vector3, deep: float) -> MeshInstance3D:
	var key := MeshInstance3D.new()
	key.mesh = _meshes["Item_" + kind][0]
	key.material_override = _lit_like_gate("items")
	key.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_gate.add_child(key)
	key.basis = Basis(Vector3(0, 0, 1), Vector3(1, 0, 0), Vector3(0, 1, 0))
	key.position = hole + Vector3(0.0, 0.0, -0.09)
	create_tween().tween_property(key, "position:z", hole.z + deep, 0.40).set_trans(Tween.TRANS_SINE)
	return key


func _lit_like_gate(atlas: String) -> ShaderMaterial:
	var made: ShaderMaterial = _material(atlas).duplicate()
	for value: String in ["light_from", "light_color", "light_around", "air_density"]:
		made.set_shader_parameter(value, _material("locks").get_shader_parameter(value))
	return made


func _turn_key(key: Node3D, angle: float, seconds: float) -> void:
	var rest := key.basis
	create_tween().tween_method(func(k: float) -> void: key.basis = Basis(Vector3(0, 0, 1), angle * k) * rest, 0.0, 1.0, seconds).set_trans(Tween.TRANS_SINE)


func _open_padlock() -> void:
	_spend()
	play_sound("padlock", _at(Vector3(-0.115, 0.68, -0.07)), 6.0)
	var key := _key_in_lock("small_key", Vector3(-0.115, 0.665, -0.068), -0.021)
	await _wait(0.75)
	_turn_key(key, PI * 0.5, 0.30)
	await _wait(0.40)
	var shackle: MeshInstance3D = _parts["shackle"]
	create_tween().tween_property(shackle, "position:y", shackle.position.y + 0.016, 0.08)
	await _wait(0.45)
	_locks["padlock"].finish()
	var body: MeshInstance3D = _parts["padlock"]
	key.reparent(body)
	shackle.reparent(body)
	_fall_down(body, "padlock_fall", Vector3(0.1, 0.2, -0.35), Vector3(1.0, 1.5, 2.0))
	var bolt: Node3D = _parts["bolt"]
	create_tween().tween_property(bolt, "position:x", bolt.position.x - 0.195, 0.35).set_trans(Tween.TRANS_SINE).set_delay(0.25)
	await _wait(0.25)
	play_sound("bolt_slide", bolt.global_position, 1.0)
	await _wait(0.45)
	_broken()


func _put_battery() -> void:
	_spend()
	var battery := MeshInstance3D.new()
	battery.mesh = _meshes["Item_battery"][0]
	battery.material_override = _lit_like_gate("items")
	battery.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_leaves["a"].add_child(battery)
	var home: Vector3 = Vector3(PAD.x, PAD.y - 0.240, -0.064) - _leaves["a"].position
	battery.position = home + Vector3(0.0, 0.05, -0.12)
	battery.rotation.y = PI
	create_tween().tween_property(battery, "position", home, 0.45).set_trans(Tween.TRANS_SINE)
	await _wait(0.36)
	play_sound("battery_in", battery.global_position, 3.0)
	await _wait(0.45)
	_power = true
	_led.set_shader_parameter("color", Vector3(1.0, 0.06, 0.03))
	_show_digits()
	_digits.set_shader_parameter("strength", 1.0)
	play_sound("keypad_on", battery.global_position, -4.0)
	say("Now it needs the code")


func _take_off_plate() -> void:
	while not _nuts.is_empty():
		var nut: Node3D = _nuts.pop_front()
		var way := Vector3(-0.13, 0.08, -0.14)
		_swing(way, Vector3(0.0, 0.0, 0.8), 0.62)
		play_sound("ratchet_%d" % randi_range(1, 2), nut.global_position, 3.0, randf_range(0.96, 1.04))
		var off := create_tween().set_parallel()
		off.tween_property(nut, "rotation:z", -7.5, 0.55)
		off.tween_property(nut, "position:z", nut.position.z - 0.035, 0.55)
		await off.finished
		var down := create_tween().set_parallel()
		down.tween_property(nut, "position:y", 0.012, 0.46).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		down.tween_property(nut, "position:z", -0.30, 0.46)
		down.tween_property(nut, "rotation:x", 1.6, 0.46)
		down.finished.connect(func() -> void: play_sound("nut_fall", nut.global_position, -3.0, randf_range(0.93, 1.08)))
	_mark_things()
	_fall_down(_parts["cover"], "cover_fall", Vector3(0.0, 0.0, -0.45), Vector3(-1.4, 0.0, 0.5))
	await _wait(0.5)


func _turn_gate_key() -> void:
	_spend()
	var key := _key_in_lock("big_key", Vector3(0.255, 1.07, -0.070), -0.024)
	play_sound("key_in", key.global_position, 3.0)
	await _wait(0.50)
	play_sound("gate_lock", key.global_position, 4.0)
	_turn_key(key, PI, 0.75)
	await _wait(0.55)
	var bolt: Node3D = _parts["deadbolt"]
	create_tween().tween_property(bolt, "position:x", bolt.position.x + 0.085, 0.16)
	key.reparent(_leaves["b"])
	_locks["case"].finish()
	await _wait(0.5)
	_broken()


# ---- The code ----

func _show_digits() -> void:
	var shown := Vector4i(10, 10, 10, 10)
	for i in _typed.size():
		shown[i] = _typed[i]
	_digits.set_shader_parameter("digits", shown)


## The player bends down to the keys and taps them with the finger.
func _start_typing() -> void:
	_typing = true
	_typed.clear()
	_show_digits()
	player.stop()
	_controls.let_go()
	_controls.hide()
	_hand.hide()
	say("Tap outside the lock to go back", 3.0, 32, 60.0)
	var head: Node3D = player.get_node("Head")
	_looked = Vector2(player.rotation.y, head.rotation.x)
	var from := head.global_transform.orthonormalized()
	var to := Transform3D(Basis(Vector3.UP, PI), _at(Vector3(PAD.x, PAD.y - 0.012, -0.41)))
	await _fly(head, from, to, 0.45)


func _fly(head: Node3D, from: Transform3D, to: Transform3D, seconds: float) -> void:
	var move := func(k: float) -> void:
		if _typing:
			head.global_transform = from.interpolate_with(to, k)
	await create_tween().tween_method(move, 0.0, 1.0, seconds).set_trans(Tween.TRANS_SINE).finished


## Stands straight again. Also called when somebody catches the player.
func stop_typing() -> void:
	if not _typing:
		return
	_typing = false
	player.rotation.y = _looked.x
	player.get_node("Head").transform = Transform3D(Basis(Vector3.RIGHT, _looked.y), Vector3(0.0, player.eye_height(), 0.0))
	_controls.show()
	_hand.show()
	player.set_physics_process(true)
	_messages.clear()


func _input(event: InputEvent) -> void:
	if not _typing or not (event is InputEventScreenTouch) or not event.pressed:
		return
	get_viewport().set_input_as_handled()
	var camera: Camera3D = player.get_node("Head/Camera3D")
	var from := _gate.to_local(camera.project_ray_origin(event.position))
	var way := camera.project_ray_normal(event.position)
	if way.z < 0.05:
		return
	var hit := from + way * ((-0.079 - from.z) / way.z) - PAD
	if absf(hit.x) > 0.10 or absf(hit.y) > 0.15:
		stop_typing()
		return
	for row in 4:
		for column in 3:
			var middle := Vector2(-(column - 1) * 0.034, 0.030 - row * 0.0285)
			if absf(hit.x - middle.x) < 0.017 and absf(hit.y - middle.y) < 0.0143:
				_press(KEYS[row][column])


func _press(key: String) -> void:
	if _typed.size() == 4:
		return
	var node: Node3D = _parts["key_" + key]
	var rest := -0.0705
	var move := create_tween()
	move.tween_property(node, "position:z", rest + 0.0035, 0.05)
	move.tween_property(node, "position:z", rest, 0.09)
	play_sound("keypad_key", node.global_position, -2.0, 0.94 if key in ["C", "E"] else 1.0)
	if key == "C":
		_typed.clear()
	elif key != "E":
		_typed.append(int(key))
	_show_digits()
	if _typed.size() == 4:
		await _wait(0.45)
		if _typing:
			await _check_code()


func _check_code() -> void:
	if _typed == Array(code, TYPE_INT, "", null):
		_led.set_shader_parameter("color", Vector3(0.05, 1.0, 0.12))
		play_sound("keypad_open", _at(Vector3(0, 1.9, 0)), 2.0)
		var plate: Node3D = _parts["armature"]
		create_tween().tween_property(plate, "position:z", plate.position.z + 0.02, 0.1).set_delay(0.44)
		_locks["code"].finish()
		await _wait(1.15)
		stop_typing()
		_broken()
	else:
		play_sound("keypad_wrong", _at(PAD), -4.0)
		for i in 3:
			_digits.set_shader_parameter("strength", 0.0)
			await _wait(0.10)
			_digits.set_shader_parameter("strength", 1.0)
			await _wait(0.12)
		_typed.clear()
		_show_digits()
