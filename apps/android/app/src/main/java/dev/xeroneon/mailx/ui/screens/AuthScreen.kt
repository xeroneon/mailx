package dev.xeroneon.mailx.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.domain.AuthRules
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.components.LogoMark
import dev.xeroneon.mailx.ui.components.MxTextField
import dev.xeroneon.mailx.ui.components.PillButton
import dev.xeroneon.mailx.ui.theme.LocalMx

@Composable
fun AuthScreen(controller: MailXController) {
    val colors = LocalMx.current
    var origin by rememberSaveable { mutableStateOf(controller.origin) }
    var email by rememberSaveable { mutableStateOf(controller.initialEmail) }
    var password by rememberSaveable { mutableStateOf("") }
    var mfaCode by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }
    var localError by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (controller.busy) return
        val normalizedOrigin = AuthRules.normalizeOrigin(origin)
        if (normalizedOrigin == null) {
            localError = "Enter a valid server URL, like ${AuthRules.DEFAULT_ORIGIN}"
            return
        }
        val problem = AuthRules.validateSignIn(email, password)
        if (problem != null) {
            localError = problem
            return
        }
        localError = null
        controller.signInAsync(normalizedOrigin, email.trim(), password, mfaCode.takeIf { it.isNotBlank() })
    }

    val cardShape = RoundedCornerShape(24.dp)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(colors.surface, colors.bg))),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(96.dp)
                    .clip(RoundedCornerShape(30.dp))
                    .background(colors.accentSoft)
                    .border(1.dp, colors.accent.copy(alpha = 0.28f), RoundedCornerShape(30.dp)),
                contentAlignment = Alignment.Center,
            ) {
                LogoMark(size = 68.dp)
            }
            Spacer(Modifier.height(18.dp))
            Text(
                "MailX",
                color = colors.text,
                fontSize = 32.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.7).sp,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                "Private mail for your own server",
                color = colors.textMuted,
                fontSize = 13.5.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(28.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(cardShape)
                    .background(colors.surface)
                    .border(1.dp, colors.border, cardShape)
                    .padding(16.dp),
            ) {
                MxTextField(
                    value = origin,
                    onValueChange = { origin = it },
                    label = "Server URL",
                    enabled = !controller.busy,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Next,
                )
                Spacer(Modifier.height(10.dp))
                MxTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Email",
                    enabled = !controller.busy,
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                )
                Spacer(Modifier.height(10.dp))
                MxTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password",
                    enabled = !controller.busy,
                    password = true,
                    passwordVisible = showPassword,
                    onTogglePassword = { showPassword = !showPassword },
                    keyboardType = KeyboardType.Password,
                    imeAction = if (controller.mfaRequired) ImeAction.Next else ImeAction.Done,
                    onImeAction = { if (!controller.mfaRequired) submit() },
                )
                if (controller.mfaRequired) {
                    Spacer(Modifier.height(10.dp))
                    MxTextField(
                        value = mfaCode,
                        onValueChange = { mfaCode = it },
                        label = "Two-factor code or recovery code",
                        enabled = !controller.busy,
                        keyboardType = KeyboardType.Text,
                        imeAction = ImeAction.Done,
                        onImeAction = { submit() },
                    )
                }

                val message = localError ?: controller.error
                if (message != null) {
                    Spacer(Modifier.height(12.dp))
                    Text(
                        message,
                        color = colors.danger,
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(colors.dangerSoft)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    )
                }

                Spacer(Modifier.height(16.dp))
                PillButton(
                    label = if (controller.busy) "Signing in…" else "Sign in",
                    onClick = { submit() },
                    enabled = !controller.busy,
                    loading = controller.busy,
                )
            }

            Spacer(Modifier.height(18.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(RoundedCornerShape(50))
                        .background(colors.success),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    "Mailbox password stays on your server",
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                )
            }
            Spacer(Modifier.height(3.dp))
            Text(
                "This device only holds a revocable token.",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                textAlign = TextAlign.Center,
            )
        }
    }
}
