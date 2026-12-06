package app.cloudpc

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.ConnectivityManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.system.ErrnoException
import android.system.Os
import android.util.Log
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.FileWriter
import java.net.Inet4Address
import java.security.MessageDigest
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Foreground service that runs the PC: proot with the Debian filesystem and
 * /opt/cloudpc/bin/start-desktop inside it. Keeps running while the user is
 * in other apps; the notification has a Shut down button.
 */
class PcService : Service() {

    companion object {
        private const val TAG = "CloudPC"
        private const val CHANNEL_ID = "cloudpc_running"
        private const val NOTIFICATION_ID = 7
        private const val GLIBC_TUNABLES = "glibc.pthread.rseq=0"

        @Volatile var state: String = "stopped" // stopped | starting | running | stopping | exited
            private set
        @Volatile var exitCode: Int? = null
            private set
        @Volatile var lastMessage: String = ""
            private set
        @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

        /** Android 12+ stops apps with more than this many child processes. */
        const val PROCESS_LIMIT = 32
        /** Warn on the desktop from this many child processes on (tests may lower it). */
        @Volatile var warnAt = 28

        private var pendingArgs: Map<String, Any?> = emptyMap()
        private var process: Process? = null
        private val main = Handler(Looper.getMainLooper())

        fun start(context: Context, args: Map<String, Any?>) {
            pendingArgs = args
            val intent = Intent(context, PcService::class.java).setAction("start")
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
        }

        fun stop(context: Context) {
            if (state == "stopped" || state == "exited") {
                setState(state, null)
                return
            }
            context.startService(Intent(context, PcService::class.java).setAction("stop"))
        }

        fun stateMap(): Map<String, Any?> = mapOf(
            "type" to "pc",
            "state" to state,
            "exitCode" to exitCode,
            "message" to lastMessage,
        )

        private fun setState(s: String, code: Int?, message: String = lastMessage) {
            state = s
            exitCode = code
            lastMessage = message
            val snapshot = stateMap()
            main.post { listener?.invoke(snapshot) }
        }

        private fun emit(event: Map<String, Any?>) {
            main.post { listener?.invoke(event) }
        }

        fun logFile(context: Context) = File(context.filesDir, "pc/logs/pc.log")

        fun readLog(context: Context, maxBytes: Int): String {
            val f = logFile(context)
            if (!f.exists()) return ""
            val len = f.length()
            f.inputStream().use { input ->
                if (len > maxBytes) input.skip(len - maxBytes)
                return input.readBytes().toString(Charsets.UTF_8)
            }
        }
    }

    @Volatile private var launching = false
    private var logWriter: FileWriter? = null
    private var mirrorWriter: FileWriter? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            "start" -> {
                startForeground(NOTIFICATION_ID, buildNotification("Starting your PC…"))
                if (process == null && !launching) launch(pendingArgs)
            }
            "stop" -> shutdown()
            else -> if (process == null) stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        killProcess(force = true)
        super.onDestroy()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Keep running when the app is swiped away; the notification stops it.
        super.onTaskRemoved(rootIntent)
    }

    // ---- launching -------------------------------------------------------

    private fun launch(args: Map<String, Any?>) {
        exitCode = null
        launching = true
        setState("starting", null, "Starting")
        // Probing and preparing touch the disk; keep it off the main thread.
        Thread({
            try { launchInBackground(args) } finally { launching = false }
        }, "cloudpc-launch").start()
    }

    private fun launchInBackground(args: Map<String, Any?>) {
        val pcDir = File(filesDir, "pc")
        val rootfs = File(args["rootfs"] as? String ?: File(pcDir, "rootfs").absolutePath)
        val nativeDir = applicationInfo.nativeLibraryDir
        val proot = File(nativeDir, "libproot.so")
        try {
            openLogs()
            log("Cloud PC starting on ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT}), ABI ${Build.SUPPORTED_ABIS.joinToString()}")
            if (!proot.exists()) throw IllegalStateException("proot is missing from the app (${proot.path})")
            if (!File(rootfs, ".cloudpc-installed").exists()) throw IllegalStateException("The PC system is not installed")
            killStaleProcesses(proot.absolutePath)
            applyOverlay(rootfs)
            val runtime = prepareRuntime(pcDir, rootfs)

            // Find a proot mode that works on this phone: with seccomp
            // acceleration first (faster), then without it.
            val modes = if (args["compat"] == true) listOf(true) else listOf(false, true)
            var noSeccomp: Boolean? = null
            for (mode in modes) {
                if (probe(proot.absolutePath, rootfs.absolutePath, runtime, args, nativeDir, mode)) {
                    noSeccomp = mode
                    break
                }
            }
            if (noSeccomp == null) {
                probe(proot.absolutePath, rootfs.absolutePath, runtime, args, nativeDir, true, verbose = true)
                throw IllegalStateException("Linux programs cannot run on this phone (see the log)")
            }

            val command = buildCommand(proot.absolutePath, rootfs.absolutePath, runtime, args, desktopGuest(args))
            log("command: " + command.joinToString(" ") { if (it.startsWith("CPC_PASSWORD=")) "CPC_PASSWORD=***" else it })
            val pb = ProcessBuilder(command).redirectErrorStream(true).directory(pcDir)
            applyEnv(pb, runtime, nativeDir, noSeccomp)
            val p = pb.start()
            process = p
            Thread({ pump(p) }, "cloudpc-output").start()
            Thread({ waitForExit(p) }, "cloudpc-wait").start()
            Thread({ watchProcessCount(p) }, "cloudpc-processes").start()
        } catch (e: Throwable) {
            log("failed to start: $e")
            Log.e(TAG, "start failed", e)
            process = null
            setState("exited", -1, e.message ?: e.toString())
            closeLogs()
            main.post {
                stopForegroundCompat()
                stopSelf()
            }
        }
    }

    private fun applyEnv(pb: ProcessBuilder, runtime: RunEnv, nativeDir: String, noSeccomp: Boolean) {
        val env = pb.environment()
        env.clear()
        env["PATH"] = "/system/bin:/system/xbin"
        env["HOME"] = filesDir.absolutePath
        env["TMPDIR"] = runtime.tmp.absolutePath
        env["PROOT_TMP_DIR"] = runtime.tmp.absolutePath
        env["PROOT_LOADER"] = File(nativeDir, "libproot-loader.so").absolutePath
        val loader32 = File(nativeDir, "libproot-loader32.so")
        if (loader32.exists()) env["PROOT_LOADER_32"] = loader32.absolutePath
        env["LD_LIBRARY_PATH"] = nativeDir
        env["ANDROID_ROOT"] = System.getenv("ANDROID_ROOT") ?: "/system"
        env["ANDROID_DATA"] = System.getenv("ANDROID_DATA") ?: "/data"
        // The first guest program inherits this before it can clean its
        // environment: glibc's rseq registration is blocked by Android's
        // app syscall filter on some versions.
        env["GLIBC_TUNABLES"] = GLIBC_TUNABLES
        if (noSeccomp) env["PROOT_NO_SECCOMP"] = "1"
    }

    /** Runs a tiny command inside the PC and reports whether it worked. */
    private fun probe(
        proot: String, root: String, runtime: RunEnv, args: Map<String, Any?>, nativeDir: String,
        noSeccomp: Boolean, verbose: Boolean = false,
    ): Boolean {
        val guest = listOf(
            "/usr/bin/env", "-i", "PATH=/usr/bin:/bin", "GLIBC_TUNABLES=$GLIBC_TUNABLES",
            "/bin/sh", "-c", "echo cloudpc-probe-ok",
        )
        val command = buildCommand(proot, root, runtime, args, guest, verbose)
        val pb = ProcessBuilder(command).redirectErrorStream(true).directory(File(filesDir, "pc"))
        applyEnv(pb, runtime, nativeDir, noSeccomp)
        val started = System.currentTimeMillis()
        return try {
            val p = pb.start()
            val output = StringBuilder()
            val reader = Thread({
                try { p.inputStream.bufferedReader().forEachLine { output.appendLine(it) } } catch (_: Exception) { }
            }, "cloudpc-probe")
            reader.start()
            val done = p.waitFor(30, java.util.concurrent.TimeUnit.SECONDS)
            if (!done) p.destroyForcibly()
            reader.join(2000)
            val code = if (done) p.exitValue() else -2
            val ok = code == 0 && output.contains("cloudpc-probe-ok")
            log("probe (seccomp ${if (noSeccomp) "off" else "on"}${if (verbose) ", verbose" else ""}): " +
                "exit $code in ${System.currentTimeMillis() - started} ms${if (ok) "" else ": " + output.toString().trim().takeLast(3000)}")
            ok
        } catch (e: Exception) {
            log("probe failed to run: $e")
            false
        }
    }

    private fun desktopGuest(args: Map<String, Any?>): List<String> = listOf(
        "/usr/bin/env", "-i",
        "HOME=/root", "USER=root", "LOGNAME=root", "SHELL=/bin/bash",
        "TERM=xterm-256color", "LANG=C.UTF-8", "TMPDIR=/tmp",
        "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "GLIBC_TUNABLES=$GLIBC_TUNABLES",
        "CPC_WIDTH=${args["width"] ?: 1280}",
        "CPC_HEIGHT=${args["height"] ?: 720}",
        "CPC_DPI=${args["dpi"] ?: 96}",
        "CPC_PASSWORD=${args["password"] ?: ""}",
        "CPC_TZ=${TimeZone.getDefault().id}",
        "CPC_ANDROID=1",
        "/bin/bash", "/opt/cloudpc/bin/start-desktop",
    )

    private class RunEnv(val tmp: File, val binds: List<String>)

    private fun prepareRuntime(pcDir: File, rootfs: File): RunEnv {
        val tmp = File(pcDir, "tmp").apply { mkdirs() }
        val fake = File(pcDir, "fakeproc").apply { mkdirs() }
        val root = rootfs.absolutePath

        // Network names and DNS for programs inside the PC.
        Files.writeText("$root/etc/resolv.conf", dnsServers().joinToString("") { "nameserver $it\n" })
        Files.writeText("$root/etc/hosts", "127.0.0.1\tlocalhost cloud-pc\n::1\tlocalhost ip6-localhost ip6-loopback\n")
        Files.writeText("$root/etc/hostname", "cloud-pc\n")
        File(root, "tmp").mkdirs()
        try { android.system.Os.chmod("$root/tmp", "1777".toInt(8)) } catch (_: Exception) { }

        val binds = ArrayList<String>()
        // Android hides some /proc files from apps; give programs harmless stand-ins.
        val cpus = java.lang.Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
        val fakes = mapOf(
            "/proc/loadavg" to "0.40 0.30 0.20 1/120 3000\n",
            "/proc/stat" to buildString {
                append("cpu  1957 0 2877 93280 262 342 254 87 0 0\n")
                for (i in 0 until cpus) append("cpu$i 245 0 360 11660 33 43 32 11 0 0\n")
                append("intr 0\nctxt 1990473\nbtime ${System.currentTimeMillis() / 1000 - 3600}\nprocesses 2915\nprocs_running 1\nprocs_blocked 0\nsoftirq 0 0 0 0 0 0 0 0 0 0 0\n")
            },
            "/proc/uptime" to "3600.00 20000.00\n",
            "/proc/version" to "Linux version ${System.getProperty("os.version") ?: "5.10"} (cloudpc@android) #1 SMP PREEMPT\n",
            "/proc/vmstat" to "nr_free_pages 136776\nnr_inactive_anon 21567\nnr_active_anon 18470\nnr_inactive_file 48390\nnr_active_file 34730\npgpgin 0\npgpgout 0\npswpin 0\npswpout 0\n",
            "/proc/sys/kernel/cap_last_cap" to "40\n",
            "/proc/sys/fs/inotify/max_user_watches" to "65536\n",
        )
        for ((real, content) in fakes) {
            if (!readable(real)) {
                val f = File(fake, real.removePrefix("/").replace('/', '_'))
                f.writeText(content)
                binds += "${f.absolutePath}:$real"
            }
        }
        // Hide SELinux from Linux programs (they would try to use it).
        val empty = File(fake, "empty").apply { mkdirs() }
        binds += "${empty.absolutePath}:/sys/fs/selinux"
        return RunEnv(tmp, binds)
    }

    private fun readable(path: String): Boolean = try {
        File(path).readText().isNotEmpty()
    } catch (e: Exception) {
        false
    }

    private fun buildCommand(
        proot: String, root: String, rt: RunEnv, args: Map<String, Any?>, guest: List<String>, verbose: Boolean = false,
    ): List<String> {
        val cmd = arrayListOf(proot)
        if (verbose) { cmd += "-v"; cmd += "2" }
        cmd += listOf(
            "--kill-on-exit", "--link2symlink", "--sysvipc", "-L", "-0",
            "-r", root,
            "-b", "/dev",
            "-b", "/dev/urandom:/dev/random",
            "-b", "/proc",
            "-b", "/proc/self/fd:/dev/fd",
            "-b", "/proc/self/fd/0:/dev/stdin",
            "-b", "/proc/self/fd/1:/dev/stdout",
            "-b", "/proc/self/fd/2:/dev/stderr",
            "-b", "/sys",
            "-b", "$root/tmp:/dev/shm",
        )
        for (b in rt.binds) { cmd += "-b"; cmd += b }
        if (args["storage"] == true) {
            val sd = "/storage/emulated/0"
            if (File(sd).exists()) { cmd += "-b"; cmd += "$sd:/sdcard" }
        }
        cmd += listOf("-w", "/root")
        cmd += guest
        return cmd
    }

    @Suppress("DEPRECATION")
    private fun dnsServers(): List<String> {
        val out = LinkedHashSet<String>()
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val net = cm.activeNetwork
            cm.getLinkProperties(net)?.dnsServers?.forEach { addr ->
                if (addr is Inet4Address) addr.hostAddress?.let { out += it }
            }
        } catch (e: Exception) {
            log("could not read DNS servers: $e")
        }
        out += "8.8.8.8"
        out += "1.1.1.1"
        return out.take(3)
    }

    // Newer versions of the PC's own scripts and settings ship inside the app
    // (assets/overlay). Unpacking them over the installed system lets an app
    // update reach it without downloading the whole system again.
    private fun applyOverlay(rootfs: File) {
        val bytes = try {
            assets.open("flutter_assets/assets/overlay/overlay.tar.zst").use { it.readBytes() }
        } catch (_: FileNotFoundException) {
            return
        }
        try {
            val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
            val marker = File(rootfs, ".cloudpc-overlay")
            if (marker.isFile && marker.readText().trim() == digest) return
            RootfsInstaller(null, rootfs, AtomicBoolean(false)) { _, _, _ -> }.overlay(ByteArrayInputStream(bytes))
            Files.writeText(marker.absolutePath, digest + "\n")
            log("updated the PC's own files from the app (${digest.take(12)})")
        } catch (e: Throwable) {
            log("could not update the PC's own files: $e")
        }
    }

    // ---- running -----------------------------------------------------------

    // Android 12 and newer stop an app's child processes once it has more than
    // 32, oldest first, which would take the whole PC down. Count them and warn
    // on the desktop before that happens.
    private fun watchProcessCount(p: Process) {
        if (Build.VERSION.SDK_INT < 31) return
        val self = android.os.Process.myPid()
        val uid = android.os.Process.myUid()
        var logged = -1
        var warnedCount = 0
        var warnedAt = 0L
        while (process === p && (state == "starting" || state == "running")) {
            try { Thread.sleep(3000) } catch (_: InterruptedException) { return }
            val n = countProcesses(self, uid)
            if (n != logged && (n >= 20 || logged >= 20)) log("processes: $n of $PROCESS_LIMIT")
            logged = n
            val now = SystemClock.elapsedRealtime()
            if (n >= warnAt) {
                val first = warnedCount == 0
                val urgent = n >= PROCESS_LIMIT - 1 && warnedCount < PROCESS_LIMIT - 1
                val grew = n > warnedCount && now - warnedAt > 15_000
                val again = now - warnedAt > 60_000
                if (first || urgent || grew || again) {
                    warnedCount = n
                    warnedAt = now
                    emit(mapOf("type" to "procs", "count" to n, "limit" to PROCESS_LIMIT))
                }
            } else if (n < warnAt - 2) {
                warnedCount = 0
            }
        }
    }

    private fun countProcesses(self: Int, uid: Int): Int {
        val names = File("/proc").list() ?: return 0
        var n = 0
        for (name in names) {
            val pid = name.toIntOrNull() ?: continue
            if (pid == self) continue
            try {
                if (Os.stat("/proc/$name").st_uid == uid) n++
            } catch (_: ErrnoException) {
            }
        }
        return n
    }

    private fun pump(p: Process) {
        try {
            p.inputStream.bufferedReader().useLines { lines ->
                lines.forEach { line ->
                    log(line)
                    if (line.contains("[cloudpc]") && line.endsWith(" ready") && state == "starting") {
                        setState("running", null, "Running")
                        updateNotification("Your PC is running")
                    }
                }
            }
        } catch (_: Exception) { }
    }

    private fun waitForExit(p: Process) {
        val code = try { p.waitFor() } catch (e: InterruptedException) { -1 }
        log("PC process exited with code $code")
        val wasStopping = state == "stopping"
        process = null
        val message = if (wasStopping) "Shut down" else "The PC stopped (code $code). " + hintFor(code)
        setState(if (wasStopping) "stopped" else "exited", code, message)
        closeLogs()
        main.post {
            stopForegroundCompat()
            stopSelf()
        }
    }

    private fun hintFor(code: Int): String = when (code) {
        137, -1, 9 -> "Android may have closed it to free memory."
        else -> "Open Settings > View log for details."
    }

    private fun shutdown() {
        if (process == null) {
            setState("stopped", null, "Shut down")
            stopForegroundCompat()
            stopSelf()
            return
        }
        setState("stopping", null, "Shutting down")
        updateNotification("Shutting down…")
        Thread({
            // Ask the desktop to close cleanly first, then make sure.
            signalDesktop(15)
            if (!waitGone(5000)) killProcess(force = false)
            if (!waitGone(3000)) killProcess(force = true)
        }, "cloudpc-stop").start()
    }

    private fun signalDesktop(signal: Int) {
        val pid = pidOf(process) ?: return
        try { android.os.Process.sendSignal(pid, signal) } catch (_: Exception) { }
    }

    private fun waitGone(ms: Long): Boolean {
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end) {
            if (process == null) return true
            Thread.sleep(100)
        }
        return process == null
    }

    private fun killProcess(force: Boolean) {
        val p = process ?: return
        try { if (force) p.destroyForcibly() else p.destroy() } catch (_: Exception) { }
    }

    private fun pidOf(p: Process?): Int? {
        p ?: return null
        for (field in listOf("pid", "handle")) {
            try {
                val f = p.javaClass.getDeclaredField(field)
                f.isAccessible = true
                return (f.get(p) as Number).toInt()
            } catch (_: Exception) { }
        }
        return Regex("pid=(\\d+)").find(p.toString())?.groupValues?.get(1)?.toIntOrNull()
    }

    /** Kills proot processes of this app left over from an earlier run. */
    private fun killStaleProcesses(prootPath: String) {
        val myUid = android.os.Process.myUid()
        val myPid = android.os.Process.myPid()
        File("/proc").listFiles()?.forEach { dir ->
            val pid = dir.name.toIntOrNull() ?: return@forEach
            if (pid == myPid) return@forEach
            try {
                val status = File(dir, "status").readText()
                val uid = Regex("Uid:\\s+(\\d+)").find(status)?.groupValues?.get(1)?.toIntOrNull()
                if (uid != myUid) return@forEach
                val cmdline = File(dir, "cmdline").readText()
                if (cmdline.startsWith(prootPath)) {
                    log("killing leftover PC process $pid")
                    android.os.Process.sendSignal(pid, 9)
                }
            } catch (_: Exception) { }
        }
    }

    // ---- logs and notification ---------------------------------------------

    private fun openLogs() {
        val f = logFile(this)
        f.parentFile?.mkdirs()
        logWriter = FileWriter(f, false)
        try {
            val ext = getExternalFilesDir(null)
            if (ext != null) {
                File(ext, "logs").mkdirs()
                mirrorWriter = FileWriter(File(ext, "logs/pc.log"), false)
            }
        } catch (_: Exception) { }
    }

    private fun closeLogs() {
        synchronized(this) {
            try { logWriter?.close() } catch (_: Exception) { }
            try { mirrorWriter?.close() } catch (_: Exception) { }
            logWriter = null
            mirrorWriter = null
        }
    }

    private fun log(line: String) {
        Log.i(TAG, line)
        synchronized(this) {
            try { logWriter?.apply { write(line); write("\n"); flush() } } catch (_: Exception) { }
            try { mirrorWriter?.apply { write(line); write("\n"); flush() } } catch (_: Exception) { }
        }
    }

    private fun buildNotification(text: String): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Cloud PC running", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while your PC is running"
                    setShowBadge(false)
                })
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val open = PendingIntent.getActivity(this, 0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
        val stop = PendingIntent.getService(this, 1,
            Intent(this, PcService::class.java).setAction("stop"), flags)
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID)
        else @Suppress("DEPRECATION") Notification.Builder(this)
        return builder
            .setSmallIcon(R.drawable.ic_stat_cloudpc)
            .setContentTitle("Cloud PC")
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_stat_cloudpc), "Shut down", stop).build())
            .build()
    }

    private fun updateNotification(text: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification(text))
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE)
        else @Suppress("DEPRECATION") stopForeground(true)
    }
}
