package com.arghadeep.autopalax

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ResolveInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.util.zip.ZipInputStream

/** Project files: those that Claude writes, and those that were shared from Alight Motion. */
class Projects(private val context: Context) {
    val dir: File get() = File(context.filesDir, "projects").apply { mkdirs() }

    fun list(): List<File> = dir.listFiles().orEmpty().filter { it.isFile }.sortedByDescending { it.lastModified() }

    fun find(name: String): File = File(dir, fileName(name)).takeIf { it.isFile }
        ?: throw Refused("There is no project file \"$name\". " + list().let { if (it.isEmpty()) "There are none yet." else "There are: " + it.joinToString(", ") { f -> f.nameWithoutExtension } + "." })

    fun write(name: String, xml: String): File = File(dir, fileName(name)).also { file ->
        val temp = File(context.cacheDir, "project.new")
        temp.writeText(xml.trim() + "\n")
        if (!temp.renameTo(file)) { file.writeText(temp.readText()); temp.delete() }
    }

    fun check(xml: String): ProjectCheck.Result = ProjectCheck.check(xml) { address ->
        try {
            context.contentResolver.openAssetFileDescriptor(Uri.parse(address), "r")?.close() != null
        } catch (_: SecurityException) {
            true
        } catch (_: Exception) {
            false
        }
    }

    /** What to tell Android so that Alight Motion opens the file. Null when it takes no such files. */
    fun opening(file: File): Array<String>? {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        context.grantUriPermission(Stage.MOTION, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        for (type in TYPES) {
            val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type)
            takes(view)?.let { return arrayOf("-a", Intent.ACTION_VIEW, "-d", uri.toString(), "-t", type, "-n", it.flattenToString(), "-f", Stage.NEW_TASK) }
        }
        for (type in TYPES) {
            val send = Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri)
            takes(send)?.let { return arrayOf("-a", Intent.ACTION_SEND, "-t", type, "--eu", Intent.EXTRA_STREAM, uri.toString(), "-n", it.flattenToString(), "-f", Stage.NEW_TASK) }
        }
        return null
    }

    @Suppress("DEPRECATION")
    private fun takes(intent: Intent): ComponentName? {
        val all: List<ResolveInfo> = context.packageManager.queryIntentActivities(intent.setPackage(Stage.MOTION), 0)
        return all.firstOrNull { it.activityInfo.exported }?.activityInfo?.let { ComponentName(it.packageName, it.name) }
    }

    /** Takes a file that another app shares. Packages are zip files with the project inside. Returns its name. */
    fun take(uri: Uri): String {
        val given = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
        val name = (given ?: "shared ${System.currentTimeMillis() / 1000}").substringBeforeLast('.')
        val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
            val head = ByteArray(2)
            val buffered = input.buffered()
            buffered.mark(8)
            buffered.read(head)
            buffered.reset()
            if (head[0] == 'P'.code.toByte() && head[1] == 'K'.code.toByte()) {
                ZipInputStream(buffered).use { zip ->
                    generateSequence { zip.nextEntry }.firstOrNull { it.name.endsWith(".xml", true) } ?: throw Refused("There is no project in this file.")
                    zip.readLimited()
                }
            } else buffered.readLimited()
        } ?: throw Refused("The file cannot be read.")
        val text = String(bytes)
        if (!text.contains("<scene")) throw Refused("This is not an Alight Motion project.")
        return write(free(name), text).nameWithoutExtension
    }

    fun take(text: String): String {
        if (!text.contains("<scene")) throw Refused("This is not an Alight Motion project.")
        return write(free("shared"), text).nameWithoutExtension
    }

    private fun free(name: String): String {
        if (!File(dir, fileName(name)).exists()) return name
        return generateSequence(2) { it + 1 }.map { "$name $it" }.first { !File(dir, fileName(it)).exists() }
    }

    private fun java.io.InputStream.readLimited(): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val n = read(buffer)
            if (n < 0) return out.toByteArray()
            out.write(buffer, 0, n)
            if (out.size() > 20_000_000) throw Refused("This project file is too large.")
        }
    }

    private fun fileName(name: String) = Store.safeName(name.removeSuffix(".xml")) + ".xml"

    private companion object {
        val TYPES = listOf("text/xml", "application/xml", "application/octet-stream", "*/*")
    }
}

/** Auto Palax in the share list of Alight Motion. */
class ReceiveActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val projects = Projects(applicationContext)
        val message = try {
            @Suppress("DEPRECATION")
            val uri = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra(Intent.EXTRA_STREAM)
            val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            val name = when {
                uri != null && uri.scheme == "content" && uri.authority?.startsWith(packageName) != true -> projects.take(uri)
                text != null -> projects.take(text)
                else -> throw Refused("Nothing was shared.")
            }
            "Claude can use \"$name\" now"
        } catch (e: Exception) {
            e.message ?: "That did not work"
        }
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
        finish()
    }
}
