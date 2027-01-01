package app.verdland

import android.content.ClipboardManager
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import app.verdland.ui.PcControls
import app.verdland.ui.PcView
import app.verdland.ui.VerdlandTheme
import app.verdland.vm.Pc
import app.verdland.vm.PcState
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** The PC, full screen. Leaving it does not stop the PC. */
class ScreenActivity : ComponentActivity() {
    private lateinit var pc: PcView

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
        pc = PcView(this, interactive = true)
        ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { v, insets ->
            pc.covered = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            ViewCompat.onApplyWindowInsets(v, insets)
        }
        setContent { VerdlandTheme(dark = true) { PcControls(pc, ::toggleKeyboard, ::paste, ::finish) } }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                try {
                    // The machine exists as soon as the PC has power.
                    Pc.state.map { it is PcState.Running || it is PcState.ShuttingDown || it is PcState.Suspending }.distinctUntilChanged().collect { on ->
                        val vm = Pc.machine
                        if (on && vm != null) { pc.connect(vm, Pc.config.value?.sound == true); pc.requestFocus() } else pc.disconnect()
                    }
                } finally {
                    pc.disconnect()
                }
            }
        }
        lifecycleScope.launch { Pc.state.collect { if (it is PcState.Off || it is PcState.None || it is PcState.SetupStopped) finish() } }
    }

    private fun toggleKeyboard() {
        pc.requestFocus()
        val c = WindowCompat.getInsetsController(window, pc)
        if (ViewCompat.getRootWindowInsets(pc)?.isVisible(WindowInsetsCompat.Type.ime()) == true) c.hide(WindowInsetsCompat.Type.ime())
        else c.show(WindowInsetsCompat.Type.ime())
    }

    private fun paste() {
        val text = getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)
        if (!text.isNullOrEmpty()) pc.type(text.toString())
    }

    override fun dispatchKeyEvent(e: KeyEvent): Boolean =
        // Only a real keyboard is handled here; the on-screen one talks to the view directly.
        if (!e.device.let { it == null || it.isVirtual } && e.keyCode != KeyEvent.KEYCODE_BACK && pc.hardwareKey(e)) true else super.dispatchKeyEvent(e)

    override fun onStart() {
        super.onStart()
        // While the PC is being put away this screen is about to close; MainActivity then opens the PC again.
        if (Pc.state.value.let { it is PcState.Running || it is PcState.Starting || it is PcState.ShuttingDown }) Visits.arrived = false
    }

    override fun onStop() {
        Pc.savePictureLater()
        super.onStop()
    }
}
