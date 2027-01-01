package app.verdland.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import app.verdland.vm.MicrosoftWeb

/** Microsoft's own download page. Verdland picks the edition and language on it, and takes over the link. */
@Composable
fun MicrosoftPage(language: String, onBack: () -> Unit, onLink: (String) -> Unit) {
    var mode by remember { mutableStateOf("auto") } // auto, manual, offline
    var taken by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().background(c.background).safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().height(60.dp).padding(start = 8.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onBack) { Icon(Icons.Back, "Back") }
            Column(Modifier.padding(start = 4.dp)) {
                Text("Windows 11 from Microsoft", style = MaterialTheme.typography.titleMedium)
                Text("www.microsoft.com", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
            }
        }
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AnimatedVisibility(mode == "auto") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Getting your download link. This takes a few seconds, and you don’t need to do anything.", style = MaterialTheme.typography.bodyMedium)
                    ProgressLine(null)
                }
            }
            AnimatedVisibility(mode == "manual") {
                Note("Please finish on the page yourself: choose Windows 11 and Confirm, then your language and Confirm, then the Download button.")
            }
            AnimatedVisibility(mode == "offline") { Note("Microsoft’s page did not open. Check your internet connection, go back and try again.", warning = true) }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            AndroidView({ context ->
                MicrosoftWeb.open(context, language) { answer ->
                    when (answer) {
                        is MicrosoftWeb.Answer.Link -> if (!taken) { taken = true; onLink(answer.link) }
                        MicrosoftWeb.Answer.Stuck -> mode = "manual"
                        MicrosoftWeb.Answer.Offline, MicrosoftWeb.Answer.Closed -> mode = "offline"
                    }
                }
            }, Modifier.fillMaxSize(), onRelease = { it.destroy() })
        }
    }
}
