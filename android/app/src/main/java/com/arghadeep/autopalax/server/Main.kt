package com.arghadeep.autopalax.server

import android.annotation.SuppressLint
import android.content.AttributionSource
import android.content.Context
import android.content.ContextWrapper
import android.os.Binder
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.util.Log
import com.arghadeep.autopalax.BuildConfig
import kotlin.system.exitProcess

/**
 * The helper. Android starts it through the debugging service, so it runs as "shell" and may open a
 * second screen and press buttons on it, which a normal app may not. It talks to nobody but the app
 * with the user id that was given at the start, and it ends when the app says so or is removed.
 */
object Main {
    internal const val TAG = "AutoPalaxHelper"

    @JvmStatic
    fun main(args: Array<String>) {
        val app = args[0].toInt()
        Log.i(TAG, "Helper ${BuildConfig.VERSION_CODE} for app $app starts as ${Process.myUid()}")
        println("starting")
        Looper.prepareMainLooper()
        val server = Server(ShellContext.create(), app)
        Thread({ Handover(server, app).run() }, "handover").start()
        Looper.loop()
    }
}

/**
 * Gives the app a line to the helper, and again when Android has ended the app in the meantime. While
 * the app is switched off, or after the user has ended it, the helper waits until the app knocks.
 */
private class Handover(private val server: Server, app: Int) {
    private val user = app / 100_000
    private val lock = Object()
    private var gone = false
    private var knocked = false

    fun run() {
        Thread(::door, "door").apply { isDaemon = true }.start()
        var first = true
        while (true) {
            val line = give(first)
            if (line == null) {
                Log.i(Main.TAG, "The app is not there any more")
                server.leave()
            }
            println("connected")
            synchronized(lock) {
                gone = false
                knocked = false
                line.linkToDeath({ synchronized(lock) { gone = true; lock.notifyAll() } }, 0)
                while (!gone) lock.wait()
            }
            Log.i(Main.TAG, "The app has ended")
            server.appGone()
            Thread.sleep(1500)
            val rest = !server.wanted || server.appStopped()
            if (rest) {
                server.closeScreen()
                synchronized(lock) { while (!knocked) lock.wait() }
            }
            first = false
        }
    }

    /** Whoever knocks gets nothing here. The line goes to the app alone, in another way. */
    private fun door() {
        try {
            java.net.ServerSocket(DOOR, 4, java.net.InetAddress.getByName("127.0.0.1")).use { socket ->
                while (true) {
                    socket.accept().close()
                    synchronized(lock) { knocked = true; lock.notifyAll() }
                }
            }
        } catch (e: java.io.IOException) {
            Log.w(Main.TAG, "No door: $e")
        }
    }

    /** Null when the app is not there or is switched off. */
    private fun give(first: Boolean): IBinder? {
        for (attempt in 1..5) {
            try {
                val answer = call(Bundle().apply { putBinder("helper", server.asBinder()) }, if (first) "start" else "back") ?: return null
                val line = answer.getBinder("app") ?: return null
                if (!first && server.wanted) server.startService()
                return line
            } catch (e: Throwable) {
                Log.w(Main.TAG, "Handing over failed", e)
                println("handover failed: $e")
                if (server.appRemoved()) return null
                Thread.sleep(attempt * 1000L)
            }
        }
        return null
    }

    private fun call(extras: Bundle, arg: String): Bundle? {
        val manager = Hidden.service("activity", "android.app.IActivityManager")
        val name = BuildConfig.APPLICATION_ID + ".handover"
        val token = Binder()
        val holder = manager.javaClass.getMethod("getContentProviderExternal", String::class.java, Int::class.java, IBinder::class.java, String::class.java)
            .invoke(manager, name, user, token, "auto palax") ?: throw IllegalStateException("The app is not there")
        try {
            val provider = holder.javaClass.getDeclaredField("provider").apply { isAccessible = true }.get(holder)
                ?: throw IllegalStateException("The app did not answer")
            val text = String::class.java
            return if (Build.VERSION.SDK_INT >= 31) {
                provider.javaClass.getMethod("call", AttributionSource::class.java, text, text, text, Bundle::class.java)
                    .invoke(provider, ShellContext.source(), name, "helper", arg, extras)
            } else {
                provider.javaClass.getMethod("call", text, text, text, text, text, Bundle::class.java)
                    .invoke(provider, ShellContext.SHELL, null, name, "helper", arg, extras)
            } as Bundle?
        } finally {
            runCatching {
                manager.javaClass.getMethod("removeContentProviderExternalAsUser", String::class.java, IBinder::class.java, Int::class.java).invoke(manager, name, token, user)
            }
        }
    }
}

/** Ways to parts of Android that only system tools use. The helper is such a tool, started by the shell. */
@SuppressLint("PrivateApi", "DiscouragedPrivateApi")
internal object Hidden {
    fun service(name: String, type: String): Any {
        val binder = Class.forName("android.os.ServiceManager").getMethod("getService", String::class.java).invoke(null, name) as IBinder
        return Class.forName("$type\$Stub").getMethod("asInterface", IBinder::class.java).invoke(null, binder)!!
    }
}

/** A context for the system services that want to know who asks. */
@SuppressLint("PrivateApi", "DiscouragedPrivateApi", "NewApi")
internal class ShellContext private constructor(base: Context) : ContextWrapper(base) {
    override fun getPackageName() = SHELL
    override fun getOpPackageName() = SHELL
    override fun getAttributionSource() = source()
    override fun getApplicationContext(): Context = this

    companion object {
        const val SHELL = "com.android.shell"

        fun source(): AttributionSource = AttributionSource.Builder(Process.SHELL_UID).setPackageName(SHELL).build()

        fun create(): Context {
            val type = Class.forName("android.app.ActivityThread")
            val thread = type.getDeclaredConstructor().apply { isAccessible = true }.newInstance()
            type.getDeclaredField("sCurrentActivityThread").apply { isAccessible = true }.set(null, thread)
            runCatching { type.getDeclaredField("mSystemThread").apply { isAccessible = true }.setBoolean(thread, true) }
            val system = type.getDeclaredMethod("getSystemContext").apply { isAccessible = true }.invoke(thread) as Context
            return ShellContext(system)
        }
    }
}

/** The port at which the app knocks. */
internal const val DOOR = 47_821

internal fun end(): Nothing = exitProcess(0)
