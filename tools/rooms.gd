extends SceneTree
# Pictures of the lit rooms, seen from outside through every window, as one large
# picture for hotel/outside/glass.gdshader. Run with a night_look.gdshaderinc
# that returns the plain light, because the glass shader grades it again.
const COLUMNS := 8
const ROWS := 6
const CELL := Vector2i(224, 320)
const AWAY := 2.6
var hotel: Node
var panes: Array
var n := -1
var wait := 0
var view: SubViewport
var cam: Camera3D
var all := Image.create_empty(COLUMNS * CELL.x, ROWS * CELL.y, false, Image.FORMAT_RGB8)

func _initialize() -> void:
	for pane: Array in JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("TOOLS") + "/panes.json")):
		if pane[5]:
			panes.append(pane)
	hotel = load("res://hotel/hotel.tscn").instantiate()
	root.add_child(hotel)
	view = SubViewport.new()
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	view.msaa_3d = Viewport.MSAA_2X
	root.add_child(view)
	cam = Camera3D.new()
	cam.environment = Environment.new()
	cam.environment.background_mode = Environment.BG_COLOR
	cam.environment.background_color = Color.BLACK
	view.add_child(cam)

func at(v: Array) -> Vector3:
	return Vector3(v[0], v[2], -v[1])

func _process(_delta: float) -> bool:
	wait += 1
	if wait < 10:
		return false
	if n < 0:
		view.world_3d = root.world_3d
		root.disable_3d = true
		hotel.process_mode = Node.PROCESS_MODE_DISABLED
		hotel.get_node("Enemies").hide()
		hotel.get_node("Outside").hide()
		hotel.get_node("Player").hide()
		hotel.get_node("Player/HUD").hide()
		for item in hotel.find_children("*", "RigidBody3D", true, false):
			item.hide()
		for part: String in hotel._parts:
			hotel._parts[part].visible = true
		for door: Node3D in hotel.get_node("Doors").get_children():
			door.visible = true
	else:
		var picture := view.get_texture().get_image()
		picture.convert(Image.FORMAT_RGB8)
		picture.resize(CELL.x, CELL.y, Image.INTERPOLATE_LANCZOS)
		all.blit_rect(picture, Rect2i(Vector2i.ZERO, CELL), Vector2i((n % COLUMNS) * CELL.x, (ROWS - 1 - n / COLUMNS) * CELL.y))
		print(n)
	n += 1
	if n >= panes.size():
		all.save_png(OS.get_environment("OUT"))
		print("rooms ", panes.size())
		return true
	var pane: Array = panes[n]
	var normal := at(pane[1])
	view.size = Vector2i(roundi(400.0 * pane[3] / pane[4]), 400)
	cam.global_transform = Transform3D(Basis.looking_at(-normal), at(pane[0]) + normal * AWAY)
	var near := AWAY + 0.24
	cam.set_frustum(pane[4] * near / AWAY, Vector2.ZERO, near, 60.0)
	wait = 7
	return false
