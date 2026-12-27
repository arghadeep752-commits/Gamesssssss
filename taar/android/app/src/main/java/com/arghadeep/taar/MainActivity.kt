package com.arghadeep.taar

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.lifecycleScope
import com.arghadeep.taar.ui.Actions
import com.arghadeep.taar.ui.Home
import com.arghadeep.taar.ui.Look
import com.arghadeep.taar.ui.Off
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.io.IOException

class MainActivity : ComponentActivity(), Actions {
    private val hub get() = Hub.live.value
    private val notify = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}
    private val pick = registerForActivityResult(ActivityResultContracts.OpenDocument()) { if (it != null) addFile(it) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) switchOn()
        setContent {
            Look {
                val hub by Hub.live.collectAsState()
                hub?.let { Home(it, this) } ?: Off(::switchOn)
            }
        }
        if (Build.VERSION.SDK_INT >= 33) notify.launch(Manifest.permission.POST_NOTIFICATIONS)
        DebugLink.handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (hub == null) switchOn()
        hub?.cable?.look()
        DebugLink.handle(intent)
    }

    private fun switchOn() {
        Hub.start(this)
        TaarService.start(this)
    }

    override fun onResume() {
        super.onResume()
        hub?.run { poke(); cable.look() }
    }

    /** Android shows its own question when a phone is plugged in. Ask only when that one is not on the screen. */
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) lifecycleScope.launch {
            delay(1500)
            if (hasWindowFocus() && hub?.cable?.state is Cable.State.NeedsPermission) hub?.cable?.askPermission(false)
        }
    }

    override fun addToClaude() {
        val hub = hub ?: return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(hub.store.connectPage)))
        } catch (_: android.content.ActivityNotFoundException) {
            copyLink()
        }
    }

    override fun copyLink() {
        val clip = ClipData.newPlainText("Taar link", hub?.store?.link ?: return)
        if (Build.VERSION.SDK_INT >= 33) clip.description.extras = android.os.PersistableBundle().apply { putBoolean(android.content.ClipDescription.EXTRA_IS_SENSITIVE, true) }
        getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
        Toast.makeText(this, "Link copied. Keep it private.", Toast.LENGTH_LONG).show()
    }

    override fun pickFile() = pick.launch(arrayOf("*/*"))
    override fun switchOff() = TaarService.stop(this)

    private fun addFile(uri: Uri) {
        val hub = hub ?: return
        var name = "file"
        var size = 0L
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
            if (it.moveToFirst()) { name = it.getString(0) ?: name; size = it.getLong(1) }
        }
        val to = File(hub.store.files, Store.safeName(name))
        val resolver = contentResolver
        hub.jobs.start("Add ${to.name}") { job ->
            val part = File(to.path + Store.PART)
            try {
                resolver.openInputStream(uri)?.use { input ->
                    part.outputStream().use { out ->
                        val buffer = ByteArray(1 shl 17)
                        var at = 0L
                        while (true) { job.check(); val n = input.read(buffer); if (n < 0) break; out.write(buffer, 0, n); at += n; job.progress(at, size) }
                    }
                } ?: throw IOException("The file cannot be opened")
                if (!part.renameTo(to)) throw IOException("Could not save the file")
                "Added ${to.name}"
            } finally {
                part.delete()
            }
        }
    }
}
