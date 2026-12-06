class_name Level
extends Node3D
## The school: loads the Blender-built model, dresses it with photo textures and baked lightmaps, builds collisions,
## doors, items, hiding places, the diary pages and the walk grid Moulika uses. Hanging bulbs get a soft cone of
## light and a glow (a few of them flicker), and dust drifts in the air where the torch shines.

signal noise(pos: Vector3, radius: float)
signal escaped

const MODEL_DIR := "res://assets/models/"
const LM_GAIN := 4.0          # multiplied by the bake's own scale below

var meta := {}
var model: Node3D
var nodes := {}                # name -> Node3D for every mesh in the model
var doors := {}                # name -> door dict
var items := {}                # id -> item dict
var hides: Array = []
var planks: Array = []
var planks_left := 0
var main_unlocked := false
var padlock_nodes: Array = []
var rotors: Array = []
var astar := AStarGrid2D.new()
var grid_origin := Vector2.ZERO
var grid_cell := 0.4
var room_light := {}
var audio = null
var rng := RandomNumberGenerator.new()
var pages: Array = []          # {"node", "pos", "taken", "index"}
var lamps: Array = []          # {"pos", "cone", "glow", "omni", "flicker", "t", "on", "snd"}
var effects := true            # light cones and dust (off on low graphics)
var gate_node: Node3D = null


func build() -> bool:
	rng.randomize()
	var f := FileAccess.open(MODEL_DIR + "school_meta.json", FileAccess.READ)
	if f == null:
		push_error("school_meta.json missing")
		return false
	meta = JSON.parse_string(f.get_as_text())
	Mats.setup(meta)
	var ps = load(MODEL_DIR + "school.glb")
	if ps == null:
		push_error("school.glb missing")
		return false
	model = ps.instantiate()
	add_child(model)
	_collect(model)
	var gain: float = float(meta.get("lm_scale", 4.0)) * 0.5
	var lms: Dictionary = meta.get("lightmaps", {})
	for r in meta["rooms"]:
		var e = lms.get("arch_" + r["name"], null)
		room_light[r["name"]] = clampf(float(e["mean"]) * 3.2 if e != null else 0.1, 0.05, 0.6)
	for nm in nodes:
		var mi: MeshInstance3D = nodes[nm]
		var lm_tex: Texture2D = null
		if lms.has(nm):
			var p: String = MODEL_DIR + String(lms[nm]["file"])
			if ResourceLoader.exists(p):
				lm_tex = load(p)
		var fl := 0.16
		if lm_tex == null:
			fl = _light_at(mi.global_position)
		if nm == "arch_roof":
			fl = 0.03
		for s in mi.mesh.get_surface_count():
			var m0 := mi.mesh.surface_get_material(s)
			var mname := String(m0.resource_name) if m0 != null else "plaster"
			var own: Texture2D = null
			if mname.begins_with("rodin_") and m0 is BaseMaterial3D:
				own = (m0 as BaseMaterial3D).albedo_texture       # Hyper3D model: keep its own texture
			mi.set_surface_override_material(s, Mats.make(mname, lm_tex, Color(fl, fl, fl * 1.05), gain, own))
	_build_colliders()
	_build_doors()
	_build_items()
	_build_hides()
	_build_grid()
	_build_lights()
	for d in meta["dynamic"]:
		if d.get("part", "") == "rotor" and nodes.has(d["name"]):
			rotors.append(nodes[d["name"]])
		if d.get("part", "") == "leaves" and nodes.has(d["name"]):
			pass
	return true


func _collect(n: Node) -> void:
	if n is MeshInstance3D:
		nodes[String(n.name)] = n
	for c in n.get_children():
		_collect(c)


func _light_at(p: Vector3) -> float:
	var best := 0.12
	for r in meta["rooms"]:
		var rc = r["rect"]
		if p.x >= rc[0] and p.x <= rc[2] and -p.z >= rc[1] and -p.z <= rc[3]:
			return room_light.get(r["name"], best)
	return best


func v3(a) -> Vector3:
	return Vector3(a[0], a[1], a[2])


# ---------------------------------------------------------------------------------------------- collisions
func _build_colliders() -> void:
	var body := StaticBody3D.new()
	body.name = "Walls"
	body.collision_layer = 1
	add_child(body)
	var fl := CollisionShape3D.new()
	var fb := BoxShape3D.new()
	fb.size = Vector3(120, 1, 120)
	fl.shape = fb
	fl.position = Vector3(0, -0.5, 0)
	body.add_child(fl)
	for c in meta["colliders"]:
		var cs := CollisionShape3D.new()
		var b := BoxShape3D.new()
		b.size = Vector3(c[3], c[4], c[5])
		cs.shape = b
		cs.position = Vector3(c[0], c[1], c[2])
		cs.rotation.y = c[6]
		body.add_child(cs)


# ---------------------------------------------------------------------------------------------- doors
func _build_doors() -> void:
	for d in meta["doors"]:
		if d["kind"] == "arch":
			continue
		var door := {"name": d["name"], "pos": v3(d["pos"]) + Vector3(0, 1.15, 0), "open": false, "lock": d["lock"], "leaves": [],
			"t": 0.0, "target": 0.0, "kind": d["kind"], "w": float(d["w"]), "o": d["o"], "room": d["room"], "auto_close": 0.0}
		var body := StaticBody3D.new()
		body.collision_layer = 1
		var cs := CollisionShape3D.new()
		var b := BoxShape3D.new()
		b.size = Vector3(d["w"], d["h"], 0.12) if d["o"] == "h" else Vector3(0.12, d["h"], d["w"])
		cs.shape = b
		body.position = v3(d["pos"]) + Vector3(0, float(d["h"]) / 2.0, 0)
		body.add_child(cs)
		add_child(body)
		door["shape"] = cs
		doors[d["name"]] = door
	for dy in meta["dynamic"]:
		if dy.has("door") and nodes.has(dy["name"]) and doors.has(dy["door"]):
			var into = dy["into"]
			var leaf := int(dy["leaf"])
			var deg := 0.0
			if dy["o"] == "h":
				deg = 96.0 * float(into[1]) * (1.0 if leaf == 0 else -1.0)
			else:
				deg = -96.0 * float(into[0]) * (1.0 if leaf == 0 else -1.0)
			doors[dy["door"]]["leaves"].append([nodes[dy["name"]], deg_to_rad(deg)])
		elif dy.has("plank") and nodes.has(dy["name"]):
			planks.append({"node": nodes[dy["name"]], "pos": v3(dy["pivot"]), "gone": false, "hits": 0})
		elif dy.has("lock") and nodes.has(dy["name"]):
			padlock_nodes.append(nodes[dy["name"]])
	planks_left = planks.size()


func door_label(d: Dictionary) -> String:
	if d["lock"] == "main":
		return ""
	if d["lock"] != null and d["lock"] != "":
		return "Locked"
	return "Close" if d["open"] else "Open"


func toggle_door(d: Dictionary, by_ragini := false) -> void:
	if d["lock"] != null and d["lock"] != "" and not by_ragini:
		return
	d["open"] = not d["open"]
	d["target"] = 1.0 if d["open"] else 0.0
	d["shape"].disabled = d["open"]
	if audio:
		audio.play3d("door_open" if d["open"] else "door_close", d["pos"], -11.0)
	if not by_ragini:
		noise.emit(d["pos"], 7.0)
	d["auto_close"] = 0.0


func open_main() -> void:
	var d: Dictionary = doors["door_main"]
	d["lock"] = null
	d["open"] = true
	d["target"] = 1.0
	d["shape"].disabled = true
	if audio:
		audio.play3d("door_open", d["pos"], -7.0)


func _process(dt: float) -> void:
	for k in doors:
		var d: Dictionary = doors[k]
		if d["t"] != d["target"]:
			d["t"] = move_toward(d["t"], d["target"], dt * 1.8)
			var e: float = smoothstep(0.0, 1.0, d["t"])
			for lf in d["leaves"]:
				lf[0].rotation.y = lf[1] * e
	for r in rotors:
		r.rotate_y(dt * 2.2)
	_lamps(dt)


# ---------------------------------------------------------------------------------------------- items
func _build_items() -> void:
	var names := {"hammer": "item_hammer", "main_key": "item_main_key", "office_key": "item_office_key", "store_key": "item_store_key"}
	for id in meta["items"]:
		var it = meta["items"][id]
		if not nodes.has(names[id]):
			continue
		var n: MeshInstance3D = nodes[names[id]]
		var spots: Array = it["spots"]
		var sp = spots[rng.randi_range(0, spots.size() - 1)]
		n.position = v3(sp["pos"]) + Vector3(0, 0.02, 0)
		n.rotation = Vector3(0, rng.randf_range(0, TAU), 0)
		items[id] = {"id": id, "label": String(it["label"]).capitalize(), "node": n, "held": false, "home": n.position}
		_relight(n)


func _relight(n: MeshInstance3D, v := -1.0) -> void:
	var l := v if v >= 0.0 else maxf(_light_at(n.global_position), 0.16) * 1.5
	for s in n.mesh.get_surface_count():
		var m = n.get_surface_override_material(s)
		if m is ShaderMaterial:
			m.set_shader_parameter("flat_light", Vector3(l, l, l))


func _build_hides() -> void:
	var furn: Array = meta["furniture"]
	var count := 0
	for i in furn.size():
		var f = furn[i]
		if f["kind"] != "almirah":
			continue
		var a := deg_to_rad(float(f["yaw"]))
		var front := Vector3(sin(a), 0, cos(a))
		var h := {"pos": v3(f["pos"]), "front": front, "doors": [], "t": 0.0, "target": 0.0}
		for dy in meta["dynamic"]:
			if dy.get("kind", "") == "almirah" and int(dy.get("furn", -1)) == i and nodes.has(dy["name"]):
				var sgn := -1.0 if dy["part"] == "door_L" else 1.0
				h["doors"].append([nodes[dy["name"]], sgn])
		hides.append(h)
		count += 1


func set_hide_doors(h: Dictionary, amount: float) -> void:
	for d in h["doors"]:
		d[0].rotation.y = d[1] * amount


# ---------------------------------------------------------------------------------------------- the walk grid
func _build_grid() -> void:
	var g = meta["grid"]
	grid_cell = float(g["cell"])
	grid_origin = Vector2(float(g["x0"]), float(g["y0"]))
	astar.region = Rect2i(0, 0, int(g["nx"]), int(g["ny"]))
	astar.cell_size = Vector2(1, 1)
	astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	astar.update()
	var rows: Array = g["rows"]
	for j in rows.size():
		var row: String = rows[j]
		for i in row.length():
			if row[i] == "#":
				astar.set_point_solid(Vector2i(i, j), true)


func cell_of(p: Vector3) -> Vector2i:
	# Godot z = -Blender y
	var c := Vector2i(int(floor((p.x - grid_origin.x) / grid_cell)), int(floor((-p.z - grid_origin.y) / grid_cell)))
	return c.clamp(Vector2i.ZERO, astar.region.size - Vector2i.ONE)


func cell_pos(c: Vector2i) -> Vector3:
	return Vector3(grid_origin.x + (c.x + 0.5) * grid_cell, 0, -(grid_origin.y + (c.y + 0.5) * grid_cell))


func nearest_free(c: Vector2i) -> Vector2i:
	if not astar.is_point_solid(c):
		return c
	for r in range(1, 8):
		for dx in range(-r, r + 1):
			for dy in range(-r, r + 1):
				var q := c + Vector2i(dx, dy)
				if astar.region.has_point(q) and not astar.is_point_solid(q):
					return q
	return c


func find_path(from: Vector3, to: Vector3) -> Array:
	var a := nearest_free(cell_of(from))
	var b := nearest_free(cell_of(to))
	var out: Array = []
	for c in astar.get_id_path(a, b):
		out.append(cell_pos(c))
	return out


func _build_lights() -> void:
	# real lights only matter for Moulika and other lit meshes; the school itself uses its baked lightmaps
	var bulbs := 0
	for lt in meta["lights"]:
		if lt["kind"] == "dead":
			continue
		var o := OmniLight3D.new()
		o.position = v3(lt["pos"]) - Vector3(0, 0.35, 0)
		o.omni_range = 7.5
		o.light_energy = 1.1
		o.light_color = Color(0.85, 0.92, 1.0) if lt["kind"] == "tube" else Color(1.0, 0.75, 0.5)
		o.shadow_enabled = false
		add_child(o)
		var lamp := {"pos": v3(lt["pos"]), "omni": o, "cone": null, "glow": null, "flicker": false, "t": rng.randf_range(2.0, 9.0),
			"on": 1.0, "snd": null, "kind": lt["kind"], "room": lt.get("room", "")}
		if lt["kind"] == "bulb" and effects:
			_lamp_effects(lamp)
			bulbs += 1
		lamps.append(lamp)
	# two bulbs flicker
	var cands: Array = lamps.filter(func(l): return l["cone"] != null)
	cands.shuffle()
	for i in mini(2, cands.size()):
		set_flicker(cands[i], true)


const CONE_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec3 col = vec3(1.0, 0.72, 0.45);
uniform float strength = 0.05;
uniform float flick = 1.0;
uniform float half_h = 1.5;
varying float h;
void vertex() { h = VERTEX.y; }
void fragment() {
	float t = clamp((h + half_h) / (2.0 * half_h), 0.0, 1.0);
	float facing = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float a = pow(facing, 1.6) * pow(t, 1.3) * strength * flick;
	ALBEDO = col * a;
}
"""
const GLOW_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec3 col = vec3(1.0, 0.78, 0.52);
uniform float strength = 0.5;
uniform float flick = 1.0;
void vertex() {
	vec4 vc = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.0);
	vc.xyz += vec3(VERTEX.xy, 0.25);
	POSITION = PROJECTION_MATRIX * vc;
}
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float a = pow(max(1.0 - r, 0.0), 2.6) * strength * flick;
	ALBEDO = col * a;
}
"""
static var _cone_sh: Shader
static var _glow_sh: Shader


func _lamp_effects(lamp: Dictionary) -> void:
	if _cone_sh == null:
		_cone_sh = Shader.new()
		_cone_sh.code = CONE_SHADER
		_glow_sh = Shader.new()
		_glow_sh.code = GLOW_SHADER
	var top: Vector3 = lamp["pos"] - Vector3(0, 0.12, 0)
	var h := clampf(top.y - 0.05, 1.0, 3.6)
	var cone := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.05
	cm.bottom_radius = h * 0.52
	cm.height = h
	cm.radial_segments = 24
	cm.rings = 1
	cm.cap_top = false
	cm.cap_bottom = false
	cone.mesh = cm
	var m := ShaderMaterial.new()
	m.shader = _cone_sh
	m.set_shader_parameter("half_h", h / 2.0)
	cone.material_override = m
	cone.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	cone.position = top - Vector3(0, h / 2.0, 0)
	add_child(cone)
	var glow := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(0.9, 0.9)
	glow.mesh = qm
	var gm := ShaderMaterial.new()
	gm.shader = _glow_sh
	glow.material_override = gm
	glow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	glow.position = top
	add_child(glow)
	lamp["cone"] = cone
	lamp["glow"] = glow


func set_flicker(lamp: Dictionary, on: bool) -> void:
	lamp["flicker"] = on
	if on and lamp["snd"] == null and audio and audio.has("sfx_flicker"):
		var p := AudioStreamPlayer3D.new()
		var st: AudioStream = audio.stream("sfx_flicker")
		if st is AudioStreamOggVorbis:
			st.loop = true
		p.stream = st
		p.volume_db = -14.0
		p.unit_size = 3.0
		p.max_distance = 14.0
		p.bus = &"SFX"
		p.position = lamp["pos"]
		add_child(p)
		p.play()
		lamp["snd"] = p


func lamp_near(p: Vector3) -> Dictionary:
	var best := {}
	var bd := 1e9
	for l in lamps:
		if l["cone"] == null:
			continue
		var d := Vector2(l["pos"].x - p.x, l["pos"].z - p.z).length()
		if d < bd:
			bd = d
			best = l
	return best


func _lamps(dt: float) -> void:
	for l in lamps:
		if not l["flicker"]:
			continue
		l["t"] -= dt
		if l["t"] <= 0.0:
			# mostly on; now and then a stutter, sometimes a long dark spell
			var r := rng.randf()
			if l["on"] > 0.5:
				l["on"] = rng.randf_range(0.0, 0.25)
				l["t"] = rng.randf_range(0.04, 0.12) if r < 0.85 else rng.randf_range(0.6, 1.6)
			else:
				l["on"] = rng.randf_range(0.8, 1.0)
				l["t"] = rng.randf_range(0.05, 0.2) if r < 0.6 else rng.randf_range(2.0, 7.0)
		var v: float = l["on"]
		(l["omni"] as OmniLight3D).light_energy = 1.1 * v
		if l["cone"]:
			(l["cone"].material_override as ShaderMaterial).set_shader_parameter("flick", v)
			(l["glow"].material_override as ShaderMaterial).set_shader_parameter("flick", v)
		if l["snd"]:
			(l["snd"] as AudioStreamPlayer3D).volume_db = -14.0 if v > 0.5 else -24.0


func set_effects(on: bool) -> void:
	effects = on
	for l in lamps:
		if l["cone"]:
			l["cone"].visible = on
			l["glow"].visible = on


# ---------------------------------------------------------------------------------------------- dust
const DUST_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;
global uniform vec4 torch_pos;
global uniform vec4 torch_dir;
varying float lit;
void vertex() {
	vec3 wp = MODEL_MATRIX[3].xyz;
	vec3 to = wp - torch_pos.xyz;
	float d = length(to);
	float cone = smoothstep(torch_dir.w, mix(torch_dir.w, 1.0, 0.5), dot(to / max(d, 0.001), torch_dir.xyz));
	lit = 0.035 + cone * torch_pos.w * 1.4 / (1.0 + 0.25 * d * d);
	vec4 vc = VIEW_MATRIX * vec4(wp, 1.0);
	vc.xy += VERTEX.xy;
	POSITION = PROJECTION_MATRIX * vc;
}
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	ALBEDO = vec3(1.0, 0.95, 0.86) * (1.0 - smoothstep(0.1, 1.0, r)) * lit * COLOR.a;
}
"""


func make_dust() -> CPUParticles3D:
	var p := CPUParticles3D.new()
	p.amount = 90
	p.lifetime = 14.0
	p.preprocess = 14.0
	p.local_coords = false
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(4.5, 1.6, 4.5)
	p.direction = Vector3(0, 1, 0)
	p.spread = 180.0
	p.initial_velocity_min = 0.005
	p.initial_velocity_max = 0.04
	p.gravity = Vector3(0, -0.004, 0)
	p.scale_amount_min = 0.6
	p.scale_amount_max = 1.4
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 0))
	g.add_point(0.2, Color(1, 1, 1, 1))
	g.add_point(0.8, Color(1, 1, 1, 1))
	g.set_color(g.get_point_count() - 1, Color(1, 1, 1, 0))
	p.color_ramp = g
	var q := QuadMesh.new()
	q.size = Vector2(0.014, 0.014)
	var m := ShaderMaterial.new()
	var sh := Shader.new()
	sh.code = DUST_SHADER
	m.shader = sh
	q.material = m
	p.mesh = q
	return p


# ---------------------------------------------------------------------------------------------- diary pages
func _page_texture() -> ImageTexture:
	## an old ruled exercise-book page with lines of handwriting
	var w := 192
	var h := 256
	var img := Image.create(w, h, true, Image.FORMAT_RGB8)
	var r := RandomNumberGenerator.new()
	r.seed = 1998
	for y in h:
		for x in w:
			var n := r.randf_range(-0.025, 0.025)
			var age := 0.06 * (Vector2(x - w / 2.0, y - h / 2.0).length() / w)
			img.set_pixel(x, y, Color(0.86 + n - age, 0.82 + n - age * 1.2, 0.7 + n - age * 1.6))
	for y in range(30, h - 10, 14):
		for x in w:
			img.set_pixel(x, y, Color(0.62, 0.7, 0.8))
	for x in range(0, h):
		img.set_pixel(22, x, Color(0.8, 0.45, 0.45))
	# handwriting: wobbly ink strokes on the lines
	for y in range(28, h - 24, 14):
		var x := 28.0 + r.randf_range(0, 6)
		var end := w - r.randf_range(10, 60)
		while x < end:
			var word := r.randf_range(8, 26)
			for k in int(word * 2.0):
				var px := int(x + k * 0.5)
				var py := int(y - 4 + sin((x + k) * 0.9) * 2.2 + r.randf_range(-0.8, 0.8))
				if px < w and py > 0 and py < h:
					img.set_pixel(px, py, Color(0.12, 0.13, 0.25))
			x += word + r.randf_range(4, 8)
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


func build_pages(count: int) -> void:
	var used: Array = []
	for id in items:
		used.append((items[id]["node"] as Node3D).global_position)
	var spots: Array = []
	for id in meta["items"]:
		for sp in meta["items"][id]["spots"]:
			var p := v3(sp["pos"])
			var free := true
			for u in used:
				if Vector2(u.x - p.x, u.z - p.z).length() < 1.2:
					free = false
			if free:
				spots.append(p)
	spots.shuffle()
	var tex := _page_texture()
	var qm := QuadMesh.new()
	qm.size = Vector2(0.17, 0.23)
	for p in spots:
		if pages.size() >= count:
			break
		var near := false
		for q in pages:
			if (q["pos"] as Vector3).distance_to(p) < 2.5:
				near = true
		if near:
			continue
		var mi := MeshInstance3D.new()
		mi.mesh = qm
		mi.rotation = Vector3(-PI / 2, rng.randf_range(0, TAU), 0)
		mi.position = p + Vector3(0, 0.006, 0)
		var m := Mats.make("paper", null, Color(0.2, 0.2, 0.2), 1.0, tex)
		mi.set_surface_override_material(0, m)
		model.add_child(mi)
		var page := {"node": mi, "pos": p + Vector3(0, 0.05, 0), "taken": false, "index": pages.size()}
		pages.append(page)
		var l := maxf(_light_at(p), 0.16) * 1.5
		m.set_shader_parameter("flat_light", Vector3(l, l, l))


func find_gate() -> Node3D:
	for nm in nodes:
		if String(nm).to_lower().contains("gate"):
			return nodes[nm]
	return null


# ---------------------------------------------------------------------------------------------- what the player is looking at
func target(cam_pos: Vector3, fwd: Vector3, held: String) -> Dictionary:
	var best := {}
	var best_score := 0.0
	var cands: Array = []
	for id in items:
		var it: Dictionary = items[id]
		if not it["held"]:
			cands.append({"kind": "item", "pos": it["node"].global_position, "label": it["label"], "ref": it, "r": 2.3})
	for k in doors:
		var d: Dictionary = doors[k]
		if d["lock"] == "main":
			continue
		var lab := door_label(d)
		if lab == "Locked":
			lab = "Locked"
		cands.append({"kind": "door", "pos": d["pos"], "label": lab, "ref": d, "r": 2.4})
	for h in hides:
		cands.append({"kind": "hide", "pos": h["pos"] + Vector3(0, 1.1, 0), "label": "Hide", "ref": h, "r": 2.0})
	for pg in pages:
		if not pg["taken"]:
			cands.append({"kind": "page", "pos": pg["pos"], "label": "Diary page", "ref": pg, "r": 2.2})
	if doors.has("door_main") and doors["door_main"]["lock"] == "main":
		for p in planks:
			if not p["gone"]:
				cands.append({"kind": "plank", "pos": p["pos"], "label": "Planks", "ref": p, "r": 2.3})
		if planks_left == 0:
			cands.append({"kind": "padlock", "pos": doors["door_main"]["pos"], "label": "Main Door Lock", "ref": null, "r": 2.3})
		elif true:
			cands.append({"kind": "maindoor", "pos": doors["door_main"]["pos"] + Vector3(0, -0.5, 0), "label": "Main Door", "ref": null, "r": 2.0})
	for c in cands:
		var to: Vector3 = c["pos"] - cam_pos
		var dist := to.length()
		if dist > c["r"] or dist < 0.05:
			continue
		var dot := fwd.dot(to / dist)
		var need := 0.9 if c["kind"] != "door" else 0.8
		if c["kind"] == "page":
			need = 0.88
		if dot < need:
			continue
		var score := dot - dist * 0.03 + (0.03 if c["kind"] in ["item", "page"] else 0.0) + (0.02 if c["kind"] == "plank" else 0.0)
		if score > best_score:
			best_score = score
			best = c
	return best
