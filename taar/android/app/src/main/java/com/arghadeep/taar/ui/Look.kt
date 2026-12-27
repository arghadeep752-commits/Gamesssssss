package com.arghadeep.taar.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

private val Light = lightColorScheme(
    primary = Color(0xFFA4481F), onPrimary = Color.White,
    background = Color(0xFFF7F2EC), onBackground = Color(0xFF231C18),
    surface = Color(0xFFFFFFFF), onSurface = Color(0xFF231C18),
    surfaceVariant = Color(0xFFEFE6DC), onSurfaceVariant = Color(0xFF6B5D53),
    surfaceContainerHigh = Color(0xFFFFFFFF), surfaceContainerLow = Color(0xFFF7F2EC),
    outline = Color(0xFFD9CCBF), outlineVariant = Color(0xFFE8DED3),
    tertiary = Color(0xFF2C7252), error = Color(0xFFB3261E),
)
private val Dark = darkColorScheme(
    primary = Color(0xFFF0A37A), onPrimary = Color(0xFF3A1503),
    background = Color(0xFF161210), onBackground = Color(0xFFF2EAE3),
    surface = Color(0xFF221C19), onSurface = Color(0xFFF2EAE3),
    surfaceVariant = Color(0xFF332A25), onSurfaceVariant = Color(0xFFB9A99D),
    surfaceContainerHigh = Color(0xFF2A2320), surfaceContainerLow = Color(0xFF1C1715),
    outline = Color(0xFF4B3F38), outlineVariant = Color(0xFF372E29),
    tertiary = Color(0xFF7CCBA5), error = Color(0xFFF2B8B5),
)

private val Type = Typography(
    headlineMedium = TextStyle(fontSize = 27.sp, lineHeight = 33.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.4).sp),
    titleLarge = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 17.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun Look(content: @Composable () -> Unit) = MaterialTheme(if (isSystemInDarkTheme()) Dark else Light, typography = Type, content = content)
