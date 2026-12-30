package dev.xeroneon.mailx.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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
import android.os.Build
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.theme.LocalMx
import dev.xeroneon.mailx.ui.theme.MxCut
import dev.xeroneon.mailx.ui.theme.MxCutSmall
import dev.xeroneon.mailx.ui.theme.MxDisplay
import dev.xeroneon.mailx.ui.theme.MxInk
import dev.xeroneon.mailx.ui.theme.MxLime
import dev.xeroneon.mailx.ui.theme.MxMono

/**
 * Native Android settings screen: account info, UnifiedPush notification state
 * / diagnostics, quiet hours (server-side), test push, distributor picker.
 */
@Composable
fun SettingsScreen(controller: MailXController) {
    val colors = LocalMx.current
    val context = LocalContext.current
    val settings = controller.pushSettings
    var quietStart by remember { mutableStateOf("") }
    var quietEnd by remember { mutableStateOf("") }
    LaunchedEffect(settings) {
        settings?.let {
            quietStart = it.quietStart
            quietEnd = it.quietEnd
        }
    }
    LaunchedEffect(Unit) { controller.refreshPushSettingsAsync() }
    BackHandler(enabled = true) { controller.closeSettings() }

    val timePattern = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
    val quietValid = timePattern.matches(quietStart) && timePattern.matches(quietEnd)
    val quietChanged = settings != null &&
        (quietStart != settings.quietStart || quietEnd != settings.quietEnd)
    var signature by remember { mutableStateOf("") }
    var themeChoice by remember { mutableStateOf(controller.themePreference) }
    var templateName by remember { mutableStateOf("") }
    var templateSubject by remember { mutableStateOf("") }
    var templateBody by remember { mutableStateOf("") }
    var editingTemplateId by remember { mutableStateOf<String?>(null) }
    var tokenName by remember { mutableStateOf("") }
    var tokenScope by remember { mutableStateOf("full") }
    var tokenExpiryDays by remember { mutableStateOf<Int?>(null) }
    val importPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            val text = runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
            }.getOrNull()
            if (text.isNullOrBlank()) {
                controller.postSettingsNotice("Could not read that JSON file.")
            } else {
                controller.importDataJsonAsync(text)
            }
        }
    }
    LaunchedEffect(controller.userSettings) {
        controller.userSettings?.let {
            signature = it.signature
            themeChoice = it.theme
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { controller.closeSettings() }) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back to mail",
                    tint = colors.text,
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    "SETTINGS",
                    color = colors.text,
                    fontFamily = MxDisplay,
                    fontSize = 28.sp,
                    lineHeight = 30.sp,
                    letterSpacing = 0.4.sp,
                )
                Text(
                    (controller.account?.email ?: "MailX").uppercase(),
                    color = colors.textSubtle,
                    fontFamily = MxMono,
                    fontSize = 8.5.sp,
                    letterSpacing = 0.6.sp,
                    maxLines = 1,
                )
            }
            if (controller.pushLoading) {
                Text(
                    "WORKING…",
                    color = colors.textMuted,
                    fontFamily = MxMono,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Box(Modifier.fillMaxWidth().height(1.5.dp).background(colors.borderStrong))

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            controller.error?.let { err ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MxCutSmall)
                        .background(colors.dangerSoft)
                        .border(1.dp, colors.danger, MxCutSmall)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(err, color = colors.danger, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Text(
                        "Dismiss",
                        color = colors.danger,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clickable { controller.clearError() }
                            .padding(start = 10.dp),
                    )
                }
            }

            SettingsCard(title = "Account") {
                val account = controller.account
                if (controller.accounts.size > 1) {
                    controller.accounts.forEach { item ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    item.displayName.ifBlank { item.email },
                                    color = colors.text,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(item.email, color = colors.textMuted, fontSize = 11.5.sp)
                            }
                            if (item.id == account?.id) {
                                Text("Active", color = colors.accentStrong, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                            } else {
                                SettingsPill(label = "Use", onClick = { controller.selectAccountAsync(item.id) })
                            }
                        }
                    }
                } else if (account != null) {
                    Text(
                        account.displayName.ifBlank { account.email },
                        color = colors.text,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(account.email, color = colors.textMuted, fontSize = 12.5.sp)
                } else {
                    Text(
                        controller.me?.user?.email ?: "Signed in",
                        color = colors.text,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text("Server · ${controller.origin}", color = colors.textSubtle, fontSize = 11.5.sp)
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPill(
                        label = "Add Zoho account",
                        onClick = { controller.startAddAccount() },
                    )
                    SettingsPill(
                        label = if (controller.busy) "Signing out…" else "Sign out",
                        enabled = !controller.busy,
                        onClick = { controller.signOutAsync() },
                    )
                }
            }

            SettingsCard(title = "Appearance & signature") {
                Text(
                    "APPEARANCE",
                    color = colors.textSubtle,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.1.sp,
                )
                Text(
                    "System follows this device's light/dark mode. Paper is light; Carbon is dark.",
                    color = colors.textSubtle,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "system" to "System",
                        "light" to "Paper",
                        "dark" to "Carbon",
                    ).forEach { (value, label) ->
                        SettingsPill(
                            label = label,
                            primary = themeChoice == value,
                            enabled = !controller.settingsLoading,
                            onClick = {
                                themeChoice = value
                                controller.previewTheme(value)
                            },
                        )
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("MATERIAL YOU ACCENT", color = colors.textSubtle, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.1.sp)
                            Text(
                                "Use the wallpaper colour for the lime accent; paper and ink stay Paper Signal.",
                                color = colors.textSubtle, fontSize = 11.sp, lineHeight = 16.sp,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        SettingsPill(
                            label = if (controller.dynamicAccent) "On" else "Off",
                            primary = controller.dynamicAccent,
                            onClick = { controller.updateDynamicAccent(!controller.dynamicAccent) },
                        )
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    "EMAIL SIGNATURE",
                    color = colors.textSubtle,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.1.sp,
                )
                Text(
                    "Added to the top of new messages, replies and forwards.",
                    color = colors.textSubtle,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                )
                BasicTextField(
                    value = signature,
                    onValueChange = { if (it.length <= 10_000) signature = it },
                    enabled = !controller.settingsLoading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MxCutSmall)
                        .background(colors.surface)
                        .border(1.dp, colors.borderStrong, MxCutSmall)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    textStyle = TextStyle(color = colors.text, fontSize = 13.sp, lineHeight = 19.sp),
                    cursorBrush = SolidColor(colors.accent),
                    decorationBox = { inner ->
                        Box {
                            if (signature.isEmpty()) {
                                Text(
                                    "— Sent from MailX",
                                    color = colors.textSubtle.copy(alpha = 0.6f),
                                    fontSize = 13.sp,
                                )
                            }
                            inner()
                        }
                    },
                )
                Spacer(Modifier.height(8.dp))
                SettingsPill(
                    label = if (controller.settingsLoading) "Saving…" else "Save appearance & signature",
                    primary = true,
                    enabled = !controller.settingsLoading,
                    onClick = { controller.saveUserSettingsAsync(signature, themeChoice) },
                )
                controller.settingsNotice?.let { notice ->
                    Text(notice, color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }

            SettingsCard(title = "Templates") {
                if (controller.templates.isEmpty()) {
                    Text("No templates yet — save one for recurring replies.", color = colors.textSubtle, fontSize = 11.5.sp)
                } else {
                    controller.templates.forEach { template ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(template.name, color = colors.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                if (template.subject.isNotBlank()) {
                                    Text(template.subject, color = colors.textSubtle, fontSize = 11.sp)
                                }
                            }
                            SettingsPill(
                                label = "Edit",
                                enabled = !controller.m6Loading,
                                onClick = {
                                    editingTemplateId = template.id
                                    templateName = template.name
                                    templateSubject = template.subject
                                    templateBody = template.body
                                },
                            )
                            Spacer(Modifier.width(6.dp))
                            SettingsPill(
                                label = "Delete",
                                enabled = !controller.m6Loading,
                                onClick = {
                                    if (editingTemplateId == template.id) {
                                        editingTemplateId = null
                                        templateName = ""
                                        templateSubject = ""
                                        templateBody = ""
                                    }
                                    controller.deleteTemplateAsync(template.id)
                                },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                SettingsInputField(
                    label = "Name",
                    value = templateName,
                    onChange = { templateName = it },
                    enabled = !controller.m6Loading,
                )
                SettingsInputField(
                    label = "Subject (optional)",
                    value = templateSubject,
                    onChange = { templateSubject = it },
                    enabled = !controller.m6Loading,
                )
                SettingsInputField(
                    label = "Body",
                    value = templateBody,
                    onChange = { templateBody = it },
                    enabled = !controller.m6Loading,
                    singleLine = false,
                )
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPill(
                        label = if (editingTemplateId != null) "Update template" else "Save template",
                        primary = templateName.isNotBlank(),
                        enabled = !controller.m6Loading && templateName.isNotBlank(),
                        onClick = {
                            controller.createTemplateAsync(
                                templateName,
                                templateSubject,
                                templateBody,
                                editingTemplateId,
                            )
                            templateName = ""
                            templateSubject = ""
                            templateBody = ""
                            editingTemplateId = null
                        },
                    )
                    if (editingTemplateId != null) {
                        SettingsPill(
                            label = "Cancel edit",
                            enabled = !controller.m6Loading,
                            onClick = {
                                editingTemplateId = null
                                templateName = ""
                                templateSubject = ""
                                templateBody = ""
                            },
                        )
                    }
                }
            }

            SettingsCard(title = "API tokens") {
                Text(
                    "Bearer tokens for scripts and CLI access. Full-access tokens inherit mailbox write access; prefer read-only + an expiry for scripts.",
                    color = colors.textSubtle,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                )
                val activeTokens = controller.tokens.filter { it.revokedAt == null }
                if (activeTokens.isEmpty()) {
                    Text("No active API tokens.", color = colors.textSubtle, fontSize = 11.5.sp)
                } else {
                    activeTokens.forEach { token ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(token.name, color = colors.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                Text(
                                    "${token.prefix}… · ${if (token.scope == "read_only") "read-only" else "full access"} · " +
                                        (token.expiresAt?.let { "expires ${it.take(10)}" } ?: "no expiry") +
                                        if (token.lastUsedAt == null) " · never used" else " · used",
                                    color = colors.textSubtle,
                                    fontSize = 11.sp,
                                )
                            }
                            SettingsPill(
                                label = "Revoke",
                                enabled = !controller.m6Loading,
                                onClick = { controller.revokeTokenAsync(token.id) },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    SettingsPill(
                        label = "Full access",
                        primary = tokenScope == "full",
                        enabled = !controller.m6Loading,
                        onClick = { tokenScope = "full" },
                    )
                    SettingsPill(
                        label = "Read-only",
                        primary = tokenScope == "read_only",
                        enabled = !controller.m6Loading,
                        onClick = { tokenScope = "read_only" },
                    )
                }
                Spacer(Modifier.height(5.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    SettingsPill(
                        label = "No expiry",
                        primary = tokenExpiryDays == null,
                        enabled = !controller.m6Loading,
                        onClick = { tokenExpiryDays = null },
                    )
                    SettingsPill(
                        label = "30d",
                        primary = tokenExpiryDays == 30,
                        enabled = !controller.m6Loading,
                        onClick = { tokenExpiryDays = 30 },
                    )
                    SettingsPill(
                        label = "90d",
                        primary = tokenExpiryDays == 90,
                        enabled = !controller.m6Loading,
                        onClick = { tokenExpiryDays = 90 },
                    )
                    SettingsPill(
                        label = "1y",
                        primary = tokenExpiryDays == 365,
                        enabled = !controller.m6Loading,
                        onClick = { tokenExpiryDays = 365 },
                    )
                }
                Spacer(Modifier.height(5.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(modifier = Modifier.weight(1f)) {
                        SettingsInputField(
                            label = "Token name",
                            value = tokenName,
                            onChange = { tokenName = it },
                            enabled = !controller.m6Loading,
                        )
                    }
                    SettingsPill(
                        label = "Create token",
                        primary = tokenName.isNotBlank(),
                        enabled = !controller.m6Loading && tokenName.isNotBlank(),
                        onClick = {
                            controller.createTokenAsync(tokenName, tokenScope, tokenExpiryDays)
                            tokenName = ""
                        },
                    )
                }
                controller.newPlainToken?.let { plain ->
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "Copy this token now — it will not be shown again:",
                        color = colors.textMuted,
                        fontSize = 11.sp,
                    )
                    Text(
                        plain,
                        color = colors.text,
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.surfaceRaised)
                            .border(1.dp, colors.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                    Spacer(Modifier.height(4.dp))
                    SettingsPill(
                        label = "Copy token",
                        onClick = {
                            val cm = context.getSystemService(ClipboardManager::class.java)
                            cm?.setPrimaryClip(ClipData.newPlainText("MailX API token", plain))
                            controller.postSettingsNotice("Token copied to clipboard.")
                        },
                    )
                }
            }

            SettingsCard(title = "Signed-in sessions") {
                Text(
                    "Browsers and Android devices with an active MailX session. Revoke any you do not recognize; this device signs out from Sign out.",
                    color = colors.textSubtle,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                )
                if (controller.sessions.isEmpty()) {
                    Text("No active sessions.", color = colors.textSubtle, fontSize = 11.5.sp)
                } else {
                    controller.sessions.forEach { session ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    (if (session.kind == "device") session.deviceName ?: "Android device" else "Browser session") +
                                        if (session.current) " · current" else "",
                                    color = colors.text,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    "Last used ${session.lastUsedAt.take(10)} · expires ${session.expiresAt.take(10)}",
                                    color = colors.textSubtle,
                                    fontSize = 11.sp,
                                )
                            }
                            if (!session.current) {
                                SettingsPill(
                                    label = "Sign out",
                                    enabled = !controller.m6Loading,
                                    onClick = { controller.revokeSessionAsync(session.id) },
                                )
                            }
                        }
                    }
                }
            }

            SettingsCard(title = "Data") {
                Text(
                    "Export/import includes settings and templates only — never mailbox passwords, sessions or API tokens.",
                    color = colors.textSubtle,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPill(
                        label = "Export data (share JSON)",
                        enabled = true,
                        onClick = { controller.exportDataAsync(context) },
                    )
                    SettingsPill(
                        label = "Import JSON",
                        enabled = true,
                        onClick = { importPicker.launch(arrayOf("application/json", "text/plain", "*/*")) },
                    )
                }
            }

            SettingsCard(title = "Notifications") {
                StatusRow("Push status", controller.pushStatus)
                StatusRow(
                    "Distributor",
                    controller.pushDistributor
                        ?: if (controller.pushDistributors.isEmpty()) {
                            "None installed — install ntfy (with UnifiedPush distributor support)"
                        } else {
                            "None selected · installed: ${controller.pushDistributors.joinToString()}"
                        },
                )
                StatusRow(
                    "UnifiedPush endpoint",
                    controller.pushEndpoint ?: "Not assigned yet — choose a distributor or reconnect below",
                )
                StatusRow(
                    "Linked devices on server",
                    settings?.let { "${it.endpointCount} endpoint${if (it.endpointCount == 1) "" else "s"}" } ?: "Loading…",
                )
                StatusRow(
                    "New-mail push",
                    settings?.let { if (it.enabled) "On" else "Off" } ?: "Loading…",
                )
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPill(
                        label = "Reconnect push",
                        primary = true,
                        enabled = !controller.pushLoading,
                        onClick = { controller.reconnectPush(context) },
                    )
                    SettingsPill(
                        label = if (controller.pushLoading) "Refresh" else "Refresh",
                        enabled = !controller.pushLoading,
                        onClick = { controller.refreshPushSettingsAsync() },
                    )
                }
                Spacer(Modifier.height(2.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SettingsPill(
                        label = "Choose distributor",
                        enabled = !controller.pushLoading,
                        onClick = { controller.pickPushDistributor(context) },
                    )
                    SettingsPill(
                        label = "Send test",
                        enabled = !controller.pushLoading && (settings?.endpointCount ?: 0) > 0,
                        onClick = { controller.sendTestPushAsync() },
                    )
                }
                if (settings != null) {
                    Spacer(Modifier.height(6.dp))
                    SettingsPill(
                        label = if (settings.enabled) "Turn notifications off" else "Turn notifications on",
                        enabled = !controller.pushLoading,
                        onClick = { controller.savePushSettingsAsync(enabled = !settings.enabled) },
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "QUIET HOURS",
                        color = colors.textSubtle,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.1.sp,
                    )
                    Text(
                        "Evaluated on the server in ${settings.timezone}; windows may wrap midnight (22:00 → 07:00).",
                        color = colors.textSubtle,
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        QuietField(
                            label = "Start",
                            value = quietStart,
                            enabled = !controller.pushLoading,
                            onChange = { quietStart = it },
                            modifier = Modifier.weight(1f),
                        )
                        QuietField(
                            label = "End",
                            value = quietEnd,
                            enabled = !controller.pushLoading,
                            onChange = { quietEnd = it },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    SettingsPill(
                        label = "Save quiet hours",
                        primary = quietValid && quietChanged,
                        enabled = !controller.pushLoading && quietValid && quietChanged,
                        onClick = { controller.savePushSettingsAsync(quietStart = quietStart, quietEnd = quietEnd) },
                    )
                }
                controller.pushNotice?.let { notice ->
                    Spacer(Modifier.height(6.dp))
                    Text(notice, color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }

            SettingsCard(title = "Make push work") {
                Text(
                    "1. Install the ntfy app and set its server to https://ntfy.xeroneon.dev (or LAN http://192.168.1.111:2586).\n" +
                        "2. Allow notifications for MailX and ntfy.\n" +
                        "3. Tap “Choose distributor”, pick ntfy, then tap “Reconnect push”.\n" +
                        "4. Linked devices on server should become 1; tap “Send test”.",
                    color = colors.textMuted,
                    fontSize = 12.sp,
                    lineHeight = 18.sp,
                )
                Text(
                    "Only new, unseen INBOX mail arriving after a sync triggers a push; mail you send to yourself is skipped.",
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                    lineHeight = 17.sp,
                )
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    val colors = LocalMx.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MxCut)
            .background(colors.surface)
            .border(1.5.dp, colors.borderStrong, MxCut),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MxInk)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                title.uppercase(),
                color = MxLime,
                fontFamily = MxMono,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.3.sp,
            )
            Spacer(Modifier.weight(1f))
            Box(Modifier.size(7.dp).background(MxLime))
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            content()
        }
    }
}

@Composable
private fun StatusRow(label: String, value: String) {
    val colors = LocalMx.current
    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(
            label.uppercase(),
            color = colors.textSubtle,
            fontFamily = MxMono,
            fontSize = 8.5.sp,
            letterSpacing = 0.6.sp,
        )
        Text(value, color = colors.text, fontSize = 12.5.sp, lineHeight = 17.sp)
    }
}

@Composable
private fun SettingsPill(
    label: String,
    primary: Boolean = false,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val colors = LocalMx.current
    val shape = MxCutSmall
    Box(
        modifier = Modifier
            .clip(shape)
            .background(if (primary) MxLime else colors.surface)
            .border(1.dp, if (enabled) colors.borderStrong else colors.border, shape)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 9.dp),
    ) {
        Text(
            label.uppercase(),
            color = when {
                !enabled -> colors.textSubtle.copy(alpha = 0.55f)
                primary -> MxInk
                else -> colors.text
            },
            fontFamily = MxMono,
            fontSize = 9.5.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.5.sp,
        )
    }
}

@Composable
private fun SettingsInputField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    enabled: Boolean,
    singleLine: Boolean = true,
) {
    val colors = LocalMx.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            label.uppercase(),
            color = colors.textSubtle,
            fontFamily = MxMono,
            fontSize = 8.5.sp,
            letterSpacing = 0.6.sp,
        )
        BasicTextField(
            value = value,
            onValueChange = { if (it.length <= 20_000) onChange(it) },
            enabled = enabled,
            singleLine = singleLine,
            modifier = Modifier
                .fillMaxWidth()
                .clip(MxCutSmall)
                .background(colors.surface)
                .border(1.dp, colors.borderStrong, MxCutSmall)
                .padding(horizontal = 10.dp, vertical = 9.dp),
            textStyle = TextStyle(color = colors.text, fontSize = 13.sp, lineHeight = 18.sp),
            cursorBrush = SolidColor(colors.accent),
        )
    }
}

@Composable
private fun QuietField(
    label: String,
    value: String,
    enabled: Boolean,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalMx.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            label.uppercase(),
            color = colors.textSubtle,
            fontFamily = MxMono,
            fontSize = 8.5.sp,
            letterSpacing = 0.6.sp,
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MxCutSmall)
                .background(colors.surface)
                .border(1.dp, colors.borderStrong, MxCutSmall)
                .padding(horizontal = 10.dp, vertical = 9.dp),
        ) {
            BasicTextField(
                value = value,
                onValueChange = { if (it.length <= 5) onChange(it) },
                enabled = enabled,
                singleLine = true,
                textStyle = TextStyle(color = colors.text, fontSize = 13.sp, fontFamily = MxMono),
                cursorBrush = SolidColor(colors.accent),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
