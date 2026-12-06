class_name Girl
extends RodinActor
## The girl you play, seen in the cutscenes (a Hyper3D Rodin character, rigged and animated by Rodin).

const MODEL := "res://assets/models/girl.glb"
const HEIGHT := 1.5
const CLIPS := {
	"idle": ["human_000093", 0.0, 0.0],        # standing idle
	"sad": ["human_000050", 0.0, 0.0],         # head bowed
	"tiptoe": ["human_000086", 0.0, 0.0],      # sneaking on tiptoe
	"walk": ["human_000089", 0.0, 0.0],
	"sprint": ["human_000067", 0.0, 0.0],      # running flat out
	"run_back": ["human_000045", 0.0, 0.0],    # running, looking back over the shoulder
	"turn_run": ["human_000078", 0.0, 0.0],    # turning round and breaking into a run
	"jog": ["human_000029", 0.0, 0.0],
	"hit": ["human_000026", 0.0, 0.0],         # struck on the head
	"fall": ["human_000074", 0.0, 0.0],        # sinking to her knees and falling forward
}
const LOOPS := ["idle", "sad", "tiptoe", "walk", "sprint", "run_back", "jog"]

var audio = null
var _step := 0.0


func build() -> bool:
	if not load_model(MODEL, HEIGHT, CLIPS, LOOPS):
		return false
	play("idle")
	return true


func move_on(dt: float, dir: Vector3, speed: float, turn := 9.0) -> void:
	## moves along dir at speed (m/s), turning to face it; footsteps follow the distance covered
	dir.y = 0.0
	if dir.length() < 0.001:
		return
	dir = dir.normalized()
	global_position += dir * speed * dt
	rotation.y = lerp_angle(rotation.y, atan2(-dir.x, -dir.z), clampf(dt * turn, 0.0, 1.0))
	_step += speed * dt
	var stride := 0.75 if speed < 2.0 else (1.15 if speed < 4.0 else 1.6)
	if _step > stride:
		_step = 0.0
		if audio:
			audio.play3d("footstep_%d" % randi_range(1, 6), global_position, -4.0 if speed > 3.0 else -9.0, randf_range(1.0, 1.15))
