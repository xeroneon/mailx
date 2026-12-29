package dev.xeroneon.mailx.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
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
import dev.xeroneon.mailx.ui.theme.MxCutSmall
import dev.xeroneon.mailx.ui.theme.MxMono

/**
 * The MailX mark drawn from the same 108-unit geometry as
 * docs/icon-concepts/generate.py (Paper Signal — Graphic Realism):
 * warm paper, lime ink wedge, carbon-ink chamfered slab, paper envelope and
 * a lime seal sticker.
 */
@Composable
fun LogoMark(size: Dp = 64.dp) {
    Canvas(Modifier.size(size).clip(RoundedCornerShape(size * 0.2f))) {
        val s = this.size.minDimension
        val u = s / 108f
        val k = 0.93f
        fun g(x: Float, y: Float) = Offset((54f + (x - 54f) * k) * u, (54f + (y - 54f) * k) * u)

        // Warm paper + lime ink wedge behind the slab.
        drawRect(Color(0xFFF0EFE8))
        val wedge = Path().apply {
            moveTo(108f * u, 0f)
            lineTo(108f * u, 108f * u)
            lineTo(0f, 108f * u)
            close()
        }
        drawPath(wedge, Color(0xFFC8FF14))

        // Carbon-ink slab with four chamfered corners.
        val slab = Path().apply {
            val pts = listOf(
                40f to 26f, 68f to 26f, 82f to 40f, 82f to 68f,
                68f to 82f, 40f to 82f, 26f to 68f, 26f to 40f,
            )
            val first = g(pts[0].first, pts[0].second)
            moveTo(first.x, first.y)
            for ((x, y) in pts.drop(1)) {
                val p = g(x, y)
                lineTo(p.x, p.y)
            }
            close()
        }
        drawPath(slab, Color(0xFF0A0B09))

        // Paper envelope + ink flap.
        val envTopLeft = g(38f, 44f)
        val envSize = Size(32f * k * u, 22f * k * u)
        drawRect(Color(0xFFFBFAF4), topLeft = envTopLeft, size = envSize)
        val flap = Path().apply {
            val a = g(38.8f, 45.4f)
            val b = g(54f, 57f)
            val c = g(69.2f, 45.4f)
            moveTo(a.x, a.y)
            lineTo(b.x, b.y)
            lineTo(c.x, c.y)
        }
        drawPath(
            flap,
            Color(0xFF0A0B09),
            style = Stroke(width = 2.6f * k * u, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )

        // Lime seal sticker with ink plus.
        val sealCenter = g(72f, 72f)
        val sealR = 5.2f * k * u
        drawCircle(Color(0xFFC8FF14), radius = sealR, center = sealCenter)
        drawCircle(
            Color(0xFF0A0B09),
            radius = sealR,
            center = sealCenter,
            style = Stroke(width = 1.5f * k * u),
        )
        val plusHalf = 2.5f * k * u
        val plusStroke = 2.1f * k * u
        drawLine(Color(0xFF0A0B09), Offset(sealCenter.x - plusHalf, sealCenter.y), Offset(sealCenter.x + plusHalf, sealCenter.y), plusStroke)
        drawLine(Color(0xFF0A0B09), Offset(sealCenter.x, sealCenter.y - plusHalf), Offset(sealCenter.x, sealCenter.y + plusHalf), plusStroke)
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
            .clip(MxCutSmall)
            .background(if (highlighted) colors.accent else colors.surface)
            .border(1.dp, if (highlighted) colors.accent else colors.borderStrong, MxCutSmall),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label.uppercase(),
            color = if (highlighted) colors.onAccent else colors.text,
            fontFamily = MxMono,
            fontSize = (size.value * 0.32f).sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.5.sp,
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
        label = {
            Text(
                label.uppercase(),
                fontFamily = MxMono,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.1.sp,
                modifier = Modifier
                    .background(colors.inputBg)
                    .padding(horizontal = 4.dp),
            )
        },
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
        shape = MxCutSmall,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = colors.text,
            unfocusedTextColor = colors.text,
            disabledTextColor = colors.textSubtle,
            focusedContainerColor = colors.inputBg,
            unfocusedContainerColor = colors.inputBg,
            disabledContainerColor = colors.inputBg,
            cursorColor = colors.accent,
            focusedBorderColor = colors.accent,
            unfocusedBorderColor = colors.borderStrong,
            disabledBorderColor = colors.border,
            errorBorderColor = colors.danger,
            focusedLabelColor = colors.accent,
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
            .height(52.dp),
        shape = MxCutSmall,
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.accent,
            contentColor = colors.onAccent,
            disabledContainerColor = colors.accent.copy(alpha = 0.5f),
            disabledContentColor = colors.onAccent.copy(alpha = 0.65f),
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
        Text(
            label.uppercase(),
            fontFamily = MxMono,
            fontWeight = FontWeight.Bold,
            fontSize = 12.5.sp,
            letterSpacing = 1.4.sp,
        )
    }
}
