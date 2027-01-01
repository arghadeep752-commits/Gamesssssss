package app.verdland.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import app.verdland.vm.Pc
import app.verdland.vm.PcConfig
import app.verdland.vm.PcState
import app.verdland.vm.Stage

/** Shows how the new PC comes along, and its screen as soon as it has one. */
@Composable
fun SetupScreen(config: PcConfig, state: PcState, onNewLink: () -> Unit) {
    var asking by remember { mutableStateOf<String?>(null) }
    val context = LocalContext.current
    val notifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { askForBackground(context) }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else askForBackground(context)
    }

    val step = when {
        state is PcState.FirstStart -> 2
        state is PcState.Preparing -> 1
        state is PcState.Downloading -> 0
        config.stage == Stage.DOWNLOAD -> 0
        else -> 1
    }
    val stopped = state as? PcState.SetupStopped
    Page(if (stopped != null) "Your PC is not finished yet" else "Creating your PC", null, footer = {
        if (stopped != null) {
            if (stopped.needsLink) MainButton("Open Microsoft’s page", Icons.Globe, onClick = onNewLink)
            else MainButton("Continue", Icons.Play) { Pc.continueSetup() }
            SoftButton("Delete this PC", Icons.Trash, Modifier.fillMaxWidth()) { asking = "delete" }
        } else SoftButton("Stop", Icons.Close, Modifier.fillMaxWidth()) { asking = "stop" }
    }) {
        if (state is PcState.FirstStart) LivePicture(config)
        else Monitor(null, config.width.toFloat() / config.height, onClick = null)

        Panel {
            Step(1, "Get Windows from Microsoft", if (config.isoUri != null) "Using your ISO file" else null, step, 0) {
                if (state is PcState.Downloading) {
                    ProgressLine(if (state.total > 0) state.done.toFloat() / state.total else null)
                    val amount = if (state.total > 0) "${gigabytes(state.done)} of ${gigabytes(state.total)}" else if (state.done > 0) "${gigabytes(state.done)} so far" else null
                    val now = state.waiting?.let { explain(it) } ?: remaining(state) ?: if (amount == null) "Connecting…" else null
                    Detail(listOfNotNull(amount, now).joinToString(" · ").replaceFirstChar { it.uppercase() })
                    if (state.waiting == PcState.Waiting.WIFI) SoftButton("Use mobile data", Icons.Globe) { Pc.update { it.copy(mobileData = true) } }
                }
            }
            Line()
            Step(2, "Put it onto your PC’s disk", "Usually takes a few minutes", step, 1) {
                if (state is PcState.Preparing) {
                    ProgressLine(if (state.phase == "apply") state.progress else null)
                    Detail(if (state.phase == "apply") "${(state.progress * 100).toInt()} %" else "Preparing…")
                }
            }
            Line()
            Step(3, "Start Windows for the first time", "Windows gets to know its new PC. This is the longest part, often 30 to 90 minutes", step, 2) {
                if (state is PcState.FirstStart) {
                    ProgressLine(null)
                    Detail(if (state.seconds < 60) "Started just now" else "${state.seconds / 60} min so far")
                }
            }
        }
        if (stopped?.message != null) Note(stopped.message, warning = true)
        else if (stopped == null) Note(
            if (step == 2) "Keep your phone on the charger. You can use other apps, and a message tells you when your PC is ready. It only takes this long once."
            else "You can close Verdland and use your phone: this goes on in the background, also on slow internet and after a restart. A message tells you when your PC is ready.",
        )
    }
    when (asking) {
        "stop" -> Ask(
            "Stop creating your PC?", if (step == 0) "What is downloaded so far is kept, so you can continue later." else "You can continue later. Windows then starts this step again.",
            "Stop", onNo = { asking = null },
        ) { asking = null; Pc.pauseSetup() }
        "delete" -> Ask("Delete this PC?", "The downloaded files are deleted too.", "Delete", danger = true, onNo = { asking = null }) { asking = null; Pc.delete() }
    }
}

/** The phone's battery saver must not stop a setup that takes hours. Asked once. */
@SuppressLint("BatteryLife")
private fun askForBackground(context: Context) {
    if (Pc.config.value?.askedForBackground != false) return
    Pc.update { it.copy(askedForBackground = true) }
    if (context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)) return
    runCatching { context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))) }
}

fun explain(w: PcState.Waiting) = when (w) {
    PcState.Waiting.LINK -> "asking Microsoft for the download"
    PcState.Waiting.INTERNET -> "waiting for the internet"
    PcState.Waiting.WIFI -> "waiting for Wi-Fi"
    PcState.Waiting.RETRY -> "weak connection, trying again"
}

private fun remaining(s: PcState.Downloading): String? {
    if (s.bytesPerSecond < 1000) return null
    val minutes = (s.total - s.done) / s.bytesPerSecond / 60
    return when { minutes < 1 -> "less than a minute left"; minutes < 90 -> "about ${minutes + 1} min left"; else -> "about ${(minutes + 30) / 60} hours left" }
}

@Composable
private fun Detail(text: String) = Text(text, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)

@Composable
private fun Step(number: Int, title: String, text: String?, current: Int, index: Int, progress: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    val done = current > index
    val active = current == index
    Row(Modifier.padding(horizontal = 16.dp, vertical = 15.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(
            Modifier.size(30.dp).clip(CircleShape).background(if (done) c.primary else if (active) c.primaryContainer else Color.Transparent)
                .border(1.5.dp, if (done || active) c.primary else c.outline, CircleShape), Alignment.Center,
        ) {
            if (done) Icon(Icons.Check, "Done", Modifier.size(17.dp), tint = c.onPrimary)
            else Text("$number", style = MaterialTheme.typography.labelSmall, color = if (active) c.onPrimaryContainer else c.onSurfaceVariant)
        }
        Column(Modifier.weight(1f).padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = if (done || active) c.onSurface else c.onSurfaceVariant)
            if (text != null && active) Text(text, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
            if (active) progress()
        }
    }
}

/** The PC's screen right now, to watch only. */
@Composable
private fun LivePicture(config: PcConfig) {
    val frame = MaterialTheme.shapes.large
    Box(
        Modifier.fillMaxWidth().aspectRatio(config.width.toFloat() / config.height).clip(frame).background(Color.Black)
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), frame),
    ) {
        AndroidView({ PcView(it, interactive = false).apply { Pc.machine?.let { vm -> connect(vm, sound = false) } } }, Modifier.fillMaxSize(), onRelease = { it.disconnect() })
    }
}
