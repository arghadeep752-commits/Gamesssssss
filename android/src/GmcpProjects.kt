package org.godotengine.editor.gmcp

import android.content.Context
import android.os.Environment
import android.util.Log
import java.io.File

/** Finds, creates and prepares Godot projects in the phone storage. */
internal class GmcpProjects(private val context: Context) {
	class Project(val dir: File, val name: String, val godot: String)

	companion object {
		private const val TAG = "GmcpProjects"
		private const val PLUGIN = "res://addons/gmcp/plugin.cfg"
		const val GODOT = "4.8"
		private val SKIP = setOf("Android", "DCIM", "Pictures", "Movies", "Music", "WhatsApp", "addons", "node_modules", "build")
	}

	private val storage: File get() = Environment.getExternalStorageDirectory()

	fun list(): List<Project> {
		val found = ArrayList<Project>()
		walk(storage, 0, found, System.currentTimeMillis() + 8000)
		return found.sortedByDescending { File(it.dir, "project.godot").lastModified() }
	}

	private fun walk(dir: File, depth: Int, out: MutableList<Project>, until: Long) {
		if (depth > 5 || out.size >= 100 || System.currentTimeMillis() > until) return
		val project = read(dir)
		if (project != null) {
			out.add(project)
			return
		}
		dir.listFiles { f -> f.isDirectory && !f.name.startsWith(".") && f.name !in SKIP }?.forEach { walk(it, depth + 1, out, until) }
	}

	fun read(dir: File): Project? {
		val file = File(dir, "project.godot")
		if (!file.isFile) return null
		val text = runCatching { file.readText() }.getOrNull() ?: return null
		val name = Regex("""^config/name="(.*)"\s*$""", RegexOption.MULTILINE).find(text)?.groupValues?.get(1) ?: dir.name
		val godot = when {
			Regex("""^config_version=5\s*$""", RegexOption.MULTILINE).find(text) == null -> "3"
			else -> Regex("""^config/features=PackedStringArray\(.*?"(4\.\d+)"""", RegexOption.MULTILINE).find(text)?.groupValues?.get(1) ?: "4"
		}
		return Project(dir.canonicalFile, name, godot)
	}

	/** The project folder for a path from Claude, or null when it is not a project in the phone storage. */
	fun find(path: String): Project? {
		val dir = runCatching { File(path.removeSuffix("/project.godot")).canonicalFile }.getOrNull() ?: return null
		return if (dir.path.startsWith(storage.canonicalPath + "/")) read(dir) else null
	}

	/** Returns the new project, or throws IllegalArgumentException with a text for Claude. */
	fun create(name: String, renderer: String, portrait: Boolean): Project {
		val title = name.trim().replace(Regex("""["\\\r\n]"""), "").take(60)
		val folder = title.replace(Regex("""[/:*?<>|]"""), " ").replace(Regex("""\s+"""), " ").trim(' ', '.')
		require(folder.isNotEmpty()) { "The project needs a name." }
		val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), folder)
		require(!dir.exists() || dir.list().isNullOrEmpty()) { "The folder $dir already exists. Use open_project or another name." }
		require(dir.isDirectory || dir.mkdirs()) { "Android did not allow creating $dir. The user has to allow \"All files access\" for Gmcp." }
		val feature = mapOf("mobile" to "Mobile", "forward_plus" to "Forward Plus")[renderer] ?: "GL Compatibility"
		val method = if (renderer in setOf("mobile", "forward_plus")) renderer else "gl_compatibility"
		val onPhones = if (method == "forward_plus") "mobile" else method
		File(dir, "icon.svg").writeText(
			"""<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="28" fill="#2b3a55"/><path d="M40 36l52 28-52 28z" fill="#ffd166"/></svg>""" + "\n"
		)
		File(dir, "project.godot").writeText(
			"""
			|; Engine configuration file.
			|
			|config_version=5
			|
			|[application]
			|
			|config/name="$title"
			|config/features=PackedStringArray("$GODOT", "$feature")
			|config/icon="res://icon.svg"
			|
			|[display]
			|
			|window/size/viewport_width=${if (portrait) 720 else 1280}
			|window/size/viewport_height=${if (portrait) 1280 else 720}
			|window/stretch/mode="canvas_items"
			|window/stretch/aspect="expand"
			|window/handheld/orientation=${if (portrait) 1 else 4}
			|
			|[rendering]
			|
			|renderer/rendering_method="$method"
			|renderer/rendering_method.mobile="$onPhones"
			|textures/vram_compression/import_etc2_astc=true
			|
			""".trimMargin()
		)
		return read(dir) ?: throw IllegalArgumentException("Could not write the project to $dir.")
	}

	/** Copies the Gmcp addon into a project and switches it on. Runs before Godot reads the project. */
	fun prepare(dir: File) {
		val project = read(dir) ?: return
		if (project.godot == "3") return
		try {
			val target = File(dir, "addons/gmcp")
			target.mkdirs()
			val names = context.assets.list("gmcp_addon") ?: return
			for (name in names) {
				val bytes = context.assets.open("gmcp_addon/$name").use { it.readBytes() }
				val file = File(target, name)
				if (!file.isFile || !file.readBytes().contentEquals(bytes)) file.writeBytes(bytes)
			}
			enable(File(dir, "project.godot"))
		} catch (e: Exception) {
			Log.e(TAG, "Could not add Gmcp to $dir", e)
		}
	}

	private fun enable(file: File) {
		val text = file.readText()
		if (text.contains("\"$PLUGIN\"")) return
		val list = Regex("""^enabled=PackedStringArray\((.*)\)\s*$""", RegexOption.MULTILINE)
		val section = text.indexOf("[editor_plugins]")
		val match = if (section >= 0) list.find(text, section) else null
		val changed = when {
			match != null -> {
				val old = match.groupValues[1].trim()
				text.replaceRange(match.range, "enabled=PackedStringArray(${if (old.isEmpty()) "" else "$old, "}\"$PLUGIN\")\n")
			}
			section >= 0 -> text.replaceFirst("[editor_plugins]", "[editor_plugins]\n\nenabled=PackedStringArray(\"$PLUGIN\")")
			else -> text.trimEnd() + "\n\n[editor_plugins]\n\nenabled=PackedStringArray(\"$PLUGIN\")\n"
		}
		// Write a copy first, so a crash cannot leave half a file.
		val copy = File(file.path + ".gmcp")
		copy.writeText(changed)
		if (!copy.renameTo(file)) {
			file.writeText(changed)
			copy.delete()
		}
	}

	fun isPortrait(dir: File): Boolean =
		runCatching { Regex("""^window/handheld/orientation=[135]\s*$""", RegexOption.MULTILINE).containsMatchIn(File(dir, "project.godot").readText()) }
			.getOrDefault(false)
}
