package app.verdland.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import app.verdland.vm.Pc
import app.verdland.vm.PcConfig
import app.verdland.vm.PcState
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun SettingsScreen(config: PcConfig, state: PcState, onBack: () -> Unit) {
    var asking by remember { mutableStateOf<String?>(null) }
    val off = state is PcState.Off && !state.suspended
    val phone = Pc.phone
    Page("PC settings", onBack) {
        if (!off) Note(
            if (state is PcState.Off) "Your PC is suspended. Memory, processor, screen and network can be changed after Windows has been shut down."
            else "Memory, processor, screen and network can be changed while the PC is shut down.",
        )
        Panel {
            var ram by remember(config.ramMb) { mutableStateOf(config.ramMb / 256f) }
            Setting(
                Icons.Chip, "Memory", memory(ram.roundToInt() * 256),
                if (ram * 256 > phone.recommendedRamMb * 1.2f) "More than recommended: Android may close the PC to free memory" else "Recommended for this phone: ${memory(phone.recommendedRamMb)}",
            ) {
                Slider(ram, { ram = it }, enabled = off, valueRange = 8f..(phone.maxRamMb / 256f), onValueChangeFinished = { Pc.update { it.copy(ramMb = ram.roundToInt() * 256) } })
            }
            Line()
            Setting(Icons.Spark, "Processor cores", "${config.cores}", "Recommended for this phone: ${phone.recommendedCores}. More cores also make the phone warmer") {
                Segments((2..phone.maxCores).filter { it <= 4 || it % 2 == 0 }, config.cores, { "$it" }, off) { n -> Pc.update { it.copy(cores = n) } }
            }
            Line()
            Setting(Icons.Screen, "Screen", "${config.width} × ${config.height}", "Larger screens show more, but draw more slowly") {
                val sizes = listOf(720, 900, 1080).map { phone.screenFor(it) }
                Segments(sizes, config.width to config.height, { (_, h) -> if (h == 720) "Fast" else if (h == 900) "Balanced" else "Sharp" }, off) { (w, h) -> Pc.update { it.copy(width = w, height = h) } }
            }
        }
        Panel {
            SwitchRow(Icons.Play, "Open the PC with the app", "Opening Verdland takes you straight to Windows", config.openAtOnce) { on -> Pc.update { it.copy(openAtOnce = on) } }
            Line()
            Setting(
                Icons.Pause, "Suspend when you are away", if (config.awayMinutes == 0) "Never" else "",
                if (config.awayMinutes == 0) "The PC keeps running in the background and uses the battery" else "Open programs are kept, and the PC is back in seconds. Downloads in Windows pause meanwhile",
            ) { Segments(listOf(2, 10, 60, 0), config.awayMinutes, { if (it == 0) "Never" else if (it == 60) "1 hour" else "$it min" }) { n -> Pc.update { it.copy(awayMinutes = n) } } }
        }
        Panel {
            SwitchRow(Icons.Sound, "Sound", "Heard while the PC is on the screen", config.sound) { on -> Pc.update { it.copy(sound = on) } }
            Line()
            if (off) SwitchRow(Icons.Globe, "Internet", "Windows uses your phone’s connection", config.network) { on -> Pc.update { it.copy(network = on) } }
            else InfoRow(Icons.Globe, "Internet", if (config.network) "Windows uses your phone’s connection" else "Off")
            Line()
            PhoneFilesRow(config)
        }
        if (state is PcState.Off && state.suspended) Panel {
            LinkRow(Icons.Power, "Discard the suspended state", "Start Windows fresh. Unsaved work in open programs is lost") { asking = "discard" }
        }
        Panel {
            LinkRow(Icons.Trash, "Delete this PC", "Removes Windows and everything in it from your phone", enabled = state is PcState.Off) { asking = "delete" }
        }
        if (state !is PcState.Off) Text("Shut the PC down before you delete it.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    when (asking) {
        "delete" -> Ask("Delete ${config.title}?", "Windows, your programs and all files inside the PC are deleted from this phone. This cannot be undone.", "Delete", danger = true, onNo = { asking = null }) {
            asking = null
            Pc.delete()
            onBack()
        }
        "discard" -> Ask("Discard the suspended state?", "Programs that were open are closed, and unsaved work in them is lost. Files on the PC’s disk stay.", "Discard", danger = true, onNo = { asking = null }) {
            asking = null
            Pc.discardSuspended()
        }
    }
}

/** 3584 -> "3.5 GB" */
fun memory(mb: Int) = "%.2f".format(Locale.US, mb / 1024f).trimEnd('0').trimEnd('.') + " GB"

@Composable
private fun Setting(icon: ImageVector, title: String, value: String, text: String, control: @Composable () -> Unit) =
    Column(Modifier.padding(horizontal = 18.dp, vertical = 15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Icon(icon, null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(value, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
        }
        control()
    }
