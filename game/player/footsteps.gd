extends AudioStreamPlayer
## Footsteps while the player walks, from the same distance he really covers.
## Like in Unity: one of the sounds at random, but never the same one twice.

@export var sounds: Array[AudioStream] = []
## Metres between two steps.
@export var step_length := 1.24
@export var step_length_crouching := 0.95
## Quieter while he creeps, in decibels.
@export var crouch_volume := -11.0

var _way := 0.0
var _loud := 0.0
var _last := -1

@onready var _player: CharacterBody3D = owner


func _ready() -> void:
	_loud = volume_db


func _physics_process(delta: float) -> void:
	var speed := Vector2(_player.velocity.x, _player.velocity.z).length()
	if not _player.is_physics_processing() or not _player.is_on_floor() or speed < 0.15:
		# The first step is heard soon after he starts to walk.
		_way = step_length * 0.6
		return
	# What he really moved: walking against a wall makes no steps.
	var moved := _player.get_position_delta()
	_way += minf(Vector2(moved.x, moved.z).length(), speed * delta * 1.5)
	if _way >= (step_length_crouching if _player.is_crouching else step_length):
		_way = 0.0
		_step(_player.is_crouching)


## One step. soft: with little weight on the foot.
func _step(soft: bool) -> void:
	if sounds.is_empty():
		return
	var next := randi() % sounds.size()
	if next == _last:
		next = (next + 1 + randi() % maxi(sounds.size() - 1, 1)) % sounds.size()
	_last = next
	stream = sounds[next]
	volume_db = _loud + (crouch_volume if soft else 0.0)
	pitch_scale = randf_range(0.95, 1.05)
	play()
