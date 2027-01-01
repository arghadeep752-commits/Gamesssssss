extends Node
## The first picture of the game. It is seen at once, while the hotel is loaded.

const Loading := preload("res://hotel/first_start.gd")


func _ready() -> void:
	add_child(Loading.new())
	for i in 3:
		await get_tree().process_frame
	get_tree().change_scene_to_file("res://hotel/hotel.tscn")
