package com.arghadeep.autopalax

import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import android.os.IBinder
import android.os.Process
import android.util.Log
import com.arghadeep.autopalax.server.DOOR
import com.arghadeep.autopalax.server.IPalax
import kotlinx.coroutines.flow.MutableStateFlow
import java.net.InetSocketAddress
import java.net.Socket

/** The line to the helper process, which may do what a normal app may not. */
object Helper {
    val live = MutableStateFlow<IPalax?>(null)
    /** The helper watches this to notice when the app ends. */
    private val line = Binder()

    /** A helper has reported. Called by [Handover] only. */
    internal fun arrive(binder: IBinder, apk: String): IBinder {
        val helper = IPalax.Stub.asInterface(binder)
        val old = live.value
        if (old != null && old.asBinder() !== binder) runCatching { old.quit() }
        if (runCatching { helper.version() }.getOrDefault(0) != BuildConfig.VERSION_CODE) {
            Log.i("AutoPalax", "The helper is from another version and starts again")
            live.value = null
            runCatching { helper.restart(apk) }
            return line
        }
        binder.linkToDeath({ live.compareAndSet(helper, null) }, 0)
        live.value = helper
        return line
    }

    /** True when a helper is there and will report in a moment. */
    fun knock(): Boolean = try {
        Socket().use { it.connect(InetSocketAddress("127.0.0.1", DOOR), 800) }
        true
    } catch (_: java.io.IOException) {
        false
    }
}

/** The place where the helper hands over its line. Android lets only the system and the shell in. */
class Handover : ContentProvider() {
    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
        val caller = Binder.getCallingUid()
        if (caller != Process.SHELL_UID && caller != 0) throw SecurityException("Not for you")
        val binder = extras?.getBinder("helper") ?: return null
        return Bundle().apply { putBinder("app", Helper.arrive(binder, context!!.applicationInfo.sourceDir)) }
    }

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, order: String?) = null
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?) = 0
}
