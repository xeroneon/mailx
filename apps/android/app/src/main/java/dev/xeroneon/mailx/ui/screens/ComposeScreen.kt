package dev.xeroneon.mailx.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.ui.ComposeDraft
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.theme.LocalMx
import dev.xeroneon.mailx.ui.theme.MxCut
import dev.xeroneon.mailx.ui.theme.MxCutSmall
import dev.xeroneon.mailx.ui.theme.MxDisplay
import dev.xeroneon.mailx.ui.theme.MxMono

/** Compose / reply / forward over the MailX server (SMTP + Sent append). */
@Composable
fun ComposeScreen(controller: MailXController, initial: ComposeDraft) {
    val colors = LocalMx.current
    val context = LocalContext.current
    val attachmentPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) controller.attachComposerAsync(context, uri)
    }
    var to by remember(initial) { mutableStateOf(initial.to) }
    var cc by remember(initial) { mutableStateOf(initial.cc) }
    var subject by remember(initial) { mutableStateOf(initial.subject) }
    var text by remember(initial) { mutableStateOf(initial.text) }
    var contactTarget by remember { mutableStateOf("to") }
    var templatePickerOpen by remember { mutableStateOf(false) }
    LaunchedEffect(initial) { controller.loadTemplatesAsync() }

    fun applyTemplate(template: dev.xeroneon.mailx.data.TemplateDto) {
        if (template.subject.isNotBlank()) subject = template.subject
        val sig = controller.signature
        val base = if (text.trim().isEmpty() || text.trim() == sig) "" else text.trimEnd()
        val body = if (sig.isNotEmpty()) {
            template.body + (if (template.body.endsWith("\n")) "" else "\n\n") + sig
        } else {
            template.body
        }
        text = if (base.isNotEmpty()) "$base\n\n${template.body}" else body
        templatePickerOpen = false
    }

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
        if (!controller.sending && !controller.savingDraft && !controller.composerUploading) {
            controller.dismissComposerAsync(initial, currentDraft())
        }
    }

    val busy = controller.sending || controller.savingDraft || controller.composerUploading
    val cardShape = MxCut
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 12.dp, end = 14.dp, top = 6.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(MxCutSmall)
                        .background(colors.surface)
                        .border(1.dp, colors.borderStrong, MxCutSmall)
                        .clickable(enabled = !busy) {
                            controller.dismissComposerAsync(initial, currentDraft())
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.Close, contentDescription = "Close", tint = colors.text, modifier = Modifier.size(19.dp))
                }
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        (if (initial.title == "Compose") "NEW MESSAGE" else initial.title).uppercase(),
                        color = colors.text,
                        fontFamily = MxDisplay,
                        fontSize = 24.sp,
                        lineHeight = 26.sp,
                        letterSpacing = 0.4.sp,
                    )
                    Text(
                        (if (controller.savingDraft) "Saving draft…" else "Draft auto-saves on close").uppercase(),
                        color = colors.textSubtle,
                        fontFamily = MxMono,
                        fontSize = 8.5.sp,
                        letterSpacing = 0.6.sp,
                    )
                }
                if (controller.templates.isNotEmpty()) {
                    Box(
                        modifier = Modifier
                            .clip(MxCutSmall)
                            .background(colors.surface)
                            .border(1.dp, colors.borderStrong, MxCutSmall)
                            .clickable(enabled = !busy) { templatePickerOpen = true }
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                    ) {
                        Text(
                            "TEMPLATES",
                            color = colors.text,
                            fontFamily = MxMono,
                            fontSize = 9.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.5.sp,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                }
                Box(
                    modifier = Modifier
                        .clip(MxCutSmall)
                        .background(if (busy) colors.accent.copy(alpha = 0.5f) else colors.accent)
                        .clickable(enabled = !busy) {
                            controller.sendAsync(currentDraft())
                        }
                        .padding(horizontal = 15.dp, vertical = 10.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (controller.sending) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(14.dp),
                                strokeWidth = 2.dp,
                                color = colors.onAccent,
                            )
                            Spacer(Modifier.width(7.dp))
                        }
                        Text(
                            if (controller.sending) "SENDING…" else "SEND",
                            color = colors.onAccent,
                            fontFamily = MxMono,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.7.sp,
                        )
                    }
                }
            }

            Box(Modifier.fillMaxWidth().height(1.5.dp).background(colors.borderStrong))

            if (templatePickerOpen) {
                AlertDialog(
                    onDismissRequest = { templatePickerOpen = false },
                    containerColor = colors.surface,
                    shape = MxCut,
                    title = { Text("Insert template", color = colors.text, fontWeight = FontWeight.SemiBold) },
                    text = {
                        Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                            controller.templates.forEach { template ->
                                TextButton(
                                    onClick = { applyTemplate(template) },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.fillMaxWidth()) {
                                        Text(
                                            template.name,
                                            color = colors.text,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                        if (template.subject.isNotBlank()) {
                                            Text(template.subject, color = colors.textSubtle, fontSize = 11.5.sp)
                                        }
                                    }
                                }
                            }
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = { templatePickerOpen = false }) {
                            Text("Close", color = colors.textMuted)
                        }
                    },
                )
            }

            if (controller.composerAttachments.isNotEmpty() || !busy) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    controller.composerAttachments.forEach { attachment ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(MxCutSmall)
                                .background(colors.surface)
                                .border(1.dp, colors.borderStrong, MxCutSmall)
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "FILE / ${attachment.filename}",
                                color = colors.text,
                                fontFamily = MxMono,
                                fontSize = 10.5.sp,
                                modifier = Modifier.weight(1f),
                                maxLines = 1,
                            )
                            Text(
                                if (attachment.sizeBytes >= 1024 * 1024) {
                                    "${attachment.sizeBytes / (1024 * 1024)} MB"
                                } else {
                                    "${(attachment.sizeBytes / 1024).coerceAtLeast(1)} KB"
                                },
                                color = colors.textSubtle,
                                fontSize = 10.5.sp,
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                "REMOVE",
                                color = colors.danger,
                                fontFamily = MxMono,
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.clickable(enabled = !busy) {
                                    controller.removeComposerAttachment(attachment.id)
                                },
                            )
                        }
                    }
                    if (controller.composerAttachments.size < 5) {
                        Box(
                            modifier = Modifier
                                .clip(MxCutSmall)
                                .background(colors.surface)
                                .border(1.dp, colors.borderStrong, MxCutSmall)
                                .clickable(enabled = !busy) { attachmentPicker.launch(arrayOf("*/*")) }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                        ) {
                            Text(
                                if (controller.composerUploading) "UPLOADING…" else "+ ATTACH FILE",
                                color = colors.text,
                                fontFamily = MxMono,
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.5.sp,
                            )
                        }
                    }
                }
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(cardShape)
                        .background(colors.surface)
                        .border(1.5.dp, colors.borderStrong, cardShape),
                ) {
                    ComposeLine(
                        label = "To",
                        value = to,
                        onValueChange = {
                            to = it
                            contactTarget = "to"
                            controller.searchContactsAsync(it.split(',').last().trim())
                        },
                        placeholder = "name@example.com",
                        enabled = !controller.sending,
                        keyboardType = KeyboardType.Email,
                    )
                    if (contactTarget == "to" && controller.contactSuggestions.isNotEmpty()) {
                        ContactSuggestions(controller) { contact ->
                            to = replaceLastRecipient(to, contact)
                            controller.clearContactSuggestions()
                        }
                    }
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 62.dp))
                    ComposeLine(
                        label = "Cc",
                        value = cc,
                        onValueChange = {
                            cc = it
                            contactTarget = "cc"
                            controller.searchContactsAsync(it.split(',').last().trim())
                        },
                        placeholder = "Optional",
                        enabled = !controller.sending,
                        keyboardType = KeyboardType.Email,
                    )
                    if (contactTarget == "cc" && controller.contactSuggestions.isNotEmpty()) {
                        ContactSuggestions(controller) { contact ->
                            cc = replaceLastRecipient(cc, contact)
                            controller.clearContactSuggestions()
                        }
                    }
                    HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 62.dp))
                    ComposeLine(
                        label = "Subject",
                        value = subject,
                        onValueChange = { subject = it },
                        placeholder = "Subject",
                        enabled = !controller.sending,
                        keyboardType = KeyboardType.Text,
                    )
                    HorizontalDivider(color = colors.border)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                    ) {
                        BasicTextField(
                            value = text,
                            onValueChange = { text = it },
                            enabled = !controller.sending,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 260.dp),
                            textStyle = TextStyle(
                                color = colors.text,
                                fontSize = 15.sp,
                                lineHeight = 23.sp,
                            ),
                            cursorBrush = SolidColor(colors.accentStrong),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                            decorationBox = { inner ->
                                Box {
                                    if (text.isEmpty()) {
                                        Text(
                                            "Write your message…",
                                            color = colors.textSubtle.copy(alpha = 0.65f),
                                            fontSize = 15.sp,
                                        )
                                    }
                                    inner()
                                }
                            },
                        )
                    }
                }

                val message = controller.error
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

                Spacer(Modifier.height(14.dp))
                Text(
                    if (initial.draftMessageId != null) {
                        "Closing saves changes to this draft in Zoho Drafts."
                    } else {
                        "Closing saves this message as a draft in Zoho Drafts."
                    },
                    color = colors.textSubtle,
                    fontFamily = MxMono,
                    fontSize = 9.sp,
                    lineHeight = 14.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun ContactSuggestions(
    controller: MailXController,
    onPick: (dev.xeroneon.mailx.data.ContactDto) -> Unit,
) {
    val colors = LocalMx.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .clip(MxCutSmall)
            .background(colors.surface)
            .border(1.dp, colors.borderStrong, MxCutSmall),
    ) {
        controller.contactSuggestions.forEachIndexed { index, contact ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onPick(contact) }
                    .padding(horizontal = 12.dp, vertical = 9.dp),
            ) {
                Text(
                    contact.name.ifBlank { contact.email },
                    color = colors.text,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                )
                if (contact.name.isNotBlank()) {
                    Text(contact.email, color = colors.textSubtle, fontSize = 11.5.sp)
                }
            }
            if (index < controller.contactSuggestions.lastIndex) {
                HorizontalDivider(color = colors.border)
            }
        }
    }
}

private fun replaceLastRecipient(current: String, contact: dev.xeroneon.mailx.data.ContactDto): String {
    val parts = current.split(',').toMutableList()
    val value = if (contact.name.isNotBlank()) "${contact.name} <${contact.email}>" else contact.email
    if (parts.isEmpty()) parts.add(value) else parts[parts.size - 1] = value
    return parts.joinToString(", ")
}

@Composable
private fun ComposeLine(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    enabled: Boolean,
    keyboardType: KeyboardType,
) {
    val colors = LocalMx.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label.uppercase(),
            color = colors.textSubtle,
            fontFamily = MxMono,
            fontSize = 9.5.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.8.sp,
            modifier = Modifier.width(52.dp),
        )
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            enabled = enabled,
            modifier = Modifier.weight(1f),
            singleLine = true,
            textStyle = TextStyle(
                color = colors.text,
                fontSize = 14.5.sp,
                lineHeight = 20.sp,
            ),
            cursorBrush = SolidColor(colors.accentStrong),
            keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = ImeAction.Next),
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty()) {
                        Text(
                            placeholder,
                            color = colors.textSubtle.copy(alpha = 0.65f),
                            fontSize = 14.5.sp,
                        )
                    }
                    inner()
                }
            },
        )
    }
}