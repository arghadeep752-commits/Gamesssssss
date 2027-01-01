package com.arghadeep.autopalax.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.arghadeep.autopalax.Helper
import com.arghadeep.autopalax.Hub
import com.arghadeep.autopalax.MainActivity
import com.arghadeep.autopalax.Store
import com.arghadeep.autopalax.link.Starter

internal enum class What { MOTION, SCREEN, CLAUDE, MEDIA, BATTERY }
internal class Step(val what: What, val title: String, val why: String, val button: String, val done: Boolean)

/** What has to be there before Claude can edit. */
internal object Steps {
    fun of(context: Context, hub: Hub): List<Step> = listOf(
        Step(What.MOTION, "Alight Motion", "The app in which Claude edits.", "Install", hub.stage.installed()),
        Step(What.SCREEN, "Hidden screen", if (hub.store.paired) "Needed again after each restart of the phone." else "Here Claude works while you do something else.", if (hub.store.paired) "Turn on" else "Set up", Helper.live.value != null),
        Step(What.CLAUDE, "Claude", "Add the Auto Palax connector once.", "Connect", hub.store.claudeSeen),
        Step(What.MEDIA, "Photos, videos and music", "So that Claude finds your clips.", "Allow", hub.mayReadMedia),
        Step(What.BATTERY, "Work without limits", "Or Android may stop Claude to save battery.", "Allow", context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)),
    )

    fun askMedia(activity: MainActivity) {
        if (Build.VERSION.SDK_INT >= 33) activity.ask(Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_AUDIO)
        else activity.ask(Manifest.permission.READ_EXTERNAL_STORAGE)
    }

    @SuppressLint("BatteryLife")
    fun askBattery(activity: MainActivity) = activity.open(
        Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${activity.packageName}")),
        Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
    )

    fun hasDeveloperOptions(context: Context) = Settings.Global.getInt(context.contentResolver, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1

    fun hasWifi(context: Context): Boolean {
        val net = context.getSystemService(ConnectivityManager::class.java)
        @Suppress("DEPRECATION")
        return net.allNetworks.any { net.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true }
    }
}

/** Leads through Android's own settings to the first start of the hidden screen. */
@Composable
internal fun ScreenGuide(activity: MainActivity, hub: Hub, store: Store, close: () -> Unit) {
    val state by hub.starter.state.collectAsState()
    val helper by Helper.live.collectAsState()
    val visits by activity.visits.collectAsState()
    val developer = remember(visits) { Steps.hasDeveloperOptions(activity) }
    val wifi = remember(visits) { Steps.hasWifi(activity) }
    var pairAgain by remember { mutableStateOf(false) }
    val quick = store.paired && !pairAgain
    LaunchedEffect(helper) { if (helper != null) close() }
    DisposableEffect(quick) {
        if (!quick && state !is Starter.State.Busy) hub.starter.lookForPairing()
        onDispose { }
    }

    Column(Modifier.verticalScroll(rememberScrollState())) {
        if (quick) {
            Words("After a restart of the phone Android asks for this one tap. The phone has to be in a Wi-Fi. The hotspot of another phone works too, even without internet.", Look.Body)
            Progress(state)
            Knob(if (state is Starter.State.Busy) "Starting" else "Turn on", Modifier.padding(top = 16.dp).fillMaxWidth(), Weight.MAIN, enabled = state !is Starter.State.Busy) { hub.starter.start() }
            Knob("Pair again", Modifier.padding(top = 4.dp).fillMaxWidth(), Weight.QUIET) { pairAgain = true }
            return@Column
        }
        Words("Android lets an app open a second screen only if you allow it in the developer options. That takes about two minutes, once.", Look.Body, Modifier.padding(bottom = 6.dp))
        Point(1, wifi, "Connect to a Wi-Fi", "Any Wi-Fi works, also the hotspot of another phone without internet.") {
            if (!wifi) Knob("Wi-Fi settings") { activity.open(Intent(Settings.ACTION_WIFI_SETTINGS)) }
        }
        Point(2, developer, "Switch on the developer options", "In \"About phone\" tap \"Build number\" seven times.") {
            if (!developer) Knob("About phone") { activity.open(Intent(Settings.ACTION_DEVICE_INFO_SETTINGS), Intent(Settings.ACTION_SETTINGS)) }
        }
        Point(3, false, "Switch on two things", "In the developer options switch on \"USB debugging\" and \"Wireless debugging\". Then tap the words \"Wireless debugging\" to open its page.") {
            Knob("Developer options", weight = if (wifi && developer) Weight.MAIN else Weight.PLAIN) { openDeveloper(activity) }
        }
        Point(4, false, "Tap \"Pair device with pairing code\"", "A notification of Auto Palax appears. Pull it down and type the 6 digits into it, while the window with the code stays open.") {
            if (Build.VERSION.SDK_INT >= 33 && !activity.getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled()) {
                Knob("Allow notifications") { activity.ask(Manifest.permission.POST_NOTIFICATIONS) }
            }
        }
        Progress(state)
        (state as? Starter.State.NeedsCode)?.let { CodeField { hub.starter.enter(it) } }
        if (state is Starter.State.Failed) Knob("Try again", Modifier.padding(top = 12.dp).fillMaxWidth(), Weight.MAIN) { hub.starter.lookForPairing() }
    }
}

@Composable
private fun Point(number: Int, done: Boolean, title: String, text: String, action: @Composable () -> Unit) = Row(Modifier.fillMaxWidth().padding(top = 14.dp)) {
    Box(Modifier.size(26.dp).clip(CircleShape).background(if (done) Look.Leaf.copy(alpha = 0.18f) else Look.Raised), contentAlignment = Alignment.Center) {
        if (done) Glyph(com.arghadeep.autopalax.R.drawable.ic_check, Look.Leaf, 15.dp) else Words("$number", Look.Small, color = Look.Gold)
    }
    Column(Modifier.padding(start = 12.dp)) {
        Words(title, Look.Title, color = if (done) Look.Soft else Look.Bone)
        if (!done) {
            Words(text, Look.Body, Modifier.padding(top = 2.dp, bottom = 8.dp))
            action()
        }
    }
}

@Composable
private fun Progress(state: Starter.State) {
    val (text, color) = when (state) {
        is Starter.State.Idle -> return
        is Starter.State.Looking -> "Waiting for the window with the pairing code" to Look.Gold
        is Starter.State.NeedsCode -> (state.problem ?: "The window is open. Type the code.") to (if (state.problem != null) Look.Fire else Look.Leaf)
        is Starter.State.Busy -> state.text to Look.Gold
        is Starter.State.Failed -> state.text to Look.Fire
    }
    Row(Modifier.padding(top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Look.Raised).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(color))
        Words(text, Look.Body, Modifier.padding(start = 10.dp), Look.Bone)
    }
}

/** For phones that show Auto Palax and the settings next to each other. */
@Composable
private fun CodeField(send: (String) -> Unit) {
    var code by remember { mutableStateOf("") }
    Row(Modifier.padding(top = 12.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        BasicTextField(
            code, { code = it.filter(Char::isDigit).take(6) }, Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(Look.Ink).border(1.dp, Look.Line, RoundedCornerShape(12.dp)).padding(14.dp),
            textStyle = Look.Title.copy(fontSize = 18.sp, letterSpacing = 4.sp), singleLine = true, cursorBrush = SolidColor(Look.Fire),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { send(code) }),
            decorationBox = { inner -> Box { if (code.isEmpty()) Words("6 digits", Look.Body); inner() } },
        )
        Knob("Pair", Modifier.padding(start = 8.dp), Weight.MAIN, enabled = code.length == 6) { send(code) }
    }
}

/** Android scrolls to the switch and lets it blink. */
private fun openDeveloper(activity: MainActivity) {
    val key = "toggle_adb_wireless"
    activity.open(
        Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).putExtra(":settings:fragment_args_key", key)
            .putExtra(":settings:show_fragment_args", Bundle().apply { putString(":settings:fragment_args_key", key) }).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK),
        Intent(Settings.ACTION_SETTINGS),
    )
}
