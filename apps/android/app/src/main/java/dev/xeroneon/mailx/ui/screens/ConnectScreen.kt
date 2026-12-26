package dev.xeroneon.mailx.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import kotlinx.coroutines.launch

/** One-time Zoho Mail connect: the server verifies IMAP and stores the app password. */
@Composable
fun ConnectScreen(controller: MailXController) {
    val colors = LocalMx.current
    val scope = rememberCoroutineScope()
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
        scope.launch { controller.connectZoho(cleanEmail, password) }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            LogoMark(size = 64.dp)
            Spacer(Modifier.height(14.dp))
            Text(
                "Connect Zoho Mail",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = colors.text,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                "Use a Zoho app-specific password (Zoho Account → Security → App Passwords), not your Zoho login password. It is verified and stored on your MailX server only.",
                color = colors.textMuted,
                fontSize = 12.5.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(22.dp))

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
                Text(message, color = colors.danger, fontSize = 12.5.sp, modifier = Modifier.fillMaxWidth())
            }

            Spacer(Modifier.height(16.dp))
            PillButton(
                label = if (controller.busy) "Connecting to Zoho…" else "Connect Zoho Mail",
                onClick = { submit() },
                enabled = !controller.busy,
                loading = controller.busy,
            )
            Spacer(Modifier.height(12.dp))
            Text(
                "Mail is synced over IMAP with BODY.PEEK — reading never marks messages read until you open one.",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(8.dp))
            TextButton(onClick = { scope.launch { controller.signOut() } }, enabled = !controller.busy) {
                Text(if (controller.busy) "Signing out…" else "Sign out", color = colors.textMuted)
            }
        }
    }
}
