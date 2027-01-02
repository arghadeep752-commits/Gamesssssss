package com.arghadeep.jodi

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Automatic mode: pictures come straight from OpenAI's official API, so nobody has to tap anything.
 * It needs the user's own OpenAI key. The key stays on this phone, locked by Android's key store,
 * and goes only to OpenAI. Neither Claude nor the relay ever sees it.
 */
internal class Auto(context: Context) {
	companion object {
		/** Protects the user's balance. */
		const val PER_DAY = 30
		private const val TAG = "JodiAuto"
		private const val ALIAS = "jodi_openai"
		private val SIZES = mapOf("square" to "1024x1024", "vertical" to "864x1536", "wide" to "1536x864", "portrait" to "1024x1536", "landscape" to "1536x1024")
	}

	class Made(val bytes: ByteArray?, val problem: String)

	private val prefs = context.getSharedPreferences("jodi_key", Context.MODE_PRIVATE)

	val hasKey get() = prefs.contains("key")
	var on: Boolean
		get() = hasKey && prefs.getBoolean("on", false)
		set(value) = prefs.edit().putBoolean("on", value).apply()

	// ------------------------------------------------------------ the key

	private fun lock(): SecretKey {
		val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
		(store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
		return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
			init(
				KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
					.setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()
			)
		}.generateKey()
	}

	fun save(key: String) {
		val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, lock()) }
		val text = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(cipher.doFinal(key.toByteArray()), Base64.NO_WRAP)
		prefs.edit().putString("key", text).putBoolean("on", true).apply()
	}

	fun forget() = prefs.edit().remove("key").remove("on").apply()

	private fun key(): String? = runCatching {
		val (iv, data) = prefs.getString("key", null)!!.split(":").map { Base64.decode(it, Base64.NO_WRAP) }
		String(Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, lock(), GCMParameterSpec(128, iv)) }.doFinal(data))
	}.getOrNull()

	// ------------------------------------------------------------ OpenAI. Not for the UI thread.

	/** Null when OpenAI accepts the key. Costs nothing. */
	fun check(key: String): String? = try {
		val (code, text) = call("/v1/models", key, null, 20_000)
		// A restricted key may not list models, but can still make pictures.
		if (code == 200 || code == 403) null else explain(code, text)
	} catch (e: Exception) {
		Log.w(TAG, "check: $e")
		"OpenAI could not be reached. Check the internet and try again."
	}

	/** Makes a picture, or changes [last] when it is given. */
	fun make(prompt: String, shape: String, last: File?): Made {
		val key = key() ?: return Made(null, "The OpenAI key cannot be read any more. Enter it again in Jodi: ChatGPT menu, Automatic mode.")
		if (!countOne()) return Made(null, "Jodi has made $PER_DAY pictures today. This limit protects the OpenAI balance and ends at midnight.")
		val body = JSONObject().put("prompt", prompt).put("quality", "medium").put("output_format", "png").put("n", 1)
		SIZES[shape]?.let { body.put("size", it) }
		if (last != null) {
			val bytes = last.readBytes()
			val mime = Images.shape(bytes)?.mime ?: "image/png"
			body.put("images", JSONArray().put(JSONObject().put("image_url", "data:$mime;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP))))
		}
		val kind = if (last != null) "sunburst" else "flare" // sunburst changes pictures more exactly, flare is fast
		return try {
			var problem = ""
			for (model in listOf("gpt-image-2.6-$kind", "gpt-image-2.5-$kind")) {
				val (code, text) = call(if (last != null) "/v1/images/edits" else "/v1/images/generations", key, body.put("model", model).toString(), 180_000)
				if (code == 200) {
					val data = JSONObject(text).getJSONArray("data").getJSONObject(0).getString("b64_json")
					return Made(Base64.decode(data, Base64.DEFAULT), "")
				}
				problem = explain(code, text)
				if (!text.contains("model_not_found")) break
			}
			giveBack()
			Made(null, problem)
		} catch (e: Exception) {
			// It may have been charged, so it stays counted.
			Log.w(TAG, "make: $e")
			Made(null, "OpenAI did not answer, or the internet was lost. Ask for the picture again.")
		}
	}

	private fun call(path: String, key: String, body: String?, wait: Int): Pair<Int, String> {
		val http = URL(BuildConfig.OPENAI + path).openConnection() as HttpURLConnection
		try {
			http.connectTimeout = 15_000
			http.readTimeout = wait
			http.setRequestProperty("Authorization", "Bearer $key")
			if (body != null) {
				val bytes = body.toByteArray()
				http.requestMethod = "POST"
				http.doOutput = true
				http.setRequestProperty("Content-Type", "application/json")
				http.setFixedLengthStreamingMode(bytes.size)
				http.outputStream.use { it.write(bytes) }
			}
			val code = http.responseCode
			return code to (if (code < 400) http.inputStream else http.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
		} finally {
			http.disconnect()
		}
	}

	private fun explain(code: Int, text: String): String {
		val error = runCatching { JSONObject(text).getJSONObject("error") }.getOrNull()
		val kind = error?.optString("code").orEmpty() + " " + error?.optString("type").orEmpty()
		val message = error?.optString("message").orEmpty()
		Log.w(TAG, "OpenAI said $code $kind")
		return when {
			code == 401 -> "OpenAI does not accept this key. Make a new one at platform.openai.com/api-keys."
			Regex("insufficient_quota|billing").containsMatchIn(kind) -> "The OpenAI account has no API credit. Add some at platform.openai.com under Billing. ChatGPT Plus does not count."
			message.contains("verif", true) -> "OpenAI wants the account verified first: platform.openai.com, Settings, Organization."
			code == 429 -> "OpenAI is limiting how fast pictures can be made. Try again in a minute."
			Regex("moderation|content_policy|safety").containsMatchIn("$kind $message") -> "OpenAI refused this picture under its safety rules. Describe it differently."
			code >= 500 -> "OpenAI has a problem right now. Try again in a few minutes."
			else -> "OpenAI could not make the picture: ${message.take(300)}"
		}
	}

	// ------------------------------------------------------------ the daily limit

	private fun today() = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

	@Synchronized
	private fun countOne(): Boolean {
		val made = if (prefs.getString("day", "") == today()) prefs.getInt("made", 0) else 0
		if (made >= PER_DAY) return false
		prefs.edit().putString("day", today()).putInt("made", made + 1).apply()
		return true
	}

	@Synchronized
	private fun giveBack() = prefs.edit().putInt("made", (prefs.getInt("made", 1) - 1).coerceAtLeast(0)).apply()
}
