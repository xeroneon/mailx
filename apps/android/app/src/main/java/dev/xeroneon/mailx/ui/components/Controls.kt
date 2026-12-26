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
 * docs/icon-concepts/generate.py (violet plate + white line-art envelope).
 */
@Composable
fun LogoMark(size: Dp = 64.dp) {
    Canvas(Modifier.size(size)) {
        val s = this.size.minDimension
        val r = s * 18f / 64f
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFFC4B5FD), Color(0xFF8B5CF6), Color(0xFF7C3AED)),
                start = Offset.Zero,
                end = Offset(s, s),
            ),
            topLeft = Offset.Zero,
            size = Size(s, s),
            cornerRadius = CornerRadius(r, r),
        )
        val u = s / 108f
        val stroke = Stroke(width = 4.5f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(
            color = Color.White,
            topLeft = Offset(30f * u, 39f * u),
            size = Size(48f * u, 30f * u),
            cornerRadius = CornerRadius(7f * u, 7f * u),
            style = stroke,
        )
        val flap = Path().apply {
            moveTo(32.5f * u, 43f * u)
            lineTo(54f * u, 57.5f * u)
            lineTo(75.5f * u, 43f * u)
        }
        drawPath(flap, Color.White, style = stroke)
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
