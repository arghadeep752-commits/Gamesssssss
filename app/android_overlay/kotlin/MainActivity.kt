package app.cloudpc

import android.Manifest
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.util.DisplayMetrics
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : FlutterActivity() {
    private val io = Executors.newCachedThreadPool()
    private val main = Handler(Looper.getMainLooper())
    private var events: EventChannel.EventSink? = null
    private var permissionResult: MethodChannel.Result? = null
    private var installCancel: AtomicBoolean? = null
    private var autostart = false

    override fun onCreate(savedInstanceState: Bundle?) {
        autostart = intent?.getBooleanExtra("autostart", false) == true
        intent?.getIntExtra("procwarn", 0)?.let { if (it > 0) PcService.warnAt = it }
        super.onCreate(savedInstanceState)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger

        EventChannel(messenger, "cloudpc/events").setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, sink: EventChannel.EventSink?) {
                events = sink
                PcService.listener = { state -> events?.success(state) }
                sink?.success(PcService.stateMap())
            }

            override fun onCancel(arguments: Any?) {
                events = null
                PcService.listener = null
            }
        })

        MethodChannel(messenger, "cloudpc/native").setMethodCallHandler { call, result ->
            when (call.method) {
                "info" -> result.success(info())
                "sha256" -> background(result) { Files.sha256(File(call.argument<String>("path")!!)) }
                "install" -> install(call.argument<String>("archive")!!, call.argument<String>("dest")!!, result)
                "cancelInstall" -> { installCancel?.set(true); result.success(true) }
                "startPc" -> {
                    @Suppress("UNCHECKED_CAST")
                    PcService.start(this, (call.arguments as? Map<String, Any?>) ?: emptyMap())
                    result.success(true)
                }
                "stopPc" -> { PcService.stop(this); result.success(true) }
                "pcState" -> result.success(PcService.stateMap())
                "readLog" -> background(result) { PcService.readLog(this, call.argument<Int>("maxBytes") ?: 65536) }
                "deletePath" -> background(result) { Files.deleteTree(call.argument<String>("path")!!); true }
                "hasStorage" -> result.success(hasStorage())
                "requestStorage" -> requestStorage(result)
                "keepScreenOn" -> {
                    if (call.argument<Boolean>("on") == true) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    result.success(true)
                }
                "takeAutostart" -> { result.success(autostart); autostart = false }
                else -> result.notImplemented()
            }
        }
    }

    private fun <T> background(result: MethodChannel.Result, work: () -> T) {
        io.execute {
            try {
                val value = work()
                main.post { result.success(value) }
            } catch (e: Throwable) {
                main.post { result.error("failed", e.message ?: e.toString(), null) }
            }
        }
    }

    private fun info(): Map<String, Any?> {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val stat = StatFs(filesDir.absolutePath)
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        windowManager.defaultDisplay.getRealMetrics(metrics)
        return mapOf(
            "abi" to (Build.SUPPORTED_ABIS.firstOrNull() ?: "arm64-v8a"),
            "abis" to Build.SUPPORTED_ABIS.toList(),
            "sdk" to Build.VERSION.SDK_INT,
            "release" to Build.VERSION.RELEASE,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "filesDir" to filesDir.absolutePath,
            "nativeLibDir" to applicationInfo.nativeLibraryDir,
            // ABI of this APK's native code (and of the bundled proot): lib/arm64 or lib/x86_64.
            "appAbi" to File(applicationInfo.nativeLibraryDir).name,
            "totalRam" to mem.totalMem,
            "availRam" to mem.availMem,
            "freeBytes" to stat.availableBytes,
            "cpus" to java.lang.Runtime.getRuntime().availableProcessors(),
            "timezone" to TimeZone.getDefault().id,
            "screenW" to metrics.widthPixels,
            "screenH" to metrics.heightPixels,
            "density" to metrics.density,
            "prootPresent" to File(applicationInfo.nativeLibraryDir, "libproot.so").exists(),
        )
    }

    private fun install(archive: String, dest: String, result: MethodChannel.Result) {
        val cancel = AtomicBoolean(false)
        installCancel = cancel
        io.execute {
            try {
                val installer = RootfsInstaller(File(archive), File(dest), cancel) { read, total, entries ->
                    main.post {
                        events?.success(mapOf("type" to "install", "read" to read, "total" to total, "entries" to entries))
                    }
                }
                installer.run()
                main.post { result.success(installer.entries) }
            } catch (e: Throwable) {
                main.post { result.error(if (e is InterruptedException) "cancelled" else "install", e.message ?: e.toString(), null) }
            } finally {
                installCancel = null
            }
        }
    }

    private fun hasStorage(): Boolean {
        if (Build.VERSION.SDK_INT < 23) return true
        return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
    }

    private fun requestStorage(result: MethodChannel.Result) {
        if (hasStorage()) { result.success(true); return }
        permissionResult = result
        requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE), 42)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 42) {
            permissionResult?.success(hasStorage())
            permissionResult = null
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }
}
