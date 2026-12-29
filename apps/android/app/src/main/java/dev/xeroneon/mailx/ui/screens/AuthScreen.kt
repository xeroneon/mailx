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
import dev.xeroneon.mailx.ui.theme.MxCut
import dev.xeroneon.mailx.ui.theme.MxCutSmall
import dev.xeroneon.mailx.ui.theme.MxDisplay
import dev.xeroneon.mailx.ui.theme.MxInk
import dev.xeroneon.mailx.ui.theme.MxLime
import dev.xeroneon.mailx.ui.theme.MxMono
import dev.xeroneon.mailx.ui.theme.MxPaper
import dev.xeroneon.mailx.ui.theme.MxPaperHi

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

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MxPaper),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 22.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LogoMark(size = 64.dp)
                Spacer(Modifier.width(13.dp))
                Column {
                    Text(
                        "MAILX",
                        color = MxInk,
                        fontFamily = MxDisplay,
                        fontSize = 46.sp,
                        lineHeight = 46.sp,
                        letterSpacing = 0.8.sp,
                    )
                    Text(
                        "PRIVATE MAIL / PAPER SIGNAL",
                        color = colors.textMuted,
                        fontFamily = MxMono,
                        fontSize = 8.5.sp,
                        letterSpacing = 1.0.sp,
                    )
                }
            }
            Spacer(Modifier.height(16.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MxCutSmall)
                    .background(MxInk)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(8.dp).background(MxLime))
                Spacer(Modifier.width(8.dp))
                Text(
                    "SECURE MAILBOX / SELF-HOSTED",
                    color = MxLime,
                    fontFamily = MxMono,
                    fontSize = 8.5.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.7.sp,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    "NO. 01",
                    color = MxPaperHi.copy(alpha = 0.6f),
                    fontFamily = MxMono,
                    fontSize = 8.5.sp,
                    letterSpacing = 0.6.sp,
                )
            }
            Spacer(Modifier.height(22.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MxCut)
                    .background(MxPaperHi)
                    .border(1.5.dp, MxInk, MxCut)
                    .padding(16.dp),
            ) {
                Text(
                    "SIGN IN / ACCESS",
                    color = colors.textSubtle,
                    fontFamily = MxMono,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.3.sp,
                )
                Spacer(Modifier.height(14.dp))
                MxTextField(
                    value = origin,
                    onValueChange = { origin = it },
                    label = "Server URL",
                    enabled = !controller.busy,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Next,
                )
                Spacer(Modifier.height(12.dp))
                MxTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Email",
                    enabled = !controller.busy,
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                )
                Spacer(Modifier.height(12.dp))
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
                    Spacer(Modifier.height(12.dp))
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
                            .clip(MxCutSmall)
                            .background(colors.dangerSoft)
                            .border(1.dp, colors.danger, MxCutSmall)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    )
                }

                Spacer(Modifier.height(18.dp))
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
                        .size(7.dp)
                        .background(MxLime)
                        .border(1.dp, MxInk),
                )
                Spacer(Modifier.width(7.dp))
                Text(
                    "MAILBOX PASSWORD STAYS ON YOUR SERVER",
                    color = colors.textMuted,
                    fontFamily = MxMono,
                    fontSize = 8.5.sp,
                    letterSpacing = 0.4.sp,
                )
            }
            Spacer(Modifier.height(5.dp))
            Text(
                "THIS DEVICE ONLY HOLDS A REVOCABLE TOKEN.",
                color = colors.textSubtle,
                fontFamily = MxMono,
                fontSize = 8.5.sp,
                letterSpacing = 0.4.sp,
            )
        }
    }
}