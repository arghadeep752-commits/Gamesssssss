package app.verdland

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import app.verdland.ui.AboutScreen
import app.verdland.ui.Component
import app.verdland.ui.CreateScreen
import app.verdland.ui.HomeScreen
import app.verdland.ui.LicenseText
import app.verdland.ui.LicensesScreen
import app.verdland.ui.MicrosoftPage
import app.verdland.ui.Place
import app.verdland.ui.SettingsScreen
import app.verdland.ui.SetupScreen
import app.verdland.ui.VerdlandTheme
import app.verdland.ui.WindowsLanguages
import app.verdland.vm.Pc
import app.verdland.vm.PcConfig
import app.verdland.vm.PcState
import app.verdland.vm.Stage
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private var atHome = true

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            VerdlandTheme {
                CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onBackground) {
                    Verdland({ atHome = it }, ::openPc)
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        if (!Visits.arrived) return
        Visits.arrived = false
        val c = Pc.config.value
        if (c?.stage == Stage.READY && c.openAtOnce && atHome && Pc.notice.value == null) openAtOnce()
    }

    /** Straight to Windows: the user opened Verdland to use the PC. */
    private fun openAtOnce() {
        lifecycleScope.launch {
            // It may still be putting away what was open.
            val state = Pc.state.first { it !is PcState.Suspending }
            // Not the lifecycle's state: inside onStart() that does not count as started yet.
            if (!Visits.onScreen.value) return@launch
            if (state is PcState.Off) Pc.start()
            if (state is PcState.Off || state is PcState.Starting || state is PcState.Running) openPc()
        }
    }

    private fun openPc() = startActivity(Intent(this, ScreenActivity::class.java))
}

@Composable
private fun Verdland(atHome: (Boolean) -> Unit, openPc: () -> Unit) {
    val config by Pc.config.collectAsStateWithLifecycle()
    val state by Pc.state.collectAsStateWithLifecycle()
    val notice by Pc.notice.collectAsStateWithLifecycle()
    var place by rememberSaveable { mutableStateOf(Place.HOME) }
    var order by remember { mutableStateOf<PcConfig?>(null) }
    var language by rememberSaveable { mutableStateOf(WindowsLanguages.forPhone()) }
    var license by remember { mutableStateOf<Component?>(null) }

    val unfinished = config?.let { it.stage != Stage.READY } == true
    val shown = when {
        unfinished && place != Place.MICROSOFT -> Place.SETUP
        place == Place.SETUP || (place == Place.SETTINGS && config == null) -> Place.HOME
        place == Place.MICROSOFT && order == null && !unfinished -> Place.CREATE
        place == Place.LICENSE && license == null -> Place.LICENSES
        else -> place
    }
    LaunchedEffect(shown) { atHome(shown == Place.HOME); if (shown != place) place = shown }
    val back = {
        place = when (shown) {
            Place.MICROSOFT -> if (unfinished) Place.SETUP else Place.CREATE
            Place.LICENSES -> Place.ABOUT
            Place.LICENSE -> Place.LICENSES
            else -> Place.HOME
        }
    }
    BackHandler(shown != Place.HOME && shown != Place.SETUP) { back() }

    AnimatedContent(shown, Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), { fadeIn() togetherWith fadeOut() }, label = "place") { p ->
        when (p) {
            Place.HOME -> HomeScreen(config, state, { place = it }, openPc)
            Place.CREATE -> CreateScreen(
                back,
                onDownload = { c, l -> order = c; language = l; place = Place.MICROSOFT },
                onCreate = { Pc.create(it); place = Place.SETUP },
            )
            Place.MICROSOFT -> MicrosoftPage(language, back) { link ->
                val new = order
                order = null
                if (unfinished) Pc.continueSetup(link) else if (new != null) Pc.create(new.copy(link = link))
                place = Place.SETUP
            }
            Place.SETUP -> config?.let { SetupScreen(it, state) { place = Place.MICROSOFT } }
            Place.SETTINGS -> config?.let { SettingsScreen(it, state, back) }
            Place.ABOUT -> AboutScreen(back) { place = Place.LICENSES }
            Place.LICENSES -> LicensesScreen(back) { license = it; place = Place.LICENSE }
            Place.LICENSE -> license?.let { LicenseText(it, back) }
        }
    }

    notice?.let {
        AlertDialog(
            onDismissRequest = { Pc.notice.value = null }, confirmButton = { TextButton({ Pc.notice.value = null }) { Text("OK") } },
            text = { Text(it, style = MaterialTheme.typography.bodyLarge) }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        )
    }
}
