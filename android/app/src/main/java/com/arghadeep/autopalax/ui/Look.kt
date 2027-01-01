package com.arghadeep.autopalax.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.arghadeep.autopalax.R

internal object Look {
    val Ink = Color(0xFF14110F)
    val Panel = Color(0xFF1F1A17)
    val Raised = Color(0xFF2B2521)
    val Line = Color(0xFF3A322C)
    val Bone = Color(0xFFF6EFE6)
    val Soft = Color(0xFFBDB0A2)
    val Fire = Color(0xFFFF6B3D)
    val Gold = Color(0xFFF2B53A)
    val Leaf = Color(0xFF7FC796)

    @OptIn(ExperimentalTextApi::class)
    private fun cut(weight: Int) = Font(R.font.dmsans, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
    private val Sans = FontFamily(cut(400), cut(500), cut(700))

    val Head = TextStyle(fontFamily = Sans, fontWeight = FontWeight.Bold, fontSize = 23.sp, lineHeight = 28.sp, letterSpacing = (-0.4).sp, color = Bone)
    val Title = TextStyle(fontFamily = Sans, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 21.sp, letterSpacing = (-0.1).sp, color = Bone)
    val Body = TextStyle(fontFamily = Sans, fontWeight = FontWeight.Normal, fontSize = 14.5.sp, lineHeight = 20.sp, color = Soft)
    val Small = TextStyle(fontFamily = Sans, fontWeight = FontWeight.Medium, fontSize = 12.5.sp, lineHeight = 16.sp, color = Soft)
    val Button = TextStyle(fontFamily = Sans, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, color = Bone)
}

@Composable
internal fun PalaxTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = darkColorScheme(
        primary = Look.Fire, onPrimary = Look.Ink, background = Look.Ink, onBackground = Look.Bone, surface = Look.Panel, onSurface = Look.Bone,
        surfaceVariant = Look.Raised, onSurfaceVariant = Look.Soft, outline = Look.Line, secondary = Look.Gold, onSecondary = Look.Ink,
    ),
    content = content,
)

@Composable
internal fun Words(text: String, style: TextStyle, modifier: Modifier = Modifier, color: Color = style.color, lines: Int = Int.MAX_VALUE) =
    Text(text, modifier, color = color, style = style, maxLines = lines, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)

internal enum class Weight { MAIN, PLAIN, QUIET }

@Composable
internal fun Knob(text: String, modifier: Modifier = Modifier, weight: Weight = Weight.PLAIN, icon: Int? = null, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    val back = when (weight) { Weight.MAIN -> Look.Fire; Weight.PLAIN -> Look.Raised; Weight.QUIET -> Color.Transparent }
    val ink = (if (weight == Weight.MAIN) Look.Ink else Look.Bone).copy(alpha = if (enabled) 1f else 0.45f)
    Row(
        modifier.clip(shape).background(back).then(if (weight == Weight.PLAIN) Modifier.border(BorderStroke(1.dp, Look.Line), shape) else Modifier)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).defaultMinSize(minHeight = 46.dp).padding(PaddingValues(horizontal = 16.dp, vertical = 10.dp)),
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Glyph(icon, ink, 18.dp, Modifier.padding(end = 8.dp))
        Words(text, Look.Button, color = ink)
    }
}

@Composable
internal fun Glyph(icon: Int, color: Color = Look.Bone, size: Dp = 20.dp, modifier: Modifier = Modifier) =
    Icon(painterResource(icon), null, modifier.size(size), tint = color)

/** A round button with only a picture. [name] is what a screen reader says. */
@Composable
internal fun IconKnob(icon: Int, name: String, modifier: Modifier = Modifier, color: Color = Look.Bone, onClick: () -> Unit) = Box(
    modifier.size(46.dp).clip(CircleShape).clickable(role = Role.Button, onClickLabel = name, onClick = onClick), contentAlignment = Alignment.Center
) { Icon(painterResource(icon), name, Modifier.size(21.dp), tint = color) }
