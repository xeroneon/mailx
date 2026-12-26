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
import dev.xeroneon.mailx.domain.AuthRules
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.components.LogoMark
import dev.xeroneon.mailx.ui.components.MxTextField
import dev.xeroneon.mailx.ui.components.PillButton
import dev.xeroneon.mailx.ui.theme.LocalMx
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(controller: MailXController) {
    val colors = LocalMx.current
    val scope = rememberCoroutineScope()
    var origin by rememberSaveable { mutableStateOf(controller.origin) }
    var email by rememberSaveable { mutableStateOf(controller.initialEmail) }
    var password by rememberSaveable { mutableStateOf("") }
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
        scope.launch {
            controller.signIn(normalizedOrigin, email.trim(), password)
        }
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
            LogoMark(size = 72.dp)
            Spacer(Modifier.height(14.dp))
            Text(
                "MailX",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                color = colors.text,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                "Sign in to your own mail server",
                color = colors.textMuted,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(26.dp))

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
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Spacer(Modifier.height(16.dp))
            PillButton(
                label = if (controller.busy) "Signing in…" else "Sign in",
                onClick = { submit() },
                enabled = !controller.busy,
                loading = controller.busy,
            )
            Spacer(Modifier.height(14.dp))
            Text(
                "Your mailbox password stays on the MailX server — this app only holds a revocable device token.",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                textAlign = TextAlign.Center,
            )
        }
    }
}
