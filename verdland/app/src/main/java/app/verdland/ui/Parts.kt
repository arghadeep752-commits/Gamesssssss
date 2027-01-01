package app.verdland.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.util.Locale

fun gigabytes(bytes: Long): String {
    val gb = bytes / 1e9
    return if (gb >= 10) "%.0f GB".format(Locale.US, gb) else "%.1f GB".format(Locale.US, gb)
}

/** A scrolling page with a title bar, kept to a readable width on tablets. */
@Composable
fun Page(title: String, onBack: (() -> Unit)?, footer: (@Composable ColumnScope.() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 620.dp).fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 20.dp).height(60.dp), verticalAlignment = Alignment.CenterVertically) {
                if (onBack != null) IconButton(onBack) { Icon(Icons.Back, "Back") } else Spacer(Modifier.size(12.dp))
                Text(title, Modifier.padding(start = 4.dp).semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            }
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp), content = content,
            )
            if (footer != null) Column(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp), content = footer,
            )
        }
    }
}

@Composable
fun SectionTitle(text: String) = Text(
    text, Modifier.padding(start = 2.dp, top = 12.dp).semantics { heading() }, style = MaterialTheme.typography.titleMedium,
)

@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Surface(
    modifier.fillMaxWidth(), shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
) { Column(content = content) }

@Composable
fun Line() = HorizontalDivider(Modifier.padding(start = 62.dp), color = MaterialTheme.colorScheme.outlineVariant)

@Composable
private fun RowFrame(icon: ImageVector, title: String, text: String?, modifier: Modifier, tint: Color, end: @Composable RowScope.() -> Unit) = Row(
    modifier.fillMaxWidth().heightIn(min = 68.dp).padding(horizontal = 18.dp, vertical = 13.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
) {
    Icon(icon, null, Modifier.size(24.dp), tint = tint)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        if (text != null) Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    end()
}

@Composable
fun InfoRow(icon: ImageVector, title: String, text: String?, tint: Color = MaterialTheme.colorScheme.primary) = RowFrame(icon, title, text, Modifier, tint) {}

@Composable
fun LinkRow(icon: ImageVector, title: String, text: String? = null, enabled: Boolean = true, onClick: () -> Unit) =
    RowFrame(icon, title, text, Modifier.clickable(enabled, role = Role.Button, onClick = onClick), MaterialTheme.colorScheme.primary) {
        if (enabled) Icon(Icons.Next, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }

@Composable
fun SwitchRow(icon: ImageVector, title: String, text: String?, checked: Boolean, onChange: (Boolean) -> Unit) =
    RowFrame(icon, title, text, Modifier.toggleable(checked, role = Role.Switch, onValueChange = onChange), MaterialTheme.colorScheme.primary) {
        Switch(checked, null)
    }

/** One choice out of several, as a large card. */
@Composable
fun ChoiceCard(icon: ImageVector, title: String, text: String, selected: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Surface(
        Modifier.fillMaxWidth().selectable(selected, role = Role.RadioButton, onClick = onClick), shape = MaterialTheme.shapes.large,
        color = if (selected) c.primaryContainer.copy(alpha = 0.55f) else c.surfaceContainer,
        border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) c.primary else c.outlineVariant),
    ) {
        RowFrame(icon, title, text, Modifier, if (selected) c.primary else c.onSurfaceVariant) {
            Box(
                Modifier.size(22.dp).clip(CircleShape).background(if (selected) c.primary else Color.Transparent)
                    .border(2.dp, if (selected) c.primary else c.outline, CircleShape), Alignment.Center,
            ) { if (selected) Icon(Icons.Check, null, Modifier.size(14.dp), tint = c.onPrimary) }
        }
    }
}

/** A short list of values next to each other. */
@Composable
fun <T> Segments(options: List<T>, selected: T, label: (T) -> String, enabled: Boolean = true, onSelect: (T) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(c.surfaceContainerHigh).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        options.forEach { o ->
            val on = o == selected
            Box(
                Modifier.weight(1f).heightIn(min = 44.dp).clip(MaterialTheme.shapes.small).background(if (on) c.primary else Color.Transparent)
                    .selectable(on, enabled, Role.RadioButton) { onSelect(o) }.padding(horizontal = 6.dp, vertical = 8.dp),
                Alignment.Center,
            ) {
                Text(
                    label(o), style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    color = if (on) c.onPrimary else c.onSurface.copy(alpha = if (enabled) 1f else 0.5f),
                )
            }
        }
    }
}

@Composable
fun MainButton(text: String, icon: ImageVector? = null, enabled: Boolean = true, onClick: () -> Unit) = Button(
    onClick, Modifier.fillMaxWidth().heightIn(min = 58.dp), enabled, shape = RoundedCornerShape(18.dp),
) {
    if (icon != null) { Icon(icon, null, Modifier.size(20.dp)); Spacer(Modifier.size(10.dp)) }
    Text(text, style = MaterialTheme.typography.labelLarge)
}

@Composable
fun SoftButton(text: String, icon: ImageVector? = null, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) = FilledTonalButton(
    onClick, modifier.heightIn(min = 52.dp), enabled, shape = RoundedCornerShape(16.dp), contentPadding = ButtonDefaults.ButtonWithIconContentPadding,
) {
    if (icon != null) { Icon(icon, null, Modifier.size(18.dp)); Spacer(Modifier.size(8.dp)) }
    Text(text, style = MaterialTheme.typography.labelMedium)
}

@Composable
fun Note(text: String, warning: Boolean = false, icon: ImageVector = if (warning) Icons.Warning else Icons.Info) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (warning) c.errorContainer else c.secondaryContainer).padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val ink = if (warning) c.onErrorContainer else c.onSecondaryContainer
        Icon(icon, null, Modifier.size(20.dp), tint = ink)
        Text(text, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = ink)
    }
}

/** @param fraction null while there is nothing to measure */
@Composable
fun ProgressLine(fraction: Float?, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    if (fraction == null) {
        androidx.compose.material3.LinearProgressIndicator(modifier.fillMaxWidth().height(8.dp).clip(CircleShape), color = c.primary, trackColor = c.surfaceContainerHighest)
        return
    }
    val shown by animateFloatAsState(fraction.coerceIn(0f, 1f), label = "progress")
    Box(modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(c.surfaceContainerHighest)) {
        Box(Modifier.fillMaxWidth(shown).fillMaxHeight().clip(CircleShape).background(c.primary))
    }
}

@Composable
fun Ask(title: String, text: String, yes: String, danger: Boolean = false, onNo: () -> Unit, onYes: () -> Unit) = AlertDialog(
    onDismissRequest = onNo,
    title = { Text(title, style = MaterialTheme.typography.headlineSmall) },
    text = { Text(text, style = MaterialTheme.typography.bodyMedium) },
    confirmButton = {
        TextButton(onYes, colors = ButtonDefaults.textButtonColors(contentColor = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)) {
            Text(yes, style = MaterialTheme.typography.labelLarge)
        }
    },
    dismissButton = { TextButton(onNo) { Text("Cancel", style = MaterialTheme.typography.labelLarge) } },
    containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
)
