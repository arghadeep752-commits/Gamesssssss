package org.godotengine.editor.gmcp

import android.content.Context
import android.os.Environment
import android.util.Log
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.Deflater
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

/**
 * Copies of the projects as plain zip files in Documents/Gmcp Backups. They are outside the
 * projects and outside the app, so they stay when a project is broken or the app is removed.
 */
internal class GmcpBackups(private val context: Context) {
	class Copy(val file: File, val time: Long, val note: String)

	companion object {
		private const val TAG = "GmcpBackups"
		private const val KEEP_LATEST = 6
		private const val KEEP_DAYS = 5
		private const val FREE = 400L * 1024 * 1024
		private const val MOST = 1024L * 1024 * 1024
		private val SKIP = setOf(".godot", ".git", ".gmcp_trash", ".import")
		// Already compressed, so packing them again only costs time.
		private val PACKED = setOf("png", "jpg", "jpeg", "webp", "ogg", "mp3", "glb", "zip", "apk", "aar", "ttf", "woff2")
		private fun stamp() = SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US)
	}

	private val folder: File
		get() = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Gmcp Backups")

	private fun folderOf(project: File) = File(folder, project.name)

	/** The newest first. */
	fun list(project: File): List<Copy> = folderOf(project).listFiles { f -> f.extension == "zip" }.orEmpty().mapNotNull { file ->
		val name = file.nameWithoutExtension
		val time = runCatching { stamp().parse(name.take(19)) }.getOrNull()?.time ?: return@mapNotNull null
		Copy(file, time, name.drop(19).trim())
	}.sortedByDescending { it.time }

	private fun files(dir: File): List<File> {
		val out = ArrayList<File>()
		fun walk(at: File, depth: Int) {
			if (depth > 24) return
			at.listFiles()?.forEach {
				when {
					it.isDirectory -> if (it.name !in SKIP && !(it.name == "build" && File(it, ".gdignore").exists())) walk(it, depth + 1)
					it.isFile -> out.add(it)
				}
			}
		}
		walk(dir, 0)
		return out
	}

	/** Makes a copy when something has changed since the last one. Returns the copy, or null. */
	@Synchronized
	fun make(project: File, note: String = ""): File? {
		try {
			if (!File(project, "project.godot").isFile) return null
			val all = files(project)
			val old = list(project)
			val changed = all.maxOfOrNull { it.lastModified() } ?: return null
			// The time in the name is without fractions of a second.
			if (note.isEmpty() && old.isNotEmpty() && old.first().time >= changed - 999) return null
			val size = all.sumOf { it.length() }
			val target = folderOf(project)
			if (!target.isDirectory && !target.mkdirs()) return null
			// Never fill the phone: first drop older copies, then do without.
			var spare = old.toMutableList()
			while (target.usableSpace < size + FREE && spare.size > 1) spare = spare.dropLast(1).toMutableList().also { spare.last().file.delete() }
			if (target.usableSpace < size + FREE) {
				Log.w(TAG, "Not enough free storage for a copy of $project")
				return null
			}
			val name = stamp().format(Date()) + if (note.isEmpty()) "" else " $note"
			val part = File(target, "$name.part")
			ZipOutputStream(part.outputStream().buffered(1 shl 16)).use { zip ->
				zip.setLevel(Deflater.BEST_SPEED)
				for (file in all) {
					val entry = ZipEntry("${project.name}/${file.relativeTo(project).path}")
					entry.time = file.lastModified()
					zip.setLevel(if (file.extension.lowercase() in PACKED) Deflater.NO_COMPRESSION else Deflater.BEST_SPEED)
					zip.putNextEntry(entry)
					file.inputStream().use { it.copyTo(zip, 1 shl 16) }
					zip.closeEntry()
				}
			}
			val done = File(target, "$name.zip")
			if (!part.renameTo(done)) {
				part.delete()
				return null
			}
			tidy(project)
			Log.i(TAG, "Copied $project to $done")
			return done
		} catch (e: Exception) {
			// A file may disappear while it is copied. The next time works again.
			Log.w(TAG, "No copy of $project", e)
			folderOf(project).listFiles { f -> f.extension == "part" }?.forEach { it.delete() }
			return null
		}
	}

	/** Keeps the latest copies, the last one of each of the last days, and all with a note. */
	private fun tidy(project: File) {
		val day = SimpleDateFormat("yyyy-MM-dd", Locale.US)
		val days = HashSet<String>()
		var sum = 0L
		list(project).forEachIndexed { index, copy ->
			val first = days.add(day.format(Date(copy.time)))
			sum += copy.file.length()
			val old = index >= KEEP_LATEST && !(first && days.size <= KEEP_DAYS)
			// The two newest always stay, however large the game is.
			if (copy.note.isEmpty() && (old || index >= 2 && sum > MOST)) copy.file.delete()
		}
	}

	/** Unpacks a copy next to the project, under a new name. The project itself is never touched. */
	fun restore(project: File, copy: Copy): File {
		val label = SimpleDateFormat("d MMM HH.mm", Locale.US).format(Date(copy.time))
		var target = File(project.parentFile, "${project.name} ($label)")
		var n = 2
		while (target.exists()) target = File(project.parentFile, "${project.name} ($label) ${n++}")
		val root = target.canonicalPath + File.separator
		ZipFile(copy.file).use { zip ->
			for (entry in zip.entries()) {
				if (entry.isDirectory) continue
				val file = File(target, entry.name.substringAfter('/')).canonicalFile
				if (!file.path.startsWith(root)) continue
				file.parentFile?.mkdirs()
				zip.getInputStream(entry).use { from -> file.outputStream().use { from.copyTo(it, 1 shl 16) } }
				if (entry.time > 0) file.setLastModified(entry.time)
			}
		}
		// Two projects with the same name are hard to tell apart.
		val settings = File(target, "project.godot")
		runCatching {
			val text = settings.readText()
			val name = Regex("""(?m)^config/name="(.*)"[ \t]*$""").find(text) ?: return@runCatching
			settings.writeText(text.replaceRange(name.range, "config/name=\"${name.groupValues[1]} ($label)\""))
		}
		return target
	}
}
