package com.arghadeep.autopalax.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.arghadeep.autopalax.BuildConfig
import com.arghadeep.autopalax.Helper
import com.arghadeep.autopalax.Hub
import com.arghadeep.autopalax.MainActivity
import com.arghadeep.autopalax.PalaxService
import com.arghadeep.autopalax.R
import com.arghadeep.autopalax.Stage
import com.arghadeep.autopalax.Store

/** A short message, with a question when [yes] is there. */
class Note(val title: String, val text: String, val yes: String? = null, val act: () -> Unit = {})

internal enum class Show(val label: String, val icon: Int) { CLAUDE("Claude", R.drawable.ic_chat), BOTH("Both", R.drawable.ic_both), MOTION("Alight Motion", R.drawable.ic_film) }
private enum class Sheet { NONE, MENU, LOG, CONNECTION, ABOUT, SCREEN }

@Composable
internal fun MainScreen(activity: MainActivity, page: ClaudePage, store: Store) {
    val hub by Hub.live.collectAsState()
    Box(Modifier.fillMaxSize().background(Look.Ink).systemBarsPadding().imePadding()) {
        val h = hub
        if (h == null) SwitchedOff(activity) else Working(activity, page, store, h)
        val note by activity.note.collectAsState()
        note?.let { n -> Message(n) { activity.note.value = null } }
    }
}

@Composable
private fun SwitchedOff(activity: MainActivity) = Column(
    Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally
) {
    Logo(96)
    Spacer(Modifier.height(22.dp))
    Words("Auto Palax is off", Look.Head)
    Spacer(Modifier.height(8.dp))
    Words("Claude cannot reach Alight Motion now.", Look.Body.copy(textAlign = TextAlign.Center))
    Spacer(Modifier.height(26.dp))
    Knob("Turn on", Modifier.fillMaxWidth(), Weight.MAIN) { PalaxService.start(activity) }
}

@Composable
internal fun Logo(size: Int) = Box(Modifier.size(size.dp).clip(RoundedCornerShape((size * 0.24f).dp)).background(Color(0xFF241C18)), contentAlignment = Alignment.Center) {
    Image(painterResource(R.drawable.ic_front), null, Modifier.size((size * 1.35f).dp))
}

@Composable
private fun Working(activity: MainActivity, page: ClaudePage, store: Store, hub: Hub) {
    // Both change something that is read below.
    val tick by hub.tick.collectAsState()
    val visits by activity.visits.collectAsState()
    val helper by Helper.live.collectAsState()
    var show by rememberSaveable { mutableStateOf(Show.BOTH) }
    var sheet by rememberSaveable { mutableStateOf(Sheet.NONE) }
    val ready = remember(tick, visits, helper) { Steps.of(activity, hub) }
    val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0

    BackHandler(sheet != Sheet.NONE) { sheet = Sheet.NONE }
    BackHandler(sheet == Sheet.NONE && show == Show.CLAUDE) { if (!page.back()) show = Show.BOTH }

    Column(Modifier.fillMaxSize()) {
        Bar(hub, tick, helper != null) { sheet = Sheet.MENU }
        Split(
            show, Modifier.weight(1f),
            claude = { ClaudePane(activity, page, store) { show = Show.CLAUDE } },
            stage = { StagePane(activity, hub, tick, ready, show, { sheet = Sheet.SCREEN }) { show = Show.CLAUDE; page.open(store.connectPage) } },
        )
        if (!typing) Tabs(show) { show = it }
    }

    when (sheet) {
        Sheet.NONE -> Unit
        Sheet.MENU -> Menu(activity, hub, page, store, { show = it }, { sheet = it }) { sheet = Sheet.NONE }
        Sheet.LOG -> Panel("What Claude did", { sheet = Sheet.NONE }) { Log(hub, tick) }
        Sheet.CONNECTION -> Panel("Connection to Claude", { sheet = Sheet.NONE }) { Connection(activity, hub, store) { sheet = Sheet.NONE; show = Show.CLAUDE; page.open(store.connectPage) } }
        Sheet.ABOUT -> Panel("About", { sheet = Sheet.NONE }) { About() }
        Sheet.SCREEN -> Panel("The hidden screen", { sheet = Sheet.NONE; hub.starter.stopLooking() }) { ScreenGuide(activity, hub, store) { sheet = Sheet.NONE } }
    }
}

// ------------------------------------------------------------ frame

@Composable
private fun Bar(hub: Hub, tick: Long, screen: Boolean, menu: () -> Unit) {
    val work = remember(tick) { hub.working }
    Column {
        Row(Modifier.fillMaxWidth().height(52.dp).padding(start = 14.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Logo(32)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                val (title, color) = when {
                    work != null -> work.text to Look.Gold
                    !hub.online -> "No internet" to Look.Fire
                    !screen -> "Hidden screen is off" to Look.Fire
                    !hub.store.claudeSeen -> "Not connected to Claude yet" to Look.Gold
                    else -> "Ready for Claude" to Look.Leaf
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(color))
                    Words(title, Look.Title.copy(fontSize = 15.sp), Modifier.padding(start = 8.dp), lines = 1)
                }
            }
            IconKnob(R.drawable.ic_more, "Menu", onClick = menu)
        }
        Rail(work != null)
    }
}

/** A playhead that runs while Claude works. */
@Composable
private fun Rail(running: Boolean) {
    if (!running) {
        Box(Modifier.fillMaxWidth().height(2.dp).background(Look.Panel))
        return
    }
    val run by rememberInfiniteTransition(label = "rail").animateFloat(0f, 1f, infiniteRepeatable(tween(1300), RepeatMode.Restart), label = "rail")
    Canvas(Modifier.fillMaxWidth().height(2.dp)) {
        drawRect(Look.Panel)
        val long = size.width * 0.35f
        val x = run * (size.width + long) - long
        drawRect(Brush.horizontalGradient(listOf(Color.Transparent, Look.Fire, Look.Gold), x, x + long), Offset(x, 0f), Size(long, size.height))
    }
}

@Composable
private fun Split(show: Show, modifier: Modifier, claude: @Composable () -> Unit, stage: @Composable () -> Unit) = BoxWithConstraints(modifier.fillMaxWidth()) {
    var share by rememberSaveable { mutableFloatStateOf(0.5f) }
    val across = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val room = with(LocalDensity.current) { (if (across) maxWidth else maxHeight).toPx() }
    val grip = Modifier.pointerInput(across, room) {
        detectDragGestures { change, by ->
            change.consume()
            share = (share + (if (across) by.x else by.y) / room).coerceIn(0.25f, 0.75f)
        }
    }
    when (show) {
        Show.CLAUDE -> Box(Modifier.fillMaxSize()) { claude() }
        Show.MOTION -> Box(Modifier.fillMaxSize()) { stage() }
        Show.BOTH -> if (across) Row(Modifier.fillMaxSize()) {
            Box(Modifier.weight(share).fillMaxHeight()) { claude() }
            Box(grip.width(16.dp).fillMaxHeight(), contentAlignment = Alignment.Center) { Box(Modifier.width(4.dp).height(44.dp).clip(CircleShape).background(Look.Line)) }
            Box(Modifier.weight(1 - share).fillMaxHeight()) { stage() }
        } else Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(share).fillMaxWidth()) { claude() }
            Box(grip.height(16.dp).fillMaxWidth(), contentAlignment = Alignment.Center) { Box(Modifier.height(4.dp).width(44.dp).clip(CircleShape).background(Look.Line)) }
            Box(Modifier.weight(1 - share).fillMaxWidth()) { stage() }
        }
    }
}

@Composable
private fun Tabs(show: Show, choose: (Show) -> Unit) = Row(
    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp).clip(RoundedCornerShape(14.dp)).background(Look.Panel).padding(4.dp),
    horizontalArrangement = Arrangement.spacedBy(4.dp),
) {
    for (one in Show.entries) {
        val on = one == show
        Row(
            Modifier.weight(if (one == Show.MOTION) 1.45f else 1f).height(44.dp).clip(RoundedCornerShape(11.dp)).background(if (on) Look.Raised else Color.Transparent)
                .selectable(on, role = Role.Tab) { choose(one) }.padding(horizontal = 6.dp),
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
        ) {
            Glyph(one.icon, if (on) Look.Fire else Look.Soft, 17.dp)
            Words(one.label, Look.Button.copy(fontSize = 13.5.sp), Modifier.padding(start = 7.dp), if (on) Look.Bone else Look.Soft, 1)
        }
    }
}

// ------------------------------------------------------------ the two sides

@Composable
private fun ClaudePane(activity: MainActivity, page: ClaudePage, store: Store, grow: () -> Unit) = Box(Modifier.fillMaxSize().background(Look.Panel)) {
    val started = rememberSaveable { mutableStateOf(store.claudeSeen) }
    if (!started.value) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(22.dp), verticalArrangement = Arrangement.Center) {
            Words("Edit videos by talking to Claude", Look.Head)
            Words("Claude works in the real Alight Motion on this phone: clips, text, keyframes, effects and export.", Look.Body, Modifier.padding(top = 8.dp))
            Knob("Sign in to Claude", Modifier.padding(top = 18.dp).fillMaxWidth(), Weight.MAIN) { started.value = true; grow() }
            Words("You can also use the Claude app. Connect it under \"Connection to Claude\" in the menu.", Look.Small, Modifier.padding(top = 12.dp))
        }
        return@Box
    }
    LaunchedEffect(Unit) { page.openLast() }
    AndroidView({ (page.parent as? android.view.ViewGroup)?.removeView(page); page }, Modifier.fillMaxSize())
    val progress by page.progress.collectAsState()
    if (progress < 1f) Box(Modifier.fillMaxWidth(progress.coerceAtLeast(0.05f)).height(2.dp).background(Look.Fire))
    val mail by page.mail.collectAsState()
    mail?.let { m ->
        Column(Modifier.align(Alignment.BottomCenter).padding(10.dp).clip(RoundedCornerShape(16.dp)).background(Look.Panel).border(1.dp, Look.Line, RoundedCornerShape(16.dp)).padding(16.dp)) {
            Words(
                if (m.sent) "Claude sent a mail to ${m.address}. Press and hold the login button in it, choose Copy link and come back here."
                else "Type ${m.address} under \"Continue with email\". Then press and hold the login button in the mail, choose Copy link and come back here.",
                Look.Body, color = Look.Bone,
            )
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Knob("Open mail", Modifier.weight(1f), Weight.MAIN) { page.openMail() }
                Knob("Paste link", Modifier.weight(1f)) { page.useCopiedLink() }
            }
            Knob("Close", Modifier.fillMaxWidth(), Weight.QUIET) { page.mail.value = null }
        }
    }
}

@Composable
private fun StagePane(activity: MainActivity, hub: Hub, tick: Long, steps: List<Step>, show: Show, guide: () -> Unit, connect: () -> Unit) {
    val stage = hub.stage
    val open = remember(tick) { stage.display }
    if (open > 0) {
        Column(Modifier.fillMaxSize()) {
            LiveStage(stage, Modifier.weight(1f).fillMaxWidth().padding(horizontal = 8.dp))
            if (show == Show.MOTION) Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Knob("Back", Modifier.weight(1f), icon = R.drawable.ic_back) { Thread { stage.back() }.start() }
                if (hub.needsDark) Knob("Dark screen", Modifier.weight(1.3f), icon = R.drawable.ic_moon) { dark(activity, hub) }
            }
        }
        return
    }
    val missing = steps.filter { !it.done }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp)) {
        if (missing.isEmpty()) {
            Words(if (open == 0) "Claude uses the phone's screen" else "Ready", Look.Head)
            Words(
                if (open == 0) "This phone cannot show apps on a hidden screen. Alight Motion comes to the front when Claude needs it. With \"Dark screen\" the phone can lie there while Claude works."
                else "Tell Claude what you want. Alight Motion appears here while it works.",
                Look.Body, Modifier.padding(top = 6.dp),
            )
            for (idea in IDEAS) Row(
                Modifier.padding(top = 10.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Look.Panel).clickable { copy(activity, idea); android.widget.Toast.makeText(activity, "Copied. Paste it into the chat.", android.widget.Toast.LENGTH_SHORT).show() }.padding(14.dp),
            ) { Words(idea, Look.Body, color = Look.Bone) }
            Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Knob("Open Alight Motion", Modifier.weight(1.5f), Weight.MAIN) { openMotion(activity, hub) }
                if (hub.needsDark && open == 0) Knob("Dark screen", Modifier.weight(1f)) { dark(activity, hub) }
            }
        } else {
            Words("Get ready", Look.Head)
            Words("${steps.size - missing.size} of ${steps.size} done. You do this only once.", Look.Body, Modifier.padding(top = 4.dp, bottom = 8.dp))
            for (step in steps) StepRow(step, step === missing.first()) {
                when (step.what) {
                    What.MOTION -> activity.open(
                        Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${Stage.MOTION}")),
                        Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=${Stage.MOTION}")),
                    )
                    What.SCREEN -> guide()
                    What.CLAUDE -> connect()
                    What.MEDIA -> Steps.askMedia(activity)
                    What.BATTERY -> Steps.askBattery(activity)
                }
            }
        }
    }
}

private val IDEAS = listOf(
    "Use Auto Palax to make a 20 second vertical video from my newest clips. Cut it on the beat and add a title.",
    "Look at my last Alight Motion project with Auto Palax and tell me how to make it look more professional.",
)

@Composable
private fun StepRow(step: Step, next: Boolean, act: () -> Unit) = Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
    Box(
        Modifier.size(28.dp).clip(CircleShape).background(if (step.done) Look.Leaf.copy(alpha = 0.18f) else if (next) Look.Fire.copy(alpha = 0.18f) else Look.Panel), contentAlignment = Alignment.Center
    ) {
        if (step.done) Glyph(R.drawable.ic_check, Look.Leaf, 16.dp) else Words("${step.what.ordinal + 1}", Look.Small, color = if (next) Look.Fire else Look.Soft)
    }
    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
        Words(step.title, Look.Title.copy(fontSize = 15.sp), color = if (step.done) Look.Soft else Look.Bone)
        if (!step.done) Words(step.why, Look.Small, Modifier.padding(top = 2.dp))
    }
    if (!step.done) Knob(step.button, weight = if (next) Weight.MAIN else Weight.PLAIN, onClick = act)
}

// ------------------------------------------------------------ sheets

@Composable
internal fun Panel(title: String, close: () -> Unit, content: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize()) {
    Box(Modifier.fillMaxSize().background(Color(0xB3000000)).clickable(remember { MutableInteractionSource() }, null, onClick = close))
    Column(
        Modifier.align(Alignment.BottomCenter).fillMaxWidth().heightIn(max = 640.dp).clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(Look.Panel)
            .clickable(remember { MutableInteractionSource() }, null) {}.padding(start = 20.dp, end = 12.dp, top = 12.dp, bottom = 18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Words(title, Look.Head.copy(fontSize = 20.sp), Modifier.weight(1f))
            IconKnob(R.drawable.ic_close, "Close", onClick = close)
        }
        Column(Modifier.padding(end = 8.dp)) { content() }
    }
}

@Composable
private fun Menu(activity: MainActivity, hub: Hub, page: ClaudePage, store: Store, show: (Show) -> Unit, go: (Sheet) -> Unit, close: () -> Unit) = Panel("Auto Palax", close) {
    Column(Modifier.verticalScroll(rememberScrollState())) {
        Item(R.drawable.ic_plus, "New chat") { close(); show(Show.CLAUDE); page.open("https://claude.ai/new") }
        Item(R.drawable.ic_reload, "Reload Claude") { close(); page.reload() }
        Item(R.drawable.ic_link, "Connection to Claude") { go(Sheet.CONNECTION) }
        Item(R.drawable.ic_list, "What Claude did") { go(Sheet.LOG) }
        if (Helper.live.value != null) Item(R.drawable.ic_film, "Open Alight Motion here") { close(); show(Show.MOTION); openMotion(activity, hub) }
        else Item(R.drawable.ic_film, "Turn on the hidden screen") { go(Sheet.SCREEN) }
        if (Helper.live.value != null && hub.needsDark) Item(R.drawable.ic_moon, "Dark screen") { close(); dark(activity, hub) }
        Item(R.drawable.ic_info, "About") { go(Sheet.ABOUT) }
        Item(R.drawable.ic_power, "Switch off") { close(); PalaxService.stop(activity) }
    }
}

@Composable
private fun Item(icon: Int, text: String, act: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = act).padding(vertical = 14.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically
) {
    Glyph(icon, Look.Soft)
    Words(text, Look.Title.copy(fontSize = 15.5.sp), Modifier.padding(start = 16.dp))
}

@Composable
private fun Log(hub: Hub, tick: Long) {
    val log = remember(tick) { hub.log }
    if (log.isEmpty()) Words("Nothing yet.", Look.Body, Modifier.padding(vertical = 12.dp))
    val clock = remember { java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT) }
    LazyColumn {
        items(log, key = { it.id }) { e ->
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Words(clock.format(e.at), Look.Small, Modifier.width(46.dp))
                Words(e.text, Look.Body, Modifier.weight(1f), Look.Bone, 2)
                if (!e.running && !e.ok) Words("did not work", Look.Small, Modifier.padding(start = 8.dp), Look.Fire)
                if (e.running) Words("now", Look.Small, Modifier.padding(start = 8.dp), Look.Gold)
            }
        }
    }
}

@Composable
private fun Connection(activity: MainActivity, hub: Hub, store: Store, connect: () -> Unit) = Column(Modifier.verticalScroll(rememberScrollState())) {
    Words(
        if (store.claudeSeen) "Claude knows this phone. The connector also works in the Claude app and on claude.ai, while Auto Palax runs in the background."
        else "Claude opens its page for a new connector with everything filled in. Check it and tap Add.",
        Look.Body, Modifier.padding(bottom = 16.dp),
    )
    Knob(if (store.claudeSeen) "Add the connector again" else "Add the connector", Modifier.fillMaxWidth(), if (store.claudeSeen) Weight.PLAIN else Weight.MAIN, onClick = connect)
    Knob("Copy the connector link", Modifier.padding(top = 10.dp).fillMaxWidth()) {
        copy(activity, store.link)
        activity.tell("Link copied", "In Claude, add a custom connector and paste the link. Choose \"No sign-in\".\n\nKeep the link private. Anyone who has it can use Alight Motion on this phone while Auto Palax is on.")
    }
    val app = remember { activity.packageManager.getLaunchIntentForPackage("com.anthropic.claude") }
    if (app != null) Knob("Open the Claude app", Modifier.padding(top = 10.dp).fillMaxWidth()) { activity.open(app) }
    Knob("Make a new link", Modifier.padding(top = 6.dp).fillMaxWidth(), Weight.QUIET) {
        activity.note.value = Note("Make a new link?", "The old link stops working at once. Remove the old connector in Claude and connect again.", "Make new link") { hub.newLink() }
    }
}

@Composable
private fun About() = Column {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Logo(60)
        Column(Modifier.padding(start = 16.dp)) {
            Words("Auto Palax", Look.Head)
            Words("Version ${BuildConfig.VERSION_NAME}", Look.Body)
        }
    }
    Words("Works with the Alight Motion app that is installed on this phone. Its free version, watermark and paid features stay as they are.", Look.Body, Modifier.padding(top = 16.dp))
    Words("Not made by Alight Creative or Anthropic. Alight Motion and Claude belong to them, and you use them with your own accounts.", Look.Body, Modifier.padding(top = 10.dp))
}

@Composable
private fun Message(note: Note, close: () -> Unit) = Box(Modifier.fillMaxSize().background(Color(0xB3000000)).clickable(remember { MutableInteractionSource() }, null, onClick = close), contentAlignment = Alignment.Center) {
    BackHandler(onBack = close)
    AnimatedVisibility(true, enter = fadeIn(), exit = fadeOut()) {
        Column(Modifier.padding(24.dp).clip(RoundedCornerShape(22.dp)).background(Look.Panel).border(1.dp, Look.Line, RoundedCornerShape(22.dp)).clickable(remember { MutableInteractionSource() }, null) {}.padding(22.dp)) {
            Words(note.title, Look.Head.copy(fontSize = 19.sp))
            Words(note.text, Look.Body, Modifier.padding(top = 8.dp, bottom = 18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (note.yes != null) Knob("Cancel", Modifier.weight(1f), onClick = close)
                Knob(note.yes ?: "OK", Modifier.weight(1f), Weight.MAIN) { close(); if (note.yes != null) note.act() }
            }
        }
    }
}

// ------------------------------------------------------------ actions

internal fun copy(context: Context, text: String) =
    context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Auto Palax", text))

private fun openMotion(activity: MainActivity, hub: Hub) = Thread {
    try {
        hub.stage.launch(false)
    } catch (e: Exception) {
        activity.tell("Alight Motion did not open", e.message ?: "$e")
    }
}.start()

/** Says once what happens, because a dark phone that is not locked is a surprise. */
private fun dark(activity: MainActivity, hub: Hub) {
    activity.note.value = Note(
        "Dark screen",
        "The screen goes black and Claude goes on working. Press the power button to switch it on again." +
            (if (hub.hasLock) "\n\nThe phone is not locked while it is dark. If you lock it, Claude has to wait on this Android version." else ""),
        "Go dark",
    ) { Thread { if (!hub.goDark()) activity.tell("The screen stays on", "This phone does not let Auto Palax switch off only the panel.") }.start() }
}
