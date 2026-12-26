package dev.xeroneon.mailx.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.ui.ComposeDraft
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.components.MxTextField
import dev.xeroneon.mailx.ui.components.PillButton
import dev.xeroneon.mailx.ui.theme.LocalMx

/** Compose / reply / forward over the MailX server (SMTP + Sent append). */
@Composable
fun ComposeScreen(controller: MailXController, initial: ComposeDraft) {
    val colors = LocalMx.current
    var to by remember(initial) { mutableStateOf(initial.to) }
    var cc by remember(initial) { mutableStateOf(initial.cc) }
    var subject by remember(initial) { mutableStateOf(initial.subject) }
    var text by remember(initial) { mutableStateOf(initial.text) }

    val currentDraft = {
        ComposeDraft(
            title = initial.title,
            to = to,
            cc = cc,
            subject = subject,
            text = text,
            inReplyTo = initial.inReplyTo,
            draftMessageId = initial.draftMessageId,
        )
    }
    BackHandler {
        if (!controller.sending && !controller.savingDraft) {
            controller.dismissComposerAsync(initial, currentDraft())
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Row(modifier = Modifier.fillMaxWidth()) {
                TextButton(
                    onClick = { controller.dismissComposerAsync(initial, currentDraft()) },
                    enabled = !controller.sending && !controller.savingDraft,
                ) {
                    Text(
                        if (controller.savingDraft) "Saving draft…" else "← Close",
                        color = colors.accentStrong,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Spacer(Modifier.weight(1f))
                Text(
                    initial.title,
                    color = colors.text,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(top = 12.dp),
                )
                Spacer(Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))

            MxTextField(
                value = to,
                onValueChange = { to = it },
                label = "To",
                enabled = !controller.sending,
                keyboardType = KeyboardType.Email,
                imeAction = ImeAction.Next,
            )
            Spacer(Modifier.height(8.dp))
            MxTextField(
                value = cc,
                onValueChange = { cc = it },
                label = "Cc (optional)",
                enabled = !controller.sending,
                keyboardType = KeyboardType.Email,
                imeAction = ImeAction.Next,
            )
            Spacer(Modifier.height(8.dp))
            MxTextField(
                value = subject,
                onValueChange = { subject = it },
                label = "Subject",
                enabled = !controller.sending,
                keyboardType = KeyboardType.Text,
                imeAction = ImeAction.Next,
            )
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(260.dp),
                enabled = !controller.sending,
                label = { Text("Message", color = colors.textMuted, fontSize = 12.sp) },
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = colors.text,
                    unfocusedTextColor = colors.text,
                    disabledTextColor = colors.textMuted,
                    focusedContainerColor = colors.surface,
                    unfocusedContainerColor = colors.surface,
                    disabledContainerColor = colors.surface,
                    focusedBorderColor = colors.accentStrong,
                    unfocusedBorderColor = colors.border,
                    disabledBorderColor = colors.border,
                ),
            )

            val message = controller.error
            if (message != null) {
                Spacer(Modifier.height(10.dp))
                Text(message, color = colors.danger, fontSize = 12.5.sp, modifier = Modifier.fillMaxWidth())
            }

            Spacer(Modifier.height(14.dp))
            PillButton(
                label = if (controller.sending) "Sending…" else "Send",
                onClick = {
                    controller.sendAsync(
                        ComposeDraft(
                            title = initial.title,
                            to = to,
                            cc = cc,
                            subject = subject,
                            text = text,
                            inReplyTo = initial.inReplyTo,
                            draftMessageId = initial.draftMessageId,
                        ),
                    )
                },
                enabled = !controller.sending && !controller.savingDraft,
                loading = controller.sending,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                "Closing or swiping back saves this draft to Zoho Drafts automatically.",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(24.dp))
        }
    }
}
