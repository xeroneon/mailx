package dev.xeroneon.mailx.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.ui.theme.LocalMx

/**
 * The MailX mark drawn from the same 108-unit geometry as
 * docs/icon-concepts/generate.py (Space Glow — S1 Nebula Envelope):
 * deep-space plate, nebula, starfield, sparkles and a glowing white envelope.
 */
@Composable
fun LogoMark(size: Dp = 64.dp) {
    Canvas(Modifier.size(size).clip(RoundedCornerShape(size * 0.25f))) {
        val s = this.size.minDimension
        val u = s / 108f
        fun pt(x: Float, y: Float) = Offset(x * u, y * u)
        fun sparkle(cx: Float, cy: Float, r: Float, alpha: Float) {
            val k = 0.26f
            val path = Path().apply {
                moveTo((cx) * u, (cy - r) * u)
                lineTo((cx + r * k) * u, (cy - r * k) * u)
                lineTo((cx + r) * u, (cy) * u)
                lineTo((cx + r * k) * u, (cy + r * k) * u)
                lineTo((cx) * u, (cy + r) * u)
                lineTo((cx - r * k) * u, (cy + r * k) * u)
                lineTo((cx - r) * u, (cy) * u)
                lineTo((cx - r * k) * u, (cy - r * k) * u)
                close()
            }
            drawPath(path, Color.White.copy(alpha = alpha))
        }

        // Deep-space plate.
        drawRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFF151033), Color(0xFF0B071A), Color(0xFF04030A)),
                start = Offset.Zero,
                end = Offset(s, s),
            ),
        )
        // Nebula clouds.
        fun nebula(cx: Float, cy: Float, rx: Float, ry: Float, color: Color, alpha: Float) {
            drawOval(
                brush = Brush.radialGradient(
                    colors = listOf(color.copy(alpha = alpha), color.copy(alpha = 0f)),
                    center = pt(cx, cy),
                    radius = maxOf(rx, ry) * u,
                ),
                topLeft = pt(cx - rx, cy - ry),
                size = Size(rx * 2 * u, ry * 2 * u),
            )
        }
        nebula(54f, 53f, 48f, 44f, Color(0xFFA78BFA), 0.22f)
        nebula(79f, 20f, 38f, 30f, Color(0xFF7C3AED), 0.50f)
        nebula(19f, 87f, 38f, 34f, Color(0xFF4F46E5), 0.30f)
        nebula(88f, 84f, 22f, 20f, Color(0xFFC084FC), 0.18f)

        // Starfield + sparkles.
        val stars = arrayOf(
            floatArrayOf(18f, 18f, 0.6f, 0.55f), floatArrayOf(29f, 27f, 0.45f, 0.40f),
            floatArrayOf(36f, 12f, 0.65f, 0.65f), floatArrayOf(66f, 12f, 0.5f, 0.45f),
            floatArrayOf(86f, 20f, 0.6f, 0.55f), floatArrayOf(94f, 40f, 0.45f, 0.40f),
            floatArrayOf(14f, 46f, 0.55f, 0.45f), floatArrayOf(88f, 60f, 0.6f, 0.55f),
            floatArrayOf(79f, 77f, 0.45f, 0.40f), floatArrayOf(70f, 90f, 0.55f, 0.45f),
            floatArrayOf(40f, 86f, 0.45f, 0.35f), floatArrayOf(22f, 92f, 0.55f, 0.40f),
        )
        for (star in stars) {
            drawCircle(
                color = Color.White.copy(alpha = star[3]),
                radius = star[2] * u,
                center = pt(star[0], star[1]),
            )
        }
        sparkle(80f, 17f, 3.1f, 0.95f)
        sparkle(15f, 36f, 2.2f, 0.95f)
        sparkle(89f, 73f, 1.9f, 0.95f)
        sparkle(63f, 90f, 1.4f, 0.95f)

        // Envelope glow (layered strokes stand in for the SVG blur).
        val bodyTopLeft = pt(29f, 35f)
        val bodySize = Size(50f * u, 38f * u)
        val bodyCorner = CornerRadius(7f * u, 7f * u)
        val flap = Path().apply {
            moveTo(33f * u, 39.5f * u)
            lineTo(54f * u, 56f * u)
            lineTo(75f * u, 39.5f * u)
        }
        val glowOuter = Stroke(
            width = 8f * u,
            cap = StrokeCap.Round,
            join = StrokeJoin.Round,
        )
        val glowInner = Stroke(
            width = 5f * u,
            cap = StrokeCap.Round,
            join = StrokeJoin.Round,
        )
        drawRoundRect(color = Color(0xFF8B5CF6).copy(alpha = 0.24f), topLeft = bodyTopLeft, size = bodySize, cornerRadius = bodyCorner, style = glowOuter)
        drawPath(flap, Color(0xFF8B5CF6).copy(alpha = 0.24f), style = glowOuter)
        drawRoundRect(color = Color(0xFF8B5CF6).copy(alpha = 0.22f), topLeft = bodyTopLeft, size = bodySize, cornerRadius = bodyCorner, style = glowInner)
        drawPath(flap, Color(0xFF8B5CF6).copy(alpha = 0.22f), style = glowInner)
        drawRoundRect(color = Color(0xFFDDD6FE).copy(alpha = 0.30f), topLeft = bodyTopLeft, size = bodySize, cornerRadius = bodyCorner, style = glowInner)
        drawPath(flap, Color(0xFFDDD6FE).copy(alpha = 0.30f), style = glowInner)

        // Envelope glass fill + crisp white neon strokes.
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(
                    Color(0xFFA78BFA).copy(alpha = 0.58f),
                    Color(0xFF7C3AED).copy(alpha = 0.42f),
                    Color(0xFF5B21B6).copy(alpha = 0.36f),
                ),
                start = pt(29f, 35f),
                end = pt(79f, 73f),
            ),
            topLeft = bodyTopLeft,
            size = bodySize,
            cornerRadius = bodyCorner,
        )
        val crisp = Stroke(width = 4.4f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(color = Color.White, topLeft = bodyTopLeft, size = bodySize, cornerRadius = bodyCorner, style = crisp)
        drawPath(flap, Color.White, style = crisp)

        // Corner sparkle over the envelope.
        sparkle(76f, 30f, 4.2f, 0.22f)
        sparkle(76f, 30f, 3.2f, 0.95f)
    }
}

@Composable
fun EyeGlyph(
    visible: Boolean,
    modifier: Modifier = Modifier.size(20.dp),
    tint: Color = LocalMx.current.textMuted,
) {
    Canvas(modifier) {
        val w = this.size.width
        val h = this.size.height
        val stroke = Stroke(width = w * 0.09f, cap = StrokeCap.Round)
        drawOval(
            color = tint,
            topLeft = Offset(w * 0.08f, h * 0.27f),
            size = Size(w * 0.84f, h * 0.46f),
            style = stroke,
        )
        drawCircle(color = tint, radius = w * 0.13f, center = Offset(w * 0.5f, h * 0.5f))
        if (!visible) {
            drawLine(
                color = tint,
                start = Offset(w * 0.16f, h * 0.84f),
                end = Offset(w * 0.84f, h * 0.16f),
                strokeWidth = w * 0.09f,
                cap = StrokeCap.Round,
            )
        }
    }
}

/** Circular initials avatar shared by the list, drawer and reader. */
@Composable
fun MxAvatar(label: String, size: Dp = 40.dp, highlighted: Boolean = false) {
    val colors = LocalMx.current
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(if (highlighted) colors.accentSoft else colors.surfaceRaised),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (highlighted) colors.accentStrong else colors.textMuted,
            fontSize = (size.value * 0.36f).sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
fun MxTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    isError: Boolean = false,
    password: Boolean = false,
    passwordVisible: Boolean = false,
    onTogglePassword: (() -> Unit)? = null,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onImeAction: (() -> Unit)? = null,
) {
    val colors = LocalMx.current
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        enabled = enabled,
        isError = isError,
        visualTransformation = if (password && !passwordVisible) {
            PasswordVisualTransformation()
        } else {
            VisualTransformation.None
        },
        trailingIcon = if (password && onTogglePassword != null) {
            {
                IconButton(onClick = onTogglePassword, enabled = enabled) {
                    EyeGlyph(visible = passwordVisible, tint = colors.textMuted)
                }
            }
        } else {
            null
        },
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = imeAction),
        keyboardActions = KeyboardActions(
            onDone = { onImeAction?.invoke() },
            onNext = { onImeAction?.invoke() },
        ),
        shape = RoundedCornerShape(12.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = colors.text,
            unfocusedTextColor = colors.text,
            disabledTextColor = colors.textSubtle,
            focusedContainerColor = colors.inputBg,
            unfocusedContainerColor = colors.inputBg,
            disabledContainerColor = colors.inputBg,
            cursorColor = colors.accentStrong,
            focusedBorderColor = colors.accentStrong,
            unfocusedBorderColor = colors.borderStrong,
            disabledBorderColor = colors.border,
            errorBorderColor = colors.danger,
            focusedLabelColor = colors.accentStrong,
            unfocusedLabelColor = colors.textSubtle,
            disabledLabelColor = colors.textSubtle,
            errorLabelColor = colors.danger,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun PillButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
) {
    val colors = LocalMx.current
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        modifier = modifier
            .fillMaxWidth()
            .height(50.dp),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.accent,
            contentColor = colors.onAccent,
            disabledContainerColor = colors.accent.copy(alpha = 0.45f),
            disabledContentColor = colors.onAccent.copy(alpha = 0.8f),
        ),
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                strokeWidth = 2.dp,
                color = colors.onAccent,
            )
            Spacer(Modifier.width(8.dp))
        }
        Text(label, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }
}
