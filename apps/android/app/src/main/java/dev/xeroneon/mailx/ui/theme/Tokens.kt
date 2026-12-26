package dev.xeroneon.mailx.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

@Immutable
data class MxColors(
    val dark: Boolean,
    val bg: Color,
    val surface: Color,
    val surfaceRaised: Color,
    val surfaceHover: Color,
    val border: Color,
    val borderStrong: Color,
    val text: Color,
    val textMuted: Color,
    val textSubtle: Color,
    val accent: Color,
    val accentStrong: Color,
    val accentSoft: Color,
    val onAccent: Color,
    val danger: Color,
    val dangerSoft: Color,
    val success: Color,
    val inputBg: Color,
)

val MxDark = MxColors(
    dark = true,
    bg = Color(0xFF09090D),
    surface = Color(0xFF101017),
    surfaceRaised = Color(0xFF15151E),
    surfaceHover = Color(0xFF1B1B26),
    border = Color(0x14FFFFFF),
    borderStrong = Color(0x24FFFFFF),
    text = Color(0xFFF4F4F6),
    textMuted = Color(0xFFA5A5B4),
    textSubtle = Color(0xFF8B8B9A),
    accent = Color(0xFF8B5CF6),
    accentStrong = Color(0xFFA78BFA),
    accentSoft = Color(0x298B5CF6),
    onAccent = Color(0xFFFFFFFF),
    danger = Color(0xFFF87171),
    dangerSoft = Color(0x1FF87171),
    success = Color(0xFF34D399),
    inputBg = Color(0xB80A0A0F),
)

val MxLight = MxColors(
    dark = false,
    bg = Color(0xFFF7F7FA),
    surface = Color(0xFFFFFFFF),
    surfaceRaised = Color(0xFFFFFFFF),
    surfaceHover = Color(0xFFF1F1F5),
    border = Color(0x160F0F1E),
    borderStrong = Color(0x290F0F1E),
    text = Color(0xFF111115),
    textMuted = Color(0xFF55555F),
    textSubtle = Color(0xFF6B6B76),
    accent = Color(0xFF7C3AED),
    accentStrong = Color(0xFF7C3AED),
    accentSoft = Color(0x177C3AED),
    onAccent = Color(0xFFFFFFFF),
    danger = Color(0xFFDC2626),
    dangerSoft = Color(0x12DC2626),
    success = Color(0xFF059669),
    inputBg = Color(0xFFFFFFFF),
)

val LocalMx = staticCompositionLocalOf { MxDark }

@Composable
fun MailXTheme(theme: String = "system", content: @Composable () -> Unit) {
    val dark = when (theme) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val colors = if (dark) MxDark else MxLight
    val scheme = if (colors.dark) {
        darkColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.bg,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            error = colors.danger,
        )
    } else {
        lightColorScheme(
            primary = colors.accent,
            onPrimary = colors.onAccent,
            background = colors.bg,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            error = colors.danger,
        )
    }
    CompositionLocalProvider(LocalMx provides colors) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
