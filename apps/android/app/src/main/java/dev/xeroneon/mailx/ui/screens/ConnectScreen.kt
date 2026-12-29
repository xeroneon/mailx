package dev.xeroneon.mailx.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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

/** One-time Zoho Mail connect: the server verifies IMAP and stores the app password. */
@Composable
fun ConnectScreen(controller: MailXController) {
    val colors = LocalMx.current
    var email by rememberSaveable { mutableStateOf(controller.initialEmail) }
    var password by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }
    var localError by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (controller.busy) return
        val cleanEmail = email.trim()
        if (cleanEmail.isEmpty() || !cleanEmail.contains('@')) {
            localError = "Enter your Zoho Mail address."
            return
        }
        if (password.isEmpty()) {
            localError = "Enter your Zoho app-specific password."
            return
        }
        localError = null
        controller.connectZohoAsync(cleanEmail, password)
    }

    val cardShape = MxCut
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
                .padding(horizontal = 22.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            LogoMark(size = 66.dp)
            Spacer(Modifier.height(14.dp))
            Text(
                (if (controller.accounts.isNotEmpty()) "ADD ZOHO ACCOUNT" else "CONNECT ZOHO MAIL"),
                color = colors.text,
                fontFamily = MxDisplay,
                fontSize = 30.sp,
                lineHeight = 33.sp,
                letterSpacing = 0.5.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "ADD YOUR MAILBOX TO THIS MAILX SERVER. EVERYTHING STAYS UNDER YOUR CONTROL.",
                color = colors.textMuted,
                fontFamily = MxMono,
                fontSize = 9.sp,
                lineHeight = 14.sp,
                letterSpacing = 0.4.sp,
                textAlign = TextAlign.Center,
            )

            Spacer(Modifier.height(18.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MxCutSmall)
                    .background(MxPaperHi)
                    .border(1.dp, MxInk, MxCutSmall)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
            ) {
                ConnectTip("01", "Create a Zoho app password under Account → Security → App Passwords.")
                Spacer(Modifier.height(9.dp))
                ConnectTip("02", "Use that app password here — never your normal Zoho login password.")
                Spacer(Modifier.height(9.dp))
                ConnectTip("03", "MailX verifies IMAP once, then stores it only on your server.")
            }

            Spacer(Modifier.height(14.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(cardShape)
                    .background(MxPaperHi)
                    .border(1.5.dp, MxInk, cardShape)
                    .padding(16.dp),
            ) {
                Text(
                    "ACCOUNT / ZOHO",
                    color = colors.textSubtle,
                    fontFamily = MxMono,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.2.sp,
                )
                Spacer(Modifier.height(12.dp))
                MxTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Zoho Mail address",
                    enabled = !controller.busy,
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                )
                Spacer(Modifier.height(12.dp))
                MxTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Zoho app-specific password",
                    enabled = !controller.busy,
                    password = true,
                    passwordVisible = showPassword,
                    onTogglePassword = { showPassword = !showPassword },
                    keyboardType = KeyboardType.Password,
                    imeAction = ImeAction.Done,
                    onImeAction = { submit() },
                )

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
                    label = if (controller.busy) "Connecting to Zoho…" else "Connect Zoho Mail",
                    onClick = { submit() },
                    enabled = !controller.busy,
                    loading = controller.busy,
                )
            }

            Spacer(Modifier.height(14.dp))
            Text(
                "IMAP BODY.PEEK KEEPS MESSAGES UNREAD UNTIL YOU ACTUALLY OPEN THEM.",
                color = colors.textSubtle,
                fontFamily = MxMono,
                fontSize = 8.5.sp,
                lineHeight = 13.sp,
                letterSpacing = 0.4.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(2.dp))
            TextButton(
                onClick = {
                    if (controller.accounts.isNotEmpty()) controller.cancelAddAccount() else controller.signOutAsync()
                },
                enabled = !controller.busy,
            ) {
                Text(
                    (if (controller.accounts.isNotEmpty()) "Cancel" else if (controller.busy) "Signing out…" else "Sign out").uppercase(),
                    color = colors.textMuted,
                    fontFamily = MxMono,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.6.sp,
                )
            }
        }
    }
}

@Composable
private fun ConnectTip(number: String, text: String) {
    val colors = LocalMx.current
    Row(verticalAlignment = Alignment.Top) {
        Box(
            modifier = Modifier
                .size(22.dp)
                .clip(MxCutSmall)
                .background(MxLime)
                .border(1.dp, MxInk, MxCutSmall),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                number,
                color = MxInk,
                fontFamily = MxMono,
                fontSize = 8.sp,
                fontWeight = FontWeight.Bold,
            )
        }
        Spacer(Modifier.width(9.dp))
        Text(
            text,
            color = colors.textMuted,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            modifier = Modifier.weight(1f),
        )
    }
}
