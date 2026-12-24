package org.godotengine.editor.gmcp

import android.content.Context
import android.os.Bundle
import android.os.Message
import android.os.Messenger
import android.os.RemoteException
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.util.UUID

/**
 * Messages between the process that keeps the connection (":core") and the one that runs Godot.
 * Android only allows small messages, so large texts such as pictures travel in a file.
 */
internal class GmcpWire(val type: String, val data: JSONObject, val body: String?) {
	companion object {
		private const val TAG = "GmcpWire"
		private const val INLINE = 60_000

		private fun folder(context: Context) = File(context.cacheDir, "gmcp_wire")

		fun clean(context: Context) {
			folder(context).listFiles()?.forEach { it.delete() }
		}

		fun pack(context: Context, type: String, data: JSONObject = JSONObject(), body: String? = null): Message {
			val bundle = Bundle()
			bundle.putString("type", type)
			bundle.putString("data", data.toString())
			if (body != null && body.length > INLINE) {
				val file = File(folder(context).apply { mkdirs() }, UUID.randomUUID().toString())
				file.writeText(body)
				bundle.putString("file", file.name)
			} else if (body != null) {
				bundle.putString("body", body)
			}
			return Message.obtain().apply { this.data = bundle }
		}

		fun read(context: Context, message: Message): GmcpWire? {
			val bundle = message.peekData() ?: return null
			val type = bundle.getString("type") ?: return null
			val data = runCatching { JSONObject(bundle.getString("data") ?: "{}") }.getOrDefault(JSONObject())
			val name = bundle.getString("file")
			val body = if (name == null) bundle.getString("body") else {
				val file = File(folder(context), name)
				runCatching { file.readText() }.getOrNull().also { file.delete() }
			}
			return GmcpWire(type, data, body)
		}

		/** False when the other process is gone. */
		fun send(to: Messenger?, message: Message): Boolean {
			if (to == null) return false
			return try {
				to.send(message)
				true
			} catch (e: RemoteException) {
				Log.w(TAG, "The other process is gone: $e")
				false
			}
		}
	}
}
