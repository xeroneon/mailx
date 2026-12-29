package dev.xeroneon.mailx.ui.theme

import androidx.compose.foundation.shape.CutCornerShape
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.R

/** Paper Signal palette — Graphic Realism for MailX. */
val MxInk = Color(0xFF0A0B09)
val MxPaper = Color(0xFFF2F0E8)
val MxPaperHi = Color(0xFFFBFAF4)
val MxPaperDim = Color(0xFFE6E3D7)
val MxLime = Color(0xFFC8FF14)
val MxLimeDeep = Color(0xFF9AC400)

/** Die-cut chamfer used on slabs, tickets and form cards. */
val MxCut = CutCornerShape(topStart = 0.dp, topEnd = 14.dp, bottomEnd = 0.dp, bottomStart = 14.dp)
val MxCutSmall = CutCornerShape(topStart = 0.dp, topEnd = 9.dp, bottomEnd = 0.dp, bottomStart = 9.dp)

val MxSans = FontFamily(
    Font(R.font.archivo, FontWeight.Normal),
    Font(R.font.archivo, FontWeight.Medium),
    Font(R.font.archivo, FontWeight.SemiBold),
    Font(R.font.archivo, FontWeight.Bold),
)

val MxMono = FontFamily(
    Font(R.font.plex_mono_regular, FontWeight.Normal),
    Font(R.font.plex_mono_medium, FontWeight.Medium),
    Font(R.font.plex_mono_semibold, FontWeight.SemiBold),
    Font(R.font.plex_mono_semibold, FontWeight.Bold),
)

val MxDisplay = FontFamily(Font(R.font.anton))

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

/** Paper Signal: Paper (light) — warm paper stock, carbon ink, acid-lime seal. */
val PaperSignal = MxColors(
    dark = false,
    bg = MxPaper,
    surface = MxPaperHi,
    surfaceRaised = MxPaperDim,
    surfaceHover = Color(0xFFDDD9CB),
    border = Color(0x2E0A0B09),
    borderStrong = Color(0x660A0B09),
    text = MxInk,
    textMuted = Color(0xFF43463E),
    textSubtle = Color(0xFF6E7168),
    accent = MxInk,
    accentStrong = MxInk,
    accentSoft = MxLime,
    onAccent = MxLime,
    danger = Color(0xFFC92F1C),
    dangerSoft = Color(0xFFF6DCD4),
    success = Color(0xFF3D6B2E),
    inputBg = MxPaperHi,
)

/** Paper Signal: Carbon (dark) — warm carbon field/sheets, paper ink, inverted lime slabs. */
val CarbonSignal = MxColors(
    dark = true,
    bg = Color(0xFF11120E),
    surface = Color(0xFF1A1C16),
    surfaceRaised = Color(0xFF20231B),
    surfaceHover = Color(0xFF22251C),
    border = Color(0x29F2F0E7),
    borderStrong = Color(0x57F2F0E7),
    text = Color(0xFFF2F0E7),
    textMuted = Color(0xC7F2F0E7),
    textSubtle = Color(0xA3F2F0E7),
    accent = MxLime,
    accentStrong = MxLime,
    accentSoft = MxLime,
    onAccent = MxInk,
    danger = Color(0xFFFF8A7D),
    dangerSoft = Color(0x29FF6A3D),
    success = Color(0xFFB9F06A),
    inputBg = Color(0xFF191B15),
)

val MxDark = CarbonSignal
val MxLight = PaperSignal

val LocalMx = staticCompositionLocalOf { PaperSignal }

private val MxTypography = Typography(
    bodyLarge = TextStyle(fontFamily = MxSans, fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = MxSans, fontSize = 13.sp, lineHeight = 19.sp),
    bodySmall = TextStyle(fontFamily = MxSans, fontSize = 12.sp, lineHeight = 17.sp),
    titleLarge = TextStyle(fontFamily = MxSans, fontSize = 22.sp, fontWeight = FontWeight.Bold),
    labelLarge = TextStyle(fontFamily = MxMono, fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun MailXTheme(theme: String = "system", content: @Composable () -> Unit) {
    val dark = when (theme) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val colors = if (dark) CarbonSignal else PaperSignal
    val scheme = if (dark) {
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
    CompositionLocalProvider(
        LocalMx provides colors,
        androidx.compose.material3.LocalTextStyle provides TextStyle(
            fontFamily = MxSans,
        ),
    ) {
        MaterialTheme(colorScheme = scheme, typography = MxTypography, content = content)
    }
}
