extends Node3D
## Leads the enemies below this node: the map they walk on, whose turn it is at
## the lift, the music of the chase, and what happens when the player is caught.

const Enemy := preload("res://enemies/enemy.gd")
const WALK_MAP: NavigationMesh = preload("res://enemies/walk_map.res")
const MUSIC: AudioStream = preload("res://enemies/chase_music.mp3")
const MUSIC_VOLUME := -9.0
## The last seconds of the music only fade away, so it starts again before them.
const MUSIC_END := 110.9

## Rooms of the patrol: [x from, x to, z from, z to, height]
const ROOMS := {
	"lobby": [-9.0, 9.0, -5.0, 15.0, 0.0], "restaurant": [-22.0, -9.4, -3.0, 15.0, 0.0],
	"kitchen": [-22.0, -9.4, -15.0, -3.4, 0.0], "storage": [-9.0, 9.0, -15.0, -11.4, 0.0],
	"library": [9.4, 22.0, -15.0, -3.4, 0.0], "lounge": [9.4, 22.0, -3.0, 15.0, 0.0],
	"corridor west": [-22.0, -5.0, -5.0, -1.9, 4.4], "corridor east": [5.0, 22.0, -5.0, -1.9, 4.4],
	"room 101": [-22.0, -11.2, -1.5, 8.0, 4.4], "room 103": [0.2, 10.8, -1.5, 8.0, 4.4],
	"room 106": [-13.3, -4.9, -15.0, -5.4, 4.4], "room 107": [8.5, 22.0, -15.0, -5.4, 4.4],
	"basement west": [-8.0, 11.0, -5.0, 11.0, -3.6], "basement east": [11.0, 22.0, -5.0, 11.0, -3.6],
	"front garden": [-20.0, 20.0, 18.0, 43.0, -0.45], "back garden": [-20.0, 28.0, -26.0, -16.5, -0.45],
	"west garden": [-33.0, -23.5, -20.0, 36.0, -0.45], "east garden": [23.5, 33.0, -16.0, 36.0, -0.45],
}

var player: CharacterBody3D
var doors: Node3D
var lift: Node3D
var lamps: Node3D

var _map: RID
var _region: RID
## room: places in it that can be reached
var _places := {}
## room: when an enemy was sent there the last time
var _visited := {}
var _time := 0.0
var _enemies: Array[Enemy] = []
var _lift_user: Enemy
## The last ride of the player: when it was, where he went afterwards.
var _rode := -100.0
var _rode_to := Vector3.ZERO
var _ready_to_hunt := false
var _spawn: Transform3D
var _music := AudioStreamPlayer.new()
var _dark := ColorRect.new()
var _fall := preload("res://player/fall.gd").new()
var _wake := preload("res://player/wake_up.gd").new()
var _loading := preload("res://hotel/first_start.gd").new()
## Where the player lies in bed, and the door of that room.
var _bed: Node3D
var _bedroom_door: Node3D


func _ready() -> void:
	_map = NavigationServer3D.map_create()
	NavigationServer3D.map_set_cell_size(_map, WALK_MAP.cell_size)
	NavigationServer3D.map_set_cell_height(_map, WALK_MAP.cell_height)
	NavigationServer3D.map_set_active(_map, true)
	_region = NavigationServer3D.region_create()
	NavigationServer3D.region_set_navigation_mesh(_region, WALK_MAP)
	NavigationServer3D.region_set_map(_region, _map)
	_music.stream = MUSIC
	add_child(_music)
	add_child(_fall)
	var screen := CanvasLayer.new()
	screen.layer = 5
	add_child(screen)
	_dark.color = Color(0, 0, 0, 0)
	_dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	screen.add_child(_dark)
	for child in get_children():
		if child is Enemy:
			_enemies.append(child)
	_find_places()
	# The game starts in bed, with the eyes shut until everything is ready.
	var hotel := get_parent()
	player = hotel.player
	doors = hotel.get_node("Doors")
	lift = hotel.get_node("Lift")
	lamps = hotel.get_node("NightLights")
	_bed = hotel.get_node("Bed")
	_spawn = player.global_transform
	add_child(_wake)
	add_child(_loading)
	_hold_player()
	_wake.lie_down(player, _bed)
	# The hotel builds its doors and the lift first.
	await get_tree().physics_frame
	await get_tree().physics_frame
	_bedroom_door = doors.get_node("Door103")
	# Loading the map takes a few steps. Before that every way ends at zero.
	var some_place: Vector3 = _places["corridor west"][0]
	while NavigationServer3D.map_get_iteration_id(_map) == 0 \
			or NavigationServer3D.map_get_closest_point(_map, some_place).distance_to(some_place) > 1.0:
		await get_tree().physics_frame
	for enemy in _enemies:
		lift.others.append(enemy)
		enemy.set_home(NavigationServer3D.map_get_closest_point(_map, enemy.global_position))
		enemy.reset()
	_wake.make_cover(hotel.get_node("Model"))
	await _loading.prepare(hotel)
	await _wake.play(get_parent().get_node("Model"))
	_let_player_go()
	_ready_to_hunt = true
	hotel.get_node("Mission").tell()


func _exit_tree() -> void:
	NavigationServer3D.free_rid(_region)
	NavigationServer3D.free_rid(_map)


func _physics_process(delta: float) -> void:
	if not _ready_to_hunt:
		return
	_time += delta
	if player_in_lift() and lift.moving:
		_rode = _time
	if _time - _rode < 3.5:
		_rode_to = player.global_position
	for enemy in _enemies:
		enemy.act(delta)


func _process(delta: float) -> void:
	_dark.visible = _dark.color.a > 0.0
	var chase := false
	for enemy in _enemies:
		chase = chase or enemy.is_chasing() or enemy.state == Enemy.State.HIT
	if chase:
		if not _music.playing:
			_music.play()
		_music.volume_db = move_toward(_music.volume_db, MUSIC_VOLUME, delta * 60.0)
		if _music.get_playback_position() > MUSIC_END:
			_music.play()
	elif _music.playing:
		_music.volume_db -= delta * 14.0
		if _music.volume_db < -50.0:
			_music.stop()
	else:
		_music.volume_db = MUSIC_VOLUME


# ---- The map ----

## Sorts the walkable places into the rooms.
func _find_places() -> void:
	var points := WALK_MAP.get_vertices()
	for room: String in ROOMS:
		_places[room] = []
		_visited[room] = -1000.0
	for i in WALK_MAP.get_polygon_count():
		var polygon := WALK_MAP.get_polygon(i)
		var middle := Vector3.ZERO
		for corner in polygon:
			middle += points[corner]
		middle /= polygon.size()
		var area := 0.0
		for k in range(1, polygon.size() - 1):
			area += (points[polygon[k]] - points[polygon[0]]).cross(points[polygon[k + 1]] - points[polygon[0]]).length() * 0.5
		if area < 0.5:
			continue
		for room: String in ROOMS:
			var box: Array = ROOMS[room]
			if middle.x > box[0] and middle.x < box[1] and middle.z > box[2] and middle.z < box[3] and absf(middle.y - box[4]) < 0.4:
				_places[room].append(middle)


func find_path(from: Vector3, to: Vector3) -> PackedVector3Array:
	return NavigationServer3D.map_get_path(_map, from, to, true)


## A place in one of the rooms where no enemy has been for the longest time.
func next_place(enemy: Enemy) -> Vector3:
	var best := ""
	var best_score := -INF
	for room: String in ROOMS:
		if _places[room].is_empty():
			continue
		var middle := Vector3((ROOMS[room][0] + ROOMS[room][1]) * 0.5, ROOMS[room][4], (ROOMS[room][2] + ROOMS[room][3]) * 0.5)
		var away := enemy.global_position.distance_to(middle) + absf(enemy.global_position.y - middle.y) * 3.0
		var score := minf(_time - _visited[room], 400.0) - away * 2.5 + randf() * 45.0
		if score > best_score:
			best_score = score
			best = room
	_visited[best] = _time
	return _places[best].pick_random()


## Another place in the same part of the hotel, not far away.
func place_near(at: Vector3) -> Vector3:
	var best := at
	for i in 12:
		var room: String = _places.keys().pick_random()
		if _places[room].is_empty():
			continue
		var place: Vector3 = _places[room].pick_random()
		var away := place.distance_to(at)
		if absf(place.y - at.y) < 1.0 and away > 2.0 and away < 9.0:
			best = place
	return best


func is_basement(at: Vector3) -> bool:
	return at.y < -1.8


## Number of the floor for the lift.
func floor_of(at: Vector3) -> int:
	return 0 if is_basement(at) else (2 if at.y > 2.2 else 1)


## Height of the floor below a place.
func ground(at: Vector3, height: float) -> float:
	var ray := PhysicsRayQueryParameters3D.create(Vector3(at.x, height + 0.9, at.z), Vector3(at.x, height - 1.2, at.z), 1, [player.get_rid()])
	var hit := get_world_3d().direct_space_state.intersect_ray(ray)
	return hit.position.y if not hit.is_empty() else height


## True when no wall, door or furniture is between two places.
func is_free(from: Vector3, to: Vector3) -> bool:
	var ray := PhysicsRayQueryParameters3D.create(from, to, 1, [player.get_rid()])
	return get_world_3d().direct_space_state.intersect_ray(ray).is_empty()


## Slows down the one behind when both walk into the same direction.
func pace(enemy: Enemy, direction: Vector3) -> float:
	for other in _enemies:
		if other == enemy:
			continue
		var way := other.global_position - enemy.global_position
		if way.length() < 1.1 and way.normalized().dot(direction) > 0.5 and (-other.global_basis.z).dot(direction) > 0.3:
			return 0.35
	return 1.0


# ---- The lift ----

func take_lift(enemy: Enemy) -> bool:
	if _lift_user == null:
		_lift_user = enemy
	return _lift_user == enemy


func free_lift(enemy: Enemy) -> void:
	if _lift_user == enemy:
		_lift_user = null


func player_in_lift() -> bool:
	return lift.is_inside(player.global_position)


## True when the player got away with the lift and this enemy was near enough to
## notice it.
func left_by_lift(enemy: Enemy) -> bool:
	var here := enemy.global_position
	if Vector2(here.x - 7.0, here.z + 4.1).length() > 16.0:
		return false
	if player_in_lift():
		return true
	return _time - _rode < 8.0 and floor_of(player.global_position) != floor_of(here)


## The floor where he got out, and the place he went to from there.
func ride_floor() -> int:
	return floor_of(_rode_to)


func ride_place() -> Vector3:
	return NavigationServer3D.map_get_closest_point(_map, _rode_to)


# ---- Hiding ----

func nearest_to(at: Vector3) -> float:
	var nearest := INF
	for enemy in _enemies:
		nearest = minf(nearest, enemy.global_position.distance_to(at))
	return nearest


## True while one of them runs after the player and has him in view.
func is_watched() -> bool:
	return _enemies.any(func(enemy: Enemy) -> bool: return enemy.is_watching())


# ---- The end of the game ----

## Nobody hunts any more, and the player only watches.
func stop_for_good() -> void:
	_ready_to_hunt = false
	player.get_node("Head/Camera3D/Arm").cancel()
	_hold_player()
	for enemy in _enemies:
		enemy.hold()


## Puts every enemy to one of the places. All look at the same point.
func stand_in_front(places: Array, at: Vector3) -> void:
	for i in _enemies.size():
		_enemies[i].stand_at(places[i], at)


func keep_lit(delta: float) -> void:
	for enemy in _enemies:
		enemy.act(delta)


# ---- Caught ----

func catch_player(enemy: Enemy) -> void:
	if not _ready_to_hunt:
		return
	_ready_to_hunt = false
	var head: Node3D = player.get_node("Head")
	if player.hiding_place != null:
		player.hiding_place.throw_out()
	get_parent().get_node("Mission").stop_typing()
	head.get_node("Camera3D/Arm").cancel()
	head.get_node("Camera3D/Hand").drop()
	_hold_player()
	for other in _enemies:
		if other != enemy:
			other.hold()
	enemy.hit(player.global_position)
	# The player is turned to the one who caught him.
	var way := enemy.face_position() - head.global_position
	var yaw := player.rotation.y + angle_difference(player.rotation.y, atan2(-way.x, -way.z))
	var pitch := atan2(way.y, Vector2(way.x, way.z).length())
	var turn := create_tween().set_parallel().set_trans(Tween.TRANS_SINE)
	turn.tween_property(player, "rotation:y", yaw, 0.25)
	turn.tween_property(head, "rotation:x", pitch, 0.25)
	await get_tree().create_timer(enemy.hit_moment).timeout
	# The hit: he goes down, sees his attacker from the floor, and passes out.
	await _fall.play(player, enemy.global_position)
	await get_tree().create_timer(0.7).timeout
	await create_tween().tween_property(_dark, "color", Color(0, 0, 0, 1), 0.9).finished
	_spawn_again(head)
	# He wakes up in his bed again.
	_dark.color = Color(0, 0, 0, 0)
	await _wake.play(get_parent().get_node("Model"))
	_let_player_go()
	_ready_to_hunt = true


func _spawn_again(head: Node3D) -> void:
	_music.stop()
	player.global_transform = _spawn
	head.transform = Transform3D.IDENTITY
	player.stand()
	for enemy in _enemies:
		enemy.reset()
	_bedroom_door.shut_now()
	_wake.lie_down(player, _bed)


## The player cannot move, and no buttons are shown.
func _hold_player() -> void:
	var controls: Control = player.get_node("HUD/TouchControls")
	player.stop()
	controls.let_go()
	controls.process_mode = Node.PROCESS_MODE_DISABLED
	controls.hide()
	lift.get_node("Screen/Buttons").hide()


func _let_player_go() -> void:
	var controls: Control = player.get_node("HUD/TouchControls")
	controls.process_mode = Node.PROCESS_MODE_INHERIT
	controls.show()
	lift.get_node("Screen/Buttons").show()
	player.set_physics_process(true)
