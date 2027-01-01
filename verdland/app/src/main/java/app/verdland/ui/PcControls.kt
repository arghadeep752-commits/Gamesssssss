package app.verdland.ui

import android.graphics.BitmapFactory
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.verdland.core.Keys
import app.verdland.vm.Pc
import app.verdland.vm.PcState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val Glass = Color(0xF20E2119)

/** The PC's picture, with a small tab at the edge that opens the tools. */
@Composable
fun PcControls(pc: PcView, toggleKeyboard: () -> Unit, paste: () -> Unit, leave: () -> Unit) {
    val state by Pc.state.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    var keys by remember { mutableStateOf(false) }
    var trackpad by remember { mutableStateOf(pc.touchMode == PcView.TouchMode.TRACKPAD) }
    var asking by remember { mutableStateOf(false) }
    val held = remember { mutableStateListOf<Int>() }
    pc.takeModifiers = { held.toList().also { held.clear() } }
    pc.onThreeFingerTap = toggleKeyboard
    val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView({ pc }, Modifier.fillMaxSize())

        when (val s = state) {
            is PcState.Starting -> {
                // What was open is shown at once; it reacts as soon as its memory has been read back.
                if (s.resuming) LastPicture()
                if (s.resuming) Waking(Modifier.align(Alignment.BottomCenter)) else Waiting("Starting your PC", null)
            }
            is PcState.Suspending -> Waiting("Saving everything that is open", s.progress)
            else -> Unit
        }

        if (keys || typing) KeyBar(
            pc, held,
            Modifier.align(Alignment.BottomCenter).offset { IntOffset(0, -pc.covered) }.windowInsetsPadding(WindowInsets.displayCutout),
        )

        var tab by remember { mutableFloatStateOf(0f) }
        AnimatedVisibility(!open, Modifier.align(Alignment.CenterEnd), fadeIn(), fadeOut()) {
            Box(
                Modifier.offset { IntOffset(0, tab.toInt()) }.padding(vertical = 6.dp).width(30.dp).heightIn(min = 84.dp)
                    .pointerInput(Unit) { detectVerticalDragGestures { _, d -> tab = (tab + d).coerceIn(-size.height * 1.4f, size.height * 1.4f) } }
                    .clickable(role = Role.Button) { open = true }.semantics { contentDescription = "Open the tools" },
                Alignment.CenterEnd,
            ) { Box(Modifier.padding(end = 5.dp).size(5.dp, 62.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.55f)).border(0.5.dp, Color.Black.copy(alpha = 0.4f), CircleShape)) }
        }
        if (open) Box(Modifier.fillMaxSize().pointerInput(Unit) { awaitPointerEventScope { while (true) { awaitPointerEvent(); open = false } } })
        AnimatedVisibility(open, Modifier.align(Alignment.CenterEnd), slideInHorizontally { it } + fadeIn(), slideOutHorizontally { it } + fadeOut()) {
            Column(
                Modifier.windowInsetsPadding(WindowInsets.displayCutout).padding(10.dp).widthIn(max = 250.dp).clip(RoundedCornerShape(24.dp)).background(Glass)
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(24.dp)).verticalScroll(rememberScrollState()).padding(8.dp),
            ) {
                Tool(Icons.Keyboard, "Keyboard") { open = false; toggleKeyboard() }
                Tool(if (trackpad) Icons.Pointer else Icons.Touch, if (trackpad) "Trackpad" else "Direct touch", if (trackpad) "Tap to switch to direct touch" else "Tap to switch to a trackpad") {
                    trackpad = !trackpad
                    pc.touchMode = if (trackpad) PcView.TouchMode.TRACKPAD else PcView.TouchMode.DIRECT
                }
                Tool(Icons.Command, if (keys) "Hide special keys" else "Special keys") { keys = !keys; open = false }
                Tool(Icons.Paste, "Type copied text") { open = false; paste() }
                Tool(Icons.Home, "Verdland home", "Settings. The PC keeps running") { open = false; leave() }
                Tool(Icons.Pause, "Suspend", "Continue later where you left off") { open = false; Pc.suspend() }
                Tool(Icons.Power, if (state is PcState.ShuttingDown) "Turn off now" else "Shut down") {
                    open = false
                    if (state is PcState.ShuttingDown) asking = true else Pc.shutDown()
                }
            }
        }
    }
    if (asking) Ask("Turn off now?", "Windows has not finished shutting down. Unsaved work is lost.", "Turn off", danger = true, onNo = { asking = false }) { asking = false; Pc.forceOff() }
}

@Composable
private fun LastPicture() {
    val picture by produceState<ImageBitmap?>(null) {
        value = withContext(Dispatchers.IO) { runCatching { BitmapFactory.decodeFile(Pc.picture.path)?.asImageBitmap() }.getOrNull() }
    }
    picture?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit) }
}

/** A small sign that the picture is not live yet. It is gone in seconds. */
@Composable
private fun Waking(modifier: Modifier) = Row(
    modifier.padding(bottom = 8.dp).clip(CircleShape).background(Glass).padding(horizontal = 14.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
) {
    CircularProgressIndicator(Modifier.size(14.dp), color = Mint, strokeWidth = 2.dp)
    Text("Waking up", style = MaterialTheme.typography.labelMedium, color = Color(0xFFEAF6EE))
}

@Composable
private fun Waiting(text: String, progress: Float?) = Box(Modifier.fillMaxSize().background(Night.copy(alpha = 0.86f)), Alignment.Center) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp)) {
        if (progress == null) CircularProgressIndicator(color = Mint) else ProgressLine(progress, Modifier.width(220.dp))
        Text(text, style = MaterialTheme.typography.titleMedium, color = Color(0xFFEAF6EE))
    }
}

@Composable
private fun Tool(icon: ImageVector, title: String, text: String? = null, onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 14.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
) {
    Icon(icon, null, Modifier.size(22.dp), tint = Mint)
    Column {
        Text(title, style = MaterialTheme.typography.titleSmall, color = Color(0xFFEAF6EE))
        if (text != null) Text(text, style = MaterialTheme.typography.labelSmall, color = Color(0xFF9FB8AA))
    }
}

/** Keys that the phone's keyboard does not have. Ctrl, Alt, Shift and Win stay down for the next key. */
@Composable
private fun KeyBar(pc: PcView, held: MutableList<Int>, modifier: Modifier) {
    var functions by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().background(Glass).horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val hold = listOf("Ctrl" to Keys.CTRL, "Alt" to Keys.ALT, "Shift" to Keys.SHIFT, "Win" to Keys.WIN)
        Key("Esc") { pc.press(Keys.ESC) }
        Key("Tab") { pc.press(Keys.TAB) }
        hold.forEach { (name, code) ->
            Key(name, code in held) {
                if (code in held) {
                    held.remove(code)
                    if (code == Keys.WIN) { held.clear(); pc.press(Keys.WIN) } // a second tap opens the Start menu
                } else held.add(code)
            }
        }
        Key("←") { pc.press(Keys.LEFT) }
        Key("↑") { pc.press(Keys.UP) }
        Key("↓") { pc.press(Keys.DOWN) }
        Key("→") { pc.press(Keys.RIGHT) }
        Key("Fn", functions) { functions = !functions }
        if (functions) (1..12).forEach { n -> Key("F$n") { pc.press(Keys.function(n)) } }
        Key("Del") { pc.press(Keys.DELETE) }
        Key("Home") { pc.press(Keys.HOME) }
        Key("End") { pc.press(Keys.END) }
        Key("PgUp") { pc.press(Keys.PAGE_UP) }
        Key("PgDn") { pc.press(Keys.PAGE_DOWN) }
        Key("Ctrl+Alt+Del") { held.clear(); pc.press(Keys.CTRL, Keys.ALT, Keys.DELETE) }
    }
}

@Composable
private fun Key(name: String, on: Boolean = false, onClick: () -> Unit) = Box(
    Modifier.clip(RoundedCornerShape(10.dp)).background(if (on) Mint else Color(0xFF1A362A)).clickable(role = Role.Button, onClick = onClick)
        .heightIn(min = 40.dp).widthIn(min = 46.dp).padding(horizontal = 12.dp, vertical = 9.dp),
    Alignment.Center,
) { Text(name, style = MaterialTheme.typography.labelMedium, color = if (on) Color(0xFF05291A) else Color(0xFFEAF6EE)) }
