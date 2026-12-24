extends RefCounted
## Turns the plain JSON values Claude sends into Godot values, and back.

var problems: PackedStringArray = []


## Sets a property from JSON. Returns the new value, or null with an entry in problems.
func prepare(target: Object, path: String, json: Variant) -> Variant:
	var info := find_property(target, path)
	if info.is_empty():
		problems.append(_unknown(target, path))
		return null
	return convert_value(json, info, "%s.%s" % [target.get_class(), path])


## The property list entry for "size" or "material_override:albedo_color" or "position:x".
func find_property(target: Object, path: String) -> Dictionary:
	var parts := path.split(":")
	var object := target
	for i in parts.size():
		var found := {}
		for p in object.get_property_list():
			if p["name"] == parts[i] and not (p["usage"] & (PROPERTY_USAGE_CATEGORY | PROPERTY_USAGE_GROUP | PROPERTY_USAGE_SUBGROUP)):
				found = p
				break
		if found.is_empty():
			# Shader parameters, theme overrides and similar are not always listed.
			if parts[i].contains("/"):
				return {"name": parts[i], "type": typeof(object.get(parts[i])), "hint": 0, "hint_string": "", "class_name": &"", "usage": 0}
			return {}
		if i == parts.size() - 1:
			return found
		var value: Variant = object.get(parts[i])
		if value is Object and value != null:
			object = value
		elif i == parts.size() - 2:
			# A part of a built-in type: x, y, z, r, g, b, a, origin, basis...
			var piece: Variant = target.get_indexed(NodePath(path))
			return {} if piece == null else {"name": parts[i + 1], "type": typeof(piece), "hint": 0, "hint_string": "", "class_name": &"", "usage": 0}
		else:
			return {}
	return {}


func _unknown(target: Object, path: String) -> String:
	var wanted := path.get_slice(":", 0)
	var close: Array = []
	for p in target.get_property_list():
		var usage: int = p["usage"]
		if not (usage & (PROPERTY_USAGE_EDITOR | PROPERTY_USAGE_SCRIPT_VARIABLE)) or usage & (PROPERTY_USAGE_CATEGORY | PROPERTY_USAGE_GROUP | PROPERTY_USAGE_SUBGROUP):
			continue
		var score: float = wanted.similarity(p["name"])
		if score > 0.45 or str(p["name"]).contains(wanted):
			close.append([score, p["name"]])
	close.sort_custom(func(a: Array, b: Array) -> bool: return a[0] > b[0])
	var names: PackedStringArray = []
	for c in close.slice(0, 5):
		names.append(c[1])
	var text := "%s has no property \"%s\"." % [target.get_class(), path]
	return text + (" Similar: %s." % ", ".join(names) if names.size() > 0 else "")


func convert_value(json: Variant, info: Dictionary, label: String) -> Variant:
	var type: int = info.get("type", TYPE_NIL)
	var hint: int = info.get("hint", 0)
	var hint_string := str(info.get("hint_string", ""))
	if json == null:
		return null if type in [TYPE_NIL, TYPE_OBJECT] else type_convert(null, type)

	# "Vector3(1, 2, 3)" and friends
	if json is String and type not in [TYPE_STRING, TYPE_STRING_NAME, TYPE_NODE_PATH, TYPE_OBJECT, TYPE_NIL]:
		if RegEx.create_from_string("^[A-Z][A-Za-z0-9]+\\(.*\\)$").search(json) != null and not json.contains("Object(") and not json.contains("Resource("):
			var parsed: Variant = str_to_var(json)
			if typeof(parsed) == type:
				return parsed

	match type:
		TYPE_NIL:
			return guess(json, label)
		TYPE_BOOL:
			return json if json is bool else bool(json) if json is float or json is int else str(json).to_lower() == "true"
		TYPE_INT:
			if json is String and not json.is_valid_int():
				var number := _enum_value(json, hint, hint_string)
				if number == -999999:
					problems.append("%s: \"%s\" is not one of %s." % [label, json, hint_string])
					return null
				return number
			return int(json)
		TYPE_FLOAT:
			return float(json)
		TYPE_STRING, TYPE_STRING_NAME, TYPE_NODE_PATH:
			return type_convert(str(json), type)
		TYPE_COLOR:
			return _color(json, label)
		TYPE_OBJECT:
			return _resource(json, info, label)
		TYPE_ARRAY:
			return _array(json, hint_string, label)
		TYPE_DICTIONARY:
			return json if json is Dictionary else _bad(label, "an object")
		TYPE_TRANSFORM3D, TYPE_TRANSFORM2D:
			if json is Dictionary:
				return _transform(json, type)
	var numbers := _numbers(json)
	var want: int = {
		TYPE_VECTOR2: 2, TYPE_VECTOR2I: 2, TYPE_VECTOR3: 3, TYPE_VECTOR3I: 3, TYPE_VECTOR4: 4, TYPE_VECTOR4I: 4,
		TYPE_RECT2: 4, TYPE_RECT2I: 4, TYPE_QUATERNION: 4, TYPE_PLANE: 4, TYPE_AABB: 6, TYPE_BASIS: 9,
		TYPE_TRANSFORM2D: 6, TYPE_TRANSFORM3D: 12,
	}.get(type, 0)
	if want > 0:
		if numbers.size() == 1 and type in [TYPE_VECTOR2, TYPE_VECTOR3, TYPE_VECTOR2I, TYPE_VECTOR3I]:
			while numbers.size() < want:
				numbers.append(numbers[0])
		if numbers.size() != want:
			return _bad(label, "%d numbers" % want)
		return _from_numbers(type, numbers)
	if type >= TYPE_PACKED_BYTE_ARRAY and json is Array:
		return _packed(type, json, label)
	return json


## No type information: use what the JSON looks like.
func guess(json: Variant, label: String) -> Variant:
	if json is Dictionary and json.has("_type"):
		return _resource(json, {}, label)
	if json is String and json.begins_with("res://") and ResourceLoader.exists(json):
		return load(json)
	if json is float and json == floorf(json) and absf(json) < 1e15:
		return int(json)
	return json


func _bad(label: String, wanted: String) -> Variant:
	problems.append("%s needs %s." % [label, wanted])
	return null


func _numbers(json: Variant) -> Array[float]:
	var out: Array[float] = []
	if json is float or json is int:
		out.append(float(json))
	elif json is Array:
		for item in json:
			if item is Array:
				out.append_array(_numbers(item))
			elif item is float or item is int:
				out.append(float(item))
	elif json is Dictionary:
		for key in ["x", "y", "z", "w"]:
			if json.has(key):
				out.append(float(json[key]))
		if json.has("width") and json.has("height"):
			out.append(float(json["width"]))
			out.append(float(json["height"]))
	return out


func _from_numbers(type: int, n: Array[float]) -> Variant:
	match type:
		TYPE_VECTOR2: return Vector2(n[0], n[1])
		TYPE_VECTOR2I: return Vector2i(int(n[0]), int(n[1]))
		TYPE_VECTOR3: return Vector3(n[0], n[1], n[2])
		TYPE_VECTOR3I: return Vector3i(int(n[0]), int(n[1]), int(n[2]))
		TYPE_VECTOR4: return Vector4(n[0], n[1], n[2], n[3])
		TYPE_VECTOR4I: return Vector4i(int(n[0]), int(n[1]), int(n[2]), int(n[3]))
		TYPE_RECT2: return Rect2(n[0], n[1], n[2], n[3])
		TYPE_RECT2I: return Rect2i(int(n[0]), int(n[1]), int(n[2]), int(n[3]))
		TYPE_QUATERNION: return Quaternion(n[0], n[1], n[2], n[3]).normalized()
		TYPE_PLANE: return Plane(n[0], n[1], n[2], n[3])
		TYPE_AABB: return AABB(Vector3(n[0], n[1], n[2]), Vector3(n[3], n[4], n[5]))
		TYPE_BASIS: return Basis(Vector3(n[0], n[1], n[2]), Vector3(n[3], n[4], n[5]), Vector3(n[6], n[7], n[8]))
		TYPE_TRANSFORM2D: return Transform2D(Vector2(n[0], n[1]), Vector2(n[2], n[3]), Vector2(n[4], n[5]))
		TYPE_TRANSFORM3D:
			return Transform3D(Vector3(n[0], n[1], n[2]), Vector3(n[3], n[4], n[5]), Vector3(n[6], n[7], n[8]), Vector3(n[9], n[10], n[11]))
	return null


func _transform(json: Dictionary, type: int) -> Variant:
	if type == TYPE_TRANSFORM2D:
		var o := _numbers(json.get("origin", [0, 0]))
		var s := _numbers(json.get("scale", [1, 1]))
		return Transform2D(deg_to_rad(float(json.get("rotation_degrees", 0))), Vector2(s[0], s[-1]), 0.0, Vector2(o[0], o[-1]))
	var origin := _numbers(json.get("origin", [0, 0, 0]))
	var turn := _numbers(json.get("rotation_degrees", [0, 0, 0]))
	var size := _numbers(json.get("scale", [1, 1, 1]))
	if origin.size() != 3 or turn.size() != 3 or size.size() != 3:
		return _bad("transform", "origin, rotation_degrees and scale with 3 numbers each")
	var basis := Basis.from_euler(Vector3(deg_to_rad(turn[0]), deg_to_rad(turn[1]), deg_to_rad(turn[2])))
	return Transform3D(basis.scaled_local(Vector3(size[0], size[1], size[2])), Vector3(origin[0], origin[1], origin[2]))


func _color(json: Variant, label: String) -> Variant:
	if json is String:
		if Color.html_is_valid(json):
			return Color.html(json)
		var named := Color.from_string(json, Color(-1, -1, -1))
		return named if named.r >= 0 else _bad(label, "a color like \"#ff8800\"")
	var n := _numbers(json)
	if json is Dictionary:
		n = [float(json.get("r", 0)), float(json.get("g", 0)), float(json.get("b", 0)), float(json.get("a", 1))]
	if n.size() == 3:
		n.append(1.0)
	return Color(n[0], n[1], n[2], n[3]) if n.size() == 4 else _bad(label, "a color like \"#ff8800\" or [r,g,b,a]")


## "Disabled,Fixed:2" or a class enum such as "CollisionObject3D.DisableMode"
func _enum_value(name: String, hint: int, hint_string: String) -> int:
	var wanted := name.to_lower().replace("_", " ").strip_edges()
	if hint == PROPERTY_HINT_ENUM or hint == PROPERTY_HINT_FLAGS:
		var next := 0
		for part in hint_string.split(","):
			var pieces := part.rsplit(":", true, 1)
			if pieces.size() == 2 and pieces[1].is_valid_int():
				next = pieces[1].to_int()
			var title := pieces[0].to_lower().strip_edges()
			if title == wanted or wanted.ends_with(" " + title):
				return next
			next += 1
	return -999999


func _array(json: Variant, hint_string: String, label: String) -> Variant:
	if json is not Array:
		return _bad(label, "a list")
	# "24/17:Texture2D" means objects of a class, "5:" means Vector2.
	var kind := hint_string.get_slice(":", 0).get_slice("/", 0)
	var info := {"type": kind.to_int() if kind.is_valid_int() else TYPE_NIL, "class_name": hint_string.get_slice(":", 1)}
	var out := []
	for i in json.size():
		out.append(convert_value(json[i], info, "%s[%d]" % [label, i]))
	return out


func _packed(type: int, json: Array, label: String) -> Variant:
	var item: int = {
		TYPE_PACKED_VECTOR2_ARRAY: TYPE_VECTOR2, TYPE_PACKED_VECTOR3_ARRAY: TYPE_VECTOR3,
		TYPE_PACKED_VECTOR4_ARRAY: TYPE_VECTOR4, TYPE_PACKED_COLOR_ARRAY: TYPE_COLOR,
	}.get(type, TYPE_NIL)
	if item == TYPE_NIL:
		return type_convert(json, type)
	# A flat list of numbers is fine too.
	var width := 2 if item == TYPE_VECTOR2 else 3 if item == TYPE_VECTOR3 else 4
	if item != TYPE_COLOR and not json.is_empty() and json[0] is float and json.size() % width == 0:
		var grouped := []
		for i in range(0, json.size(), width):
			grouped.append(json.slice(i, i + width))
		json = grouped
	var out := []
	for i in json.size():
		out.append(convert_value(json[i], {"type": item}, "%s[%d]" % [label, i]))
	return null if out.has(null) else type_convert(out, type)


func _resource(json: Variant, info: Dictionary, label: String) -> Variant:
	var wanted := str(info.get("class_name", ""))
	if wanted.is_empty() and info.get("hint", 0) == PROPERTY_HINT_RESOURCE_TYPE:
		wanted = str(info.get("hint_string", ""))
	if json is String:
		if json.is_empty():
			return null
		var path: String = json if json.begins_with("res://") or json.begins_with("uid://") else "res://" + json
		if not ResourceLoader.exists(path):
			return _bad(label, "a file that exists, %s does not" % path)
		var loaded := load(path)
		if loaded == null or not _fits(loaded, wanted):
			return _bad(label, "a %s, %s is something else" % [wanted if not wanted.is_empty() else "resource", path])
		return loaded
	if json is not Dictionary:
		return _bad(label, "a \"res://\" path or {\"_type\": ...}")
	var type := str(json.get("_type", wanted))
	if not ClassDB.class_exists(type) or not ClassDB.is_parent_class(type, "Resource") or not ClassDB.can_instantiate(type):
		return _bad(label, "a resource class in \"_type\", \"%s\" is not one" % type)
	var made: Resource = ClassDB.instantiate(type)
	if not _fits(made, wanted):
		return _bad(label, "a %s, not a %s" % [wanted, type])
	for key: String in json:
		if key == "_type":
			continue
		var before := problems.size()
		var value: Variant = prepare(made, key, json[key])
		if problems.size() == before:
			made.set_indexed(NodePath(key), value) if key.contains(":") else made.set(key, value)
	return made


func _fits(object: Object, wanted: String) -> bool:
	if wanted.is_empty():
		return true
	for option in wanted.split(","):
		if not ClassDB.class_exists(option) or object.is_class(option.strip_edges()):
			return true
	return false


## A short text for any value.
static func pretty(value: Variant) -> String:
	if value is Resource:
		return value.resource_path if not value.resource_path.is_empty() and not value.resource_path.contains("::") else "<%s>" % value.get_class()
	if value is Node:
		return "<%s \"%s\">" % [value.get_class(), value.name]
	if value is Object:
		return "<%s>" % value.get_class() if is_instance_valid(value) else "<freed>"
	if value is float:
		return String.num(value, 4)
	if value is Array:
		var parts: PackedStringArray = []
		for item in value.slice(0, 20):
			parts.append(pretty(item))
		return "[%s%s]" % [", ".join(parts), ", ..." if value.size() > 20 else ""]
	if value is String or value is StringName:
		return JSON.stringify(str(value).left(300))
	return var_to_str(value).left(400)
