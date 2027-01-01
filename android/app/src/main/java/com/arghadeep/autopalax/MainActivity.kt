package com.arghadeep.autopalax

import android.app.Application
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import com.arghadeep.autopalax.ui.ClaudePage
import com.arghadeep.autopalax.ui.MainScreen
import com.arghadeep.autopalax.ui.Note
import com.arghadeep.autopalax.ui.PalaxTheme
import kotlinx.coroutines.flow.MutableStateFlow

internal class PalaxApp : Application()

internal class MainActivity : ComponentActivity(), ClaudePage.Host {
    internal val note = MutableStateFlow<Note?>(null)
    /** Goes up when the user comes back, because permissions may be different now. */
    internal val visits = MutableStateFlow(0)
    private lateinit var page: ClaudePage
    private val files = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { page.onFiles(it.resultCode, it.data) }
    private val accounts = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { page.onAccount(it.resultCode, it.data) }
    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { visits.value++ }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        val store = Store(this)
        page = ClaudePage.of(this, store).also { it.host = this }
        if (store.on) PalaxService.start(this)
        DebugLink.handle(this, intent)
        setContent { PalaxTheme { MainScreen(this, page, store) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        DebugLink.handle(this, intent)
    }

    override fun onResume() {
        super.onResume()
        visits.value++
        Hub.live.value?.let { hub ->
            hub.poke()
            // The helper may be waiting for the app.
            if (Helper.live.value == null) Thread { Helper.knock() }.start()
        }
    }

    override fun onDestroy() {
        ClaudePage.leaveWindow(this)
        super.onDestroy()
    }

    internal fun ask(vararg names: String) = permissions.launch(arrayOf(*names))

    private fun launch(how: ActivityResultLauncher<Intent>, intent: Intent): Boolean = try {
        how.launch(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    override fun pickFiles(intent: Intent) = launch(files, intent)
    override fun pickAccount(intent: Intent) = launch(accounts, intent)
    override fun tell(title: String, text: String) { note.value = Note(title, text) }

    override fun outside(uri: Uri) = open(Intent(Intent.ACTION_VIEW, uri))

    /** Opens something outside of the app. */
    internal fun open(vararg intents: Intent) {
        for (intent in intents) {
            try {
                startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return
            } catch (_: ActivityNotFoundException) {
            } catch (_: SecurityException) {
            }
        }
        Toast.makeText(this, "This phone has nothing to open that", Toast.LENGTH_SHORT).show()
    }
}
