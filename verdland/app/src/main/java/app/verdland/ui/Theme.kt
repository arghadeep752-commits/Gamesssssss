package app.verdland.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.verdland.R

val Night = Color(0xFF07130E)
val Mint = Color(0xFF8BF0B4)
val Leaf = Color(0xFF1FB873)
val Lime = Color(0xFFD5F59A)
val Amber = Color(0xFFFFC66B)

private val Dark = darkColorScheme(
    primary = Mint, onPrimary = Color(0xFF05291A),
    primaryContainer = Color(0xFF134A32), onPrimaryContainer = Color(0xFFC9FADB),
    secondary = Lime, onSecondary = Color(0xFF1C2A05),
    secondaryContainer = Color(0xFF1C3328), onSecondaryContainer = Color(0xFFDDF3E6),
    background = Night, onBackground = Color(0xFFEAF6EE),
    surface = Night, onSurface = Color(0xFFEAF6EE),
    surfaceVariant = Color(0xFF12261D), onSurfaceVariant = Color(0xFF9FB8AA),
    surfaceContainerLowest = Color(0xFF050E0A), surfaceContainerLow = Color(0xFF0B1B14),
    surfaceContainer = Color(0xFF0E2119), surfaceContainerHigh = Color(0xFF142B21), surfaceContainerHighest = Color(0xFF1A362A),
    outline = Color(0xFF3B5749), outlineVariant = Color(0xFF1D3529),
    error = Color(0xFFFF9C8F), onError = Color(0xFF4A0E07),
    errorContainer = Color(0xFF4B1B15), onErrorContainer = Color(0xFFFFDAD4),
)

private val Light = lightColorScheme(
    primary = Color(0xFF0B7A4A), onPrimary = Color.White,
    primaryContainer = Color(0xFFBFF2D3), onPrimaryContainer = Color(0xFF00321C),
    secondary = Color(0xFF4F6B12), onSecondary = Color.White,
    secondaryContainer = Color(0xFFDFEDE4), onSecondaryContainer = Color(0xFF10281C),
    background = Color(0xFFF3F8F3), onBackground = Color(0xFF0D1D15),
    surface = Color(0xFFF3F8F3), onSurface = Color(0xFF0D1D15),
    surfaceVariant = Color(0xFFE1EBE4), onSurfaceVariant = Color(0xFF50655A),
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color(0xFFFBFDFA),
    surfaceContainer = Color.White, surfaceContainerHigh = Color(0xFFEAF2EC), surfaceContainerHighest = Color(0xFFDFEAE2),
    outline = Color(0xFF8BA396), outlineVariant = Color(0xFFD3E0D7),
    error = Color(0xFFB3261E), onError = Color.White,
    errorContainer = Color(0xFFFFDAD5), onErrorContainer = Color(0xFF410E0B),
)

@OptIn(ExperimentalTextApi::class)
private val Manrope = FontFamily(
    listOf(400, 500, 600, 700, 800).map {
        Font(R.font.manrope, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it)))
    },
)

private fun style(size: Int, line: Int, weight: Int, tracking: Double = 0.0) =
    TextStyle(fontFamily = Manrope, fontSize = size.sp, lineHeight = line.sp, fontWeight = FontWeight(weight), letterSpacing = tracking.sp)

private val Type = Typography(
    displaySmall = style(34, 40, 800, -0.8), headlineMedium = style(27, 33, 800, -0.5), headlineSmall = style(22, 28, 800, -0.3),
    titleLarge = style(19, 25, 700, -0.2), titleMedium = style(16, 22, 700), titleSmall = style(14, 20, 700),
    bodyLarge = style(16, 24, 500), bodyMedium = style(14, 21, 500), bodySmall = style(13, 18, 500),
    labelLarge = style(16, 20, 700), labelMedium = style(13, 16, 700), labelSmall = style(12, 15, 700),
)

@Composable
fun VerdlandTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = if (dark) Dark else Light,
    typography = Type,
    shapes = Shapes(
        extraSmall = RoundedCornerShape(8.dp), small = RoundedCornerShape(12.dp), medium = RoundedCornerShape(16.dp),
        large = RoundedCornerShape(22.dp), extraLarge = RoundedCornerShape(28.dp),
    ),
    content = content,
)
