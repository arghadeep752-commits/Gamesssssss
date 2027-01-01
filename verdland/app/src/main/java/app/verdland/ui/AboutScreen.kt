package app.verdland.ui

import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import app.verdland.BuildConfig
import app.verdland.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray

const val SOURCE_CODE = "https://github.com/arghadeep752-commits/Gamesssssss/tree/claude/kind-meitner-jakfqp/verdland"

/** One piece of open-source software inside the app. */
class Component(val name: String, val version: String, val license: String, val files: List<String>)

private fun components(context: Context): List<Component> = listOf("own.json", "engine.json").flatMap { name ->
    val a = JSONArray(context.assets.open("licenses/$name").bufferedReader().use { it.readText() })
    val folder = name.removeSuffix(".json")
    (0 until a.length()).map { i ->
        a.getJSONObject(i).run {
            Component(getString("name"), getString("version"), getString("license"), getJSONArray("files").let { f -> (0 until f.length()).map { "licenses/$folder/${f.getString(it)}" } })
        }
    }
}

@Composable
fun AboutScreen(onBack: () -> Unit, onLicenses: () -> Unit) = Page("About", onBack) {
    val links = LocalUriHandler.current
    Row(Modifier.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Image(painterResource(R.drawable.ic_mark), null, Modifier.size(64.dp))
        Column {
            Text("Verdland", style = MaterialTheme.typography.headlineMedium)
            Text("Version ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    SectionTitle("How it works")
    Panel {
        InfoRow(Icons.Chip, "A complete virtual PC", "QEMU builds a PC in software: processor, memory, disk, TPM 2.0 security chip, Secure Boot, screen, sound and network.")
        Line()
        InfoRow(Icons.Leaf, "Genuine, unchanged Windows", "Windows 11 for ARM comes straight from Microsoft. It also runs programs made for Intel and AMD PCs, through Microsoft’s own translation.")
        Line()
        InfoRow(Icons.Storage, "Everything stays on your phone", "Your PC lives in Verdland’s private storage. Verdland has no account, no ads and no tracking, and only connects to Microsoft to get Windows.")
    }
    SectionTitle("Good to know")
    Panel {
        InfoRow(Icons.Clock, "It is slower than a real PC", "Most phones do not let apps use their processor’s virtualisation, so every instruction is translated. Give Windows time, and suspend instead of shutting down.")
        Line()
        InfoRow(Icons.Warning, "No graphics card", "Windows draws everything with the processor. 3D games and video editing do not work well.")
        Line()
        InfoRow(Icons.Info, "Independent app", "Verdland is not made or endorsed by Microsoft. Windows is a trademark of Microsoft, and its licence is between you and Microsoft.")
    }
    Panel {
        LinkRow(Icons.File, "Open-source licences", "The software that Verdland is built on", onClick = onLicenses)
        Line()
        LinkRow(Icons.Globe, "Source code", "Verdland is free software under the GNU GPL, version 3 or later") { runCatching { links.openUri(SOURCE_CODE) } }
    }
}

@Composable
fun LicensesScreen(onBack: () -> Unit, onOpen: (Component) -> Unit) {
    val context = LocalContext.current
    val list = remember { components(context) }
    ListFrame("Open-source licences", onBack) {
        LazyColumn(Modifier.fillMaxSize()) {
            items(list) { c ->
                LinkRow(Icons.File, c.name, "${c.version} · ${c.license}") { onOpen(c) }
            }
        }
    }
}

@Composable
fun LicenseText(component: Component, onBack: () -> Unit) {
    val context = LocalContext.current
    val text by produceState(emptyList<String>(), component) {
        value = withContext(Dispatchers.IO) {
            component.files.flatMap { f -> context.assets.open(f).bufferedReader().use { it.readText() }.split("\n\n") + "" }
        }
    }
    ListFrame(component.name, onBack) {
        LazyColumn(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
            items(text) { Text(it, Modifier.padding(bottom = 10.dp), style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Default)) }
        }
    }
}

@Composable
private fun ListFrame(title: String, onBack: () -> Unit, content: @Composable () -> Unit) =
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().height(60.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onBack) { Icon(Icons.Back, "Back") }
            Text(title, Modifier.padding(start = 4.dp), style = MaterialTheme.typography.titleLarge)
        }
        content()
    }
