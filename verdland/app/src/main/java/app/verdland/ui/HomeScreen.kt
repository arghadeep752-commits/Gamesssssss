package app.verdland.ui

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.verdland.R
import app.verdland.vm.Pc
import app.verdland.vm.PcConfig
import app.verdland.vm.PcState
import app.verdland.vm.Phone
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun HomeScreen(config: PcConfig?, state: PcState, go: (Place) -> Unit, create: (PcConfig) -> Unit, openPc: () -> Unit) = Box(
    Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding(), contentAlignment = Alignment.TopCenter,
) {
    Column(Modifier.widthIn(max = 620.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp)) {
        Row(Modifier.fillMaxWidth().height(64.dp), verticalAlignment = Alignment.CenterVertically) {
            Image(painterResource(R.drawable.ic_mark), null, Modifier.size(34.dp))
            Text("Verdland", Modifier.padding(start = 10.dp).weight(1f).semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
            IconButton({ go(Place.ABOUT) }) { Icon(Icons.Info, "About Verdland") }
        }
        if (config == null) Welcome(go, create) else MyPc(config, state, go, openPc)
    }
}

@Composable
private fun Welcome(go: (Place) -> Unit, create: (PcConfig) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
    Monitor(null, 16 / 9f, Modifier.padding(top = 6.dp), null)
    Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("A real Windows 11 PC, inside your phone", style = MaterialTheme.typography.displaySmall)
        Text(
            "One tap, once: Verdland gets Windows from Microsoft (about 8.5 GB) and sets it up in the background, also on slow internet. After that it opens with the app.",
            style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    val phone = Pc.phone
    val check = checks(phone)
    val links = LocalUriHandler.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        MainButton("Get my Windows PC", Icons.Spark, enabled = phone.is64Bit && phone.freeBytes >= Phone.NEEDED_BYTES) {
            create(PcConfig.suitedTo(phone).copy(language = WindowsLanguages.forPhone()))
        }
        Text(
            "By tapping you accept the Microsoft Software License Terms for Windows 11. Windows needs its own licence; without one it runs, but asks you to activate it.",
            Modifier.padding(top = 8.dp, start = 6.dp, end = 6.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center,
        )
        Row {
            TextButton({ runCatching { links.openUri(LICENSE_TERMS) } }) { Text("Read the terms") }
            TextButton({ go(Place.CREATE) }, enabled = phone.is64Bit) { Text("Choose the details") }
        }
    }
    SectionTitle("This phone")
    Panel {
        CheckRow(check.memory, "${phone.ramGb} GB of memory", check.memoryText)
        Line()
        CheckRow(check.storage, "${gigabytes(phone.freeBytes)} free storage", check.storageText)
        Line()
        CheckRow(check.speed, if (phone.is64Bit) "${phone.cores}-core processor" else "32-bit processor", check.speedText)
    }
}

private enum class Level { GOOD, MIDDLE, BAD }
private class Checks(val memory: Level, val memoryText: String, val storage: Level, val storageText: String, val speed: Level, val speedText: String)

@Composable
private fun checks(phone: Phone): Checks {
    val (memory, memoryText) = when {
        phone.ramGb >= 12 -> Level.GOOD to "Plenty: Windows gets ${phone.recommendedRamMb / 1024} GB of it"
        phone.ramGb >= 8 -> Level.GOOD to "Enough for Windows and a few programs"
        phone.ramGb >= 6 -> Level.MIDDLE to "Works for light use. Close other apps first"
        else -> Level.BAD to "Windows 11 is not usable with so little. 8 GB is a good minimum"
    }
    val (storage, storageText) = when {
        phone.freeBytes >= Phone.NEEDED_BYTES * 3 / 2 -> Level.GOOD to "Setting up needs about 30 GB, your PC about 20 GB afterwards"
        phone.freeBytes >= Phone.NEEDED_BYTES -> Level.MIDDLE to "Just enough to set up Windows"
        else -> Level.BAD to "Setting up needs about 30 GB. Free ${gigabytes(Phone.NEEDED_BYTES - phone.freeBytes)} more"
    }
    return Checks(
        memory, memoryText, storage, storageText,
        if (!phone.is64Bit) Level.BAD else if (phone.kvm) Level.GOOD else Level.MIDDLE,
        when {
            !phone.is64Bit -> "Windows 11 needs a 64-bit ARM phone"
            phone.kvm -> "This phone can run Windows directly on its processor, near full speed"
            else -> "Windows runs in an emulated processor: patient work like documents and the web, not games"
        },
    )
}

@Composable
private fun CheckRow(level: Level, title: String, text: String) = InfoRow(
    when (level) { Level.GOOD -> Icons.Check; Level.MIDDLE -> Icons.Info; Level.BAD -> Icons.Warning }, title, text,
    when (level) { Level.GOOD -> MaterialTheme.colorScheme.primary; Level.MIDDLE -> if (MaterialTheme.colorScheme.background == Night) Amber else Color(0xFF9A6200); Level.BAD -> MaterialTheme.colorScheme.error },
)

@Composable
private fun MyPc(config: PcConfig, state: PcState, go: (Place) -> Unit, openPc: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
    val version by Pc.pictureVersion.collectAsState()
    val picture by produceState<ImageBitmap?>(null, version) {
        value = withContext(Dispatchers.IO) { runCatching { BitmapFactory.decodeFile(Pc.picture.path)?.asImageBitmap() }.getOrNull() }
    }
    val running = state is PcState.Running
    val action: () -> Unit = {
        when (state) {
            is PcState.Off -> { Pc.start(); openPc() }
            is PcState.Running, is PcState.Starting, is PcState.ShuttingDown -> openPc()
            else -> Unit
        }
    }
    Monitor(
        picture.takeIf { running || (state as? PcState.Off)?.suspended == true || state is PcState.Suspending }, config.width.toFloat() / config.height,
        Modifier.padding(top = 6.dp), action,
    ) { StatusChip(state, Modifier.padding(12.dp)) }

    Column {
        Text(config.title, style = MaterialTheme.typography.headlineMedium)
        Text("${config.windowsName} · ${memory(config.ramMb)} memory · ${config.cores} cores", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    when (state) {
        is PcState.Off -> MainButton(if (state.suspended) "Continue where you left off" else "Start", Icons.Play, onClick = action)
        is PcState.Running -> {
            MainButton("Open", Icons.Screen, onClick = action)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                SoftButton("Suspend", Icons.Pause, Modifier.weight(1f)) { Pc.suspend() }
                SoftButton("Shut down", Icons.Power, Modifier.weight(1f)) { Pc.shutDown() }
            }
        }
        is PcState.Suspending -> { Text("Saving everything that is open…", style = MaterialTheme.typography.titleSmall); ProgressLine(state.progress) }
        is PcState.ShuttingDown -> {
            Text("Windows is shutting down…", style = MaterialTheme.typography.titleSmall)
            ProgressLine(null)
            SoftButton("Turn off now", Icons.Power, Modifier.fillMaxWidth()) { Pc.forceOff() }
        }
        else -> MainButton("Open", Icons.Screen, onClick = action)
    }
    val used by produceState(0L, state::class) { value = withContext(Dispatchers.IO) { Pc.usedBytes() } }
    Panel {
        PhoneFilesRow(config)
        Line()
        LinkRow(Icons.Settings, "PC settings", "Memory, processor, screen, sound, network") { go(Place.SETTINGS) }
        Line()
        InfoRow(Icons.Storage, "Storage", if (used == 0L) "Measuring…" else "${gigabytes(used)} on this phone, ${gigabytes(Pc.phone.freeBytes)} still free")
    }
}

@Composable
fun PhoneFilesRow(config: PcConfig) {
    val files = rememberFileAccess()
    SwitchRow(
        Icons.Folder, "Phone files in Windows",
        when {
            !config.sharePhone -> "Off"
            files.allowed -> "Your phone’s storage is drive P: in Windows"
            else -> "Tap to allow Verdland to read your files"
        },
        config.sharePhone && files.allowed,
    ) { on ->
        Pc.update { it.copy(sharePhone = on) }
        if (on && !files.allowed) files.ask()
    }
}

/** The PC's screen in a frame, or Verdland's own wallpaper while it is off. */
@Composable
fun Monitor(picture: ImageBitmap?, ratio: Float, modifier: Modifier = Modifier, onClick: (() -> Unit)?, overlay: @Composable () -> Unit = {}) {
    val frame = MaterialTheme.shapes.large
    Box(
        modifier.fillMaxWidth().aspectRatio(ratio).clip(frame)
            .background(Brush.linearGradient(listOf(Color(0xFF0D3B29), Color(0xFF0A231A), Color(0xFF08150F))))
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), frame)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClickLabel = "Open the PC", onClick = onClick) else Modifier),
    ) {
        if (picture != null) Image(picture, "The PC’s screen", Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
            Image(painterResource(R.drawable.ic_mark), null, Modifier.size(76.dp))
            Spacer(Modifier.height(6.dp))
            Text("VERDLAND", style = MaterialTheme.typography.labelMedium.copy(letterSpacing = MaterialTheme.typography.labelMedium.fontSize * 0.32f), color = Color(0xFFDDF3E6), textAlign = TextAlign.Center)
        }
        overlay()
    }
}

@Composable
private fun StatusChip(state: PcState, modifier: Modifier) {
    val (text, color) = when (state) {
        is PcState.Running -> "Running" to Mint
        is PcState.Starting -> (if (state.resuming) "Continuing" else "Starting") to Lime
        is PcState.Suspending -> "Suspending" to Lime
        is PcState.ShuttingDown -> "Shutting down" to Lime
        is PcState.Off -> if (state.suspended) "Suspended" to Amber else "Off" to Color(0xFF9FB8AA)
        else -> "" to Color.Transparent
    }
    Row(
        modifier.clip(CircleShape).background(Color(0xD907130E)).padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(color))
        Text(text, style = MaterialTheme.typography.labelSmall, color = Color(0xFFEAF6EE))
    }
}
