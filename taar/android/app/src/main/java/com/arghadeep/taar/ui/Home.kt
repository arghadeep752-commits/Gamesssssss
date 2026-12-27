package com.arghadeep.taar.ui

import android.text.format.DateFormat
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.arghadeep.taar.Asker
import com.arghadeep.taar.Cable
import com.arghadeep.taar.Entry
import com.arghadeep.taar.Hub
import com.arghadeep.taar.Job
import java.util.Date

/** What the screen can ask Android to do. */
interface Actions {
    fun addToClaude()
    fun copyLink()
    fun pickFile()
    fun switchOff()
}

@Composable
fun Off(onStart: () -> Unit) = Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding().padding(24.dp), Alignment.Center) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text("Taar is off", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
        Text("Claude cannot reach any phone through this app.", Modifier.padding(top = 8.dp, bottom = 24.dp), MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge)
        Main("Switch on", onStart)
    }
}

@Composable
fun Home(hub: Hub, actions: Actions) {
    val tick by hub.tick.collectAsState()
    var more by rememberSaveable { mutableStateOf(false) }
    val state = remember(tick) { hub.cable.state }
    val jobs = remember(tick) { hub.jobs.running() }
    val log = remember(tick) { hub.log }
    val known = remember(tick) { hub.store.claudeSeen }
    val c = MaterialTheme.colorScheme

    Box(Modifier.fillMaxSize().background(c.background)) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(horizontal = 20.dp).padding(bottom = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.widthIn(max = 560.dp).fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Taar", Modifier.weight(1f), c.onBackground, style = MaterialTheme.typography.titleLarge)
                    TextButton({ more = true }) { Text("Settings", style = MaterialTheme.typography.labelLarge) }
                }
                Wire(state, Modifier.fillMaxWidth().height(190.dp).padding(top = 8.dp))
                Now(hub, state)
                for (job in jobs) key(job.id) { Running(job) }
                Spacer(Modifier.height(24.dp))
                Claude(known, remember(tick) { hub.online }, actions)
                if (log.isNotEmpty()) Done(log)
            }
        }
    }
    remember(tick) { hub.asker.question }?.let { Ask(it, hub.asker) }
    if (more) More(hub, tick, actions) { more = false }
}

@Composable
private fun Main(text: String, onClick: () -> Unit) = Button(onClick, Modifier.heightIn(min = 52.dp), shape = RoundedCornerShape(14.dp)) { Text(text, style = MaterialTheme.typography.labelLarge) }

@Composable
private fun Plain(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) = OutlinedButton(onClick, modifier.heightIn(min = 52.dp), shape = RoundedCornerShape(14.dp)) {
    Text(text, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onBackground)
}

/** Two phones and the wire between them. It is whole and moving when the other phone is connected. */
@Composable
private fun Wire(state: Cable.State, modifier: Modifier) {
    val c = MaterialTheme.colorScheme
    val linked = state is Cable.State.Ready || state is Cable.State.Bootloader
    val waiting = state !is Cable.State.Empty && !linked
    val move by rememberInfiniteTransition(label = "wire").animateFloat(0f, 1f, infiniteRepeatable(tween(2400, easing = LinearEasing)), label = "pulse")
    val words = if (linked) "The phones are connected" else "The phones are not connected yet"
    Canvas(modifier.semantics { contentDescription = words }) {
        val h = size.height * 0.60f
        val w = h * 0.52f
        val gap = minOf(size.width * 0.34f, 150.dp.toPx())
        val left = Offset(size.width / 2 - gap / 2 - w, size.height * 0.08f)
        val right = Offset(size.width / 2 + gap / 2, size.height * 0.30f)
        val line = 2.5.dp.toPx()
        val color = if (linked) c.tertiary else c.primary

        val a = Offset(left.x + w / 2, left.y + h)
        val b = Offset(right.x + w / 2, right.y + h)
        val drop = size.height * 0.20f
        val path = Path().apply {
            moveTo(a.x, a.y)
            cubicTo(a.x, a.y + drop * 1.7f, b.x - gap * 0.55f, b.y + drop * 0.9f, b.x, b.y)
        }
        if (linked || waiting) {
            drawPath(path, color.copy(alpha = if (linked) 1f else 0.55f), style = Stroke(line * 1.6f, cap = StrokeCap.Round, pathEffect = if (linked) null else PathEffect.dashPathEffect(floatArrayOf(line * 3, line * 4), -move * line * 14)))
            if (linked) PathMeasure().apply { setPath(path, false) }.let { drawCircle(color, line * 2.6f, it.getPosition(it.length * move)) }
        } else {
            val measure = PathMeasure().apply { setPath(path, false) }
            val half = Path()
            measure.getSegment(0f, measure.length * 0.5f, half)
            drawPath(half, color.copy(alpha = 0.8f), style = Stroke(line * 1.6f, cap = StrokeCap.Round))
            drawCircle(color, line * 2.2f, measure.getPosition(measure.length * 0.5f))
        }
        fun phone(at: Offset, fill: Color, edge: Color) {
            val r = CornerRadius(w * 0.17f)
            drawRoundRect(fill, at, Size(w, h), r)
            drawRoundRect(edge, at, Size(w, h), r, Stroke(line))
            drawLine(edge, Offset(at.x + w * 0.38f, at.y + h * 0.07f), Offset(at.x + w * 0.62f, at.y + h * 0.07f), line, StrokeCap.Round)
        }
        phone(left, c.surface, c.onBackground)
        phone(right, if (linked) c.tertiary.copy(alpha = 0.18f) else c.surface, if (linked) c.tertiary else c.onSurfaceVariant)
    }
}

/** What is going on with the cable, and the one thing to do next. */
@Composable
private fun Now(hub: Hub, state: Cable.State) {
    when (state) {
        is Cable.State.Empty -> if (state.reversed) {
            Say("The cable is the wrong way round", "The other phone is in control of the cable. Plug the OTG adapter into this phone. If both phones have USB-C, open the USB notification and choose \"USB controlled by: This device\".")
        } else {
            Say("Connect the other phone", null)
            Steps()
        }
        is Cable.State.NoDebugging -> {
            Say("Switch on USB debugging", "${state.name} is on the cable, but it does not let this phone in yet.")
            Steps(onlyDebugging = true)
        }
        is Cable.State.NeedsPermission -> {
            Say("May Taar use ${state.name}?", "Android asks you on this phone. Tick \"Always\" so that it does not ask again.")
            Main("Ask me again") { hub.cable.askPermission(true) }
        }
        is Cable.State.Connecting -> Say("Connecting to ${state.name}", "This takes a few seconds.")
        is Cable.State.WaitingForAllow -> Say("Now look at the other phone", "Unlock ${state.name}. It asks \"Allow USB debugging?\". Tick \"Always allow from this computer\" and tap Allow.")
        is Cable.State.Ready -> Say(
            "${state.info.name} is connected",
            if (state.info.mode == "device") "Android ${state.info.android}. Tell Claude what to do with it." else "It is in ${state.info.mode} mode.",
        )
        is Cable.State.Bootloader -> Say("${state.name} is in bootloader mode", "Do not touch the cable while Claude is writing to it.")
        is Cable.State.SamsungDownload -> Say("Samsung Download mode", "Taar cannot use this mode. Hold Volume down and Power on that phone for ten seconds to restart it.")
        is Cable.State.Trouble -> {
            Say("That did not work", "${state.message}\n\nPull out the cable, plug it in again, or try another one.")
            Main("Try again") { hub.cable.again() }
        }
    }
}

@Composable
private fun Say(title: String, text: String?) {
    Text(title, Modifier.padding(top = 12.dp), MaterialTheme.colorScheme.onBackground, style = MaterialTheme.typography.headlineMedium)
    if (text != null) Text(text, Modifier.padding(top = 8.dp, bottom = 16.dp), MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge)
}

@Composable
private fun Steps(onlyDebugging: Boolean = false) = Column(Modifier.padding(top = 12.dp)) {
    Step(1, "On the other phone", "Open Settings, About phone. Tap \"Build number\" seven times. Go back, open Developer options (sometimes under System) and switch on \"USB debugging\".")
    if (!onlyDebugging) {
        Step(2, "The cable", "Plug the OTG adapter into this phone and the cable into the other one. It must be a cable that also carries data, not only power.")
        Step(3, "Allow it", "Tap OK here, then Allow on the other phone.")
    }
}

@Composable
private fun Step(number: Int, title: String, text: String) = Row(Modifier.padding(vertical = 8.dp)) {
    val c = MaterialTheme.colorScheme
    Box(Modifier.size(30.dp).clip(CircleShape).background(c.surfaceVariant), Alignment.Center) { Text("$number", color = c.onSurface, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold) }
    Column(Modifier.padding(start = 14.dp)) {
        Text(title, Modifier.padding(top = 3.dp), c.onBackground, style = MaterialTheme.typography.titleMedium)
        Text(text, Modifier.padding(top = 2.dp), c.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
private fun Running(job: Job) = Card(Modifier.padding(top = 12.dp)) {
    val percent = job.percent
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(job.title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        if (percent != null) Text("$percent%", Modifier.padding(start = 12.dp), MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge)
    }
    val bar = Modifier.fillMaxWidth().padding(top = 12.dp).height(6.dp).clip(CircleShape)
    if (percent == null) LinearProgressIndicator(bar, trackColor = MaterialTheme.colorScheme.surfaceVariant)
    else LinearProgressIndicator({ percent / 100f }, bar, trackColor = MaterialTheme.colorScheme.surfaceVariant, drawStopIndicator = {})
}

@Composable
private fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Surface(modifier.fillMaxWidth(), RoundedCornerShape(20.dp), MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.onSurface) { Column(Modifier.padding(18.dp), content = content) }

@Composable
private fun Claude(known: Boolean, online: Boolean, actions: Actions) = Card {
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(if (online) c.tertiary else c.error))
        Text(
            if (!online) "No connection to the internet" else if (known) "Ready for Claude" else "Connect Claude",
            Modifier.padding(start = 10.dp), style = MaterialTheme.typography.titleMedium,
        )
    }
    Text(
        when {
            !online -> "Taar tries again by itself."
            known -> "Claude can use the phone on the cable as long as Taar is on. Everything it does is listed below."
            else -> "Claude opens a page with everything filled in. Tap Add there. You only do this once."
        },
        Modifier.padding(top = 6.dp), c.onSurfaceVariant, style = MaterialTheme.typography.bodyLarge,
    )
    if (!known) Column(Modifier.padding(top = 14.dp), Arrangement.spacedBy(8.dp)) {
        Main("Add to Claude", actions::addToClaude)
        Plain("Copy the link", onClick = actions::copyLink)
    }
}

@Composable
private fun Done(log: List<Entry>) {
    val c = MaterialTheme.colorScheme
    val time = DateFormat.getTimeFormat(LocalContext.current)
    Text("What Claude did", Modifier.padding(top = 28.dp, bottom = 8.dp), c.onBackground, style = MaterialTheme.typography.titleMedium)
    for (e in log.take(30)) key(e.id) {
        Row(Modifier.fillMaxWidth().padding(vertical = 7.dp)) {
            Text(time.format(Date(e.at)), Modifier.width(78.dp), c.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            Text(
                e.text + if (e.running) " ..." else if (!e.ok) " (did not work)" else "",
                Modifier.weight(1f), if (e.running || e.ok) c.onBackground else c.error, style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

@Composable
private fun Ask(q: Asker.Question, asker: Asker) = key(q) {
    var trust by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = {},
        title = { Text(q.title, style = MaterialTheme.typography.titleLarge) },
        text = {
            Column {
                Text(q.text, style = MaterialTheme.typography.bodyLarge)
                Row(Modifier.fillMaxWidth().padding(top = 12.dp).toggleable(trust, role = Role.Checkbox) { trust = it }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(trust, null)
                    Text("Do not ask again for 30 minutes", Modifier.padding(start = 12.dp), style = MaterialTheme.typography.bodyLarge)
                }
            }
        },
        confirmButton = { TextButton({ asker.answer(true, if (trust) 30 else 0) }) { Text("Allow", style = MaterialTheme.typography.labelLarge) } },
        dismissButton = { TextButton({ asker.answer(false) }) { Text("Don't allow", style = MaterialTheme.typography.labelLarge) } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun More(hub: Hub, tick: Long, actions: Actions, onClose: () -> Unit) {
    var change by remember { mutableStateOf(0) }
    var renew by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = c.surfaceContainerLow) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 20.dp)) {
            val ask = remember(change) { hub.store.askFirst }
            Row(Modifier.fillMaxWidth().toggleable(ask, role = Role.Switch) { hub.store.askFirst = it; change++ }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(end = 16.dp)) {
                    Text("Ask me before flashing or erasing", style = MaterialTheme.typography.titleMedium, color = c.onSurface)
                    Text("Taar shows a question before Claude replaces system software or erases a phone.", color = c.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                }
                Switch(ask, null)
            }
            HorizontalDivider(Modifier.padding(vertical = 12.dp), color = c.outlineVariant)
            Text("Link for Claude", style = MaterialTheme.typography.titleMedium, color = c.onSurface)
            Text("Anyone who has the link can control the phone on the cable while Taar is on. Keep it private.", Modifier.padding(top = 2.dp, bottom = 10.dp), c.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Plain("Add to Claude", Modifier.fillMaxWidth(), actions::addToClaude)
                Plain("Copy the link", Modifier.fillMaxWidth(), actions::copyLink)
                Plain("Make a new link", Modifier.fillMaxWidth()) { renew = true }
            }
            HorizontalDivider(Modifier.padding(vertical = 16.dp), color = c.outlineVariant)
            Text("Files in Taar", style = MaterialTheme.typography.titleMedium, color = c.onSurface)
            val files = remember(tick, change) { hub.store.files.listFiles().orEmpty().filter { it.isFile }.sortedBy { it.name } }
            if (files.isEmpty()) Text("Downloads and backups appear here. You can also add a file for Claude.", Modifier.padding(top = 2.dp), c.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            for (f in files) Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(f.name, style = MaterialTheme.typography.bodyLarge, color = c.onSurface)
                    Text(Job.size(f.length()), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
                }
                TextButton({ f.delete(); change++ }) { Text("Delete", style = MaterialTheme.typography.labelLarge) }
            }
            Plain("Add a file", Modifier.fillMaxWidth().padding(top = 10.dp), actions::pickFile)
            HorizontalDivider(Modifier.padding(vertical = 16.dp), color = c.outlineVariant)
            Plain("Switch Taar off", Modifier.fillMaxWidth()) { onClose(); actions.switchOff() }
        }
    }
    if (renew) AlertDialog(
        onDismissRequest = { renew = false },
        title = { Text("Make a new link?", style = MaterialTheme.typography.titleLarge) },
        text = { Text("The old link stops working at once. Then remove Taar in Claude and add it again.", style = MaterialTheme.typography.bodyLarge) },
        confirmButton = { TextButton({ renew = false; hub.newLink() }) { Text("Make new link", style = MaterialTheme.typography.labelLarge) } },
        dismissButton = { TextButton({ renew = false }) { Text("Cancel", style = MaterialTheme.typography.labelLarge) } },
    )
}
