package dev.xeroneon.mailx.ui.screens

import android.text.Html
import android.text.method.LinkMovementMethod
import android.util.TypedValue
import android.widget.TextView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import dev.xeroneon.mailx.data.FolderDto
import dev.xeroneon.mailx.data.MessageDetailDto
import dev.xeroneon.mailx.data.MessageSummaryDto
import dev.xeroneon.mailx.domain.MailRules
import dev.xeroneon.mailx.ui.MailXController
import dev.xeroneon.mailx.ui.components.LogoMark
import dev.xeroneon.mailx.ui.theme.LocalMx
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

@Composable
fun MailScreen(controller: MailXController) {
    val colors = LocalMx.current
    val scope = rememberCoroutineScope()
    val drawerState = rememberDrawerState(DrawerValue.Closed)
    BackHandler(enabled = drawerState.isOpen) {
        scope.launch { drawerState.close() }
    }
    BackHandler(enabled = controller.selectedMessage != null) {
        controller.closeMessage()
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.width(300.dp),
                drawerContainerColor = colors.surface,
                drawerShape = RoundedCornerShape(topEnd = 22.dp, bottomEnd = 22.dp),
            ) {
                MailDrawer(controller, onClose = { scope.launch { drawerState.close() } })
            }
        },
    ) {
        val detail = controller.selectedMessage
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.bg)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            if (detail == null) {
                MailTopBar(
                    controller = controller,
                    onMenu = { scope.launch { drawerState.open() } },
                    scope = scope,
                )
            }
            if (controller.openingMessage) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth(),
                    color = colors.accentStrong,
                    trackColor = colors.surface,
                )
            }
            val err = controller.error
            if (err != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 6.dp, top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        err,
                        color = colors.danger,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { controller.clearError() }) {
                        Text("Dismiss", color = colors.textMuted, fontSize = 12.sp)
                    }
                }
            }
            controller.sentNotice?.let { notice ->
                Text(
                    notice,
                    color = colors.accentStrong,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
                )
            }
            Box(modifier = Modifier.fillMaxSize()) {
                if (detail != null) {
                    val isDraft =
                        controller.folders.firstOrNull { it.id == controller.selectedFolderId }?.role == "drafts"
                    ReaderView(
                        detail = detail,
                        thread = controller.thread,
                        isDraft = isDraft,
                        folderName = controller.currentFolder?.name ?: "Message",
                        onBack = { controller.closeMessage() },
                        onReply = { mode -> controller.openReply(mode) },
                        onEditDraft = { controller.editDraft() },
                        onOpenMessage = { id -> controller.openMessageAsync(id) },
                    )
                } else {
                    MessageList(controller, scope)
                }
            }
        }
    }
}

@Composable
private fun MailTopBar(controller: MailXController, onMenu: () -> Unit, scope: CoroutineScope) {
    val colors = LocalMx.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 4.dp, end = 6.dp, top = 4.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onMenu) {
            Icon(Icons.Filled.Menu, contentDescription = "Folders", tint = colors.text)
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                controller.currentFolder?.name ?: "Mail",
                color = colors.text,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${controller.messagesTotal} messages",
                color = colors.textSubtle,
                fontSize = 11.sp,
            )
        }
        TextButton(onClick = { controller.openCompose() }) {
            Text(
                "Compose",
                color = colors.accentStrong,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp,
            )
        }
        TextButton(
            onClick = { controller.refreshAsync() },
            enabled = !controller.refreshing,
        ) {
            Text(
                if (controller.refreshing) "Syncing…" else "Sync",
                color = colors.accentStrong,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp,
            )
        }
    }
}

@Composable
private fun MailDrawer(controller: MailXController, onClose: () -> Unit) {
    val colors = LocalMx.current
    val scope = rememberCoroutineScope()
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(top = 18.dp, bottom = 14.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LogoMark(size = 30.dp)
            Spacer(Modifier.width(10.dp))
            Column {
                Text("MailX", color = colors.text, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Text(
                    controller.account?.email ?: "",
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.height(14.dp))
        HorizontalDivider(color = colors.border)
        Spacer(Modifier.height(8.dp))

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
        ) {
            controller.folders.forEach { folder ->
                DrawerFolderRow(
                    folder = folder,
                    active = folder.id == controller.selectedFolderId,
                    onClick = {
                        controller.selectFolderAsync(folder.id)
                        onClose()
                    },
                )
            }
            if (controller.folders.isEmpty()) {
                Text(
                    "Syncing folders from Zoho…",
                    color = colors.textSubtle,
                    fontSize = 12.5.sp,
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 12.dp),
                )
            }
        }

        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(
                onClick = { controller.refreshAsync() },
                enabled = !controller.refreshing,
            ) {
                Text(
                    if (controller.refreshing) "Syncing…" else "Sync now",
                    color = colors.accentStrong,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { controller.signOutAsync() }, enabled = !controller.busy) {
                Text(
                    if (controller.busy) "Signing out…" else "Sign out",
                    color = colors.textMuted,
                    fontSize = 12.5.sp,
                )
            }
        }
    }
}

@Composable
private fun DrawerFolderRow(folder: FolderDto, active: Boolean, onClick: () -> Unit) {
    val colors = LocalMx.current
    val badge = MailRules.folderBadge(folder.unreadCount, folder.totalCount)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 1.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) colors.accentSoft else colors.surface)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            folder.name,
            color = if (active) colors.text else colors.textMuted,
            fontSize = 13.5.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
            modifier = Modifier.weight(1f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (badge.isNotEmpty()) {
            Text(
                badge,
                color = if (folder.unreadCount > 0) colors.accentStrong else colors.textSubtle,
                fontSize = 11.5.sp,
                fontWeight = if (folder.unreadCount > 0) FontWeight.Bold else FontWeight.Normal,
            )
        }
    }
}

@Composable
private fun MessageList(controller: MailXController, scope: CoroutineScope) {
    val colors = LocalMx.current
    if (controller.messages.isEmpty()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(32.dp),
            verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                if (controller.refreshing) "Syncing from Zoho…" else "No messages in this folder yet",
                color = colors.text,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                "Tap Sync to pull the latest mail from your MailX server.",
                color = colors.textMuted,
                fontSize = 12.5.sp,
            )
        }
        return
    }
    LazyColumn(modifier = Modifier.fillMaxSize()) {
        items(controller.messages, key = { it.id }) { message ->
            MessageRow(
                message = message,
                onClick = { controller.openMessageAsync(message.id) },
            )
            HorizontalDivider(color = colors.border)
        }
    }
}

@Composable
private fun MessageRow(message: MessageSummaryDto, onClick: () -> Unit) {
    val colors = LocalMx.current
    val dateLabel = MailRules.formatShortDate(MailRules.parseIsoMs(message.date))
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (!message.seen) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(colors.accentStrong),
                )
                Spacer(Modifier.width(6.dp))
            }
            Text(
                MailRules.senderLabel(message.from),
                color = if (message.seen) colors.textMuted else colors.text,
                fontSize = 13.sp,
                fontWeight = if (message.seen) FontWeight.Medium else FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(dateLabel, color = colors.textSubtle, fontSize = 11.sp)
        }
        Text(
            message.subject.ifBlank { "(no subject)" },
            color = if (message.seen) colors.textMuted else colors.text,
            fontSize = 13.sp,
            fontWeight = if (message.seen) FontWeight.Normal else FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
        if (message.snippet.isNotBlank()) {
            Text(
                message.snippet,
                color = colors.textSubtle,
                fontSize = 12.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
        if (message.hasAttachments) {
            Text(
                "📎 attachment",
                color = colors.textSubtle,
                fontSize = 11.sp,
                modifier = Modifier.padding(top = 3.dp),
            )
        }
    }
}

@Composable
private fun ReaderView(
    detail: MessageDetailDto,
    thread: List<MessageSummaryDto>,
    isDraft: Boolean,
    folderName: String,
    onBack: () -> Unit,
    onReply: (String) -> Unit,
    onEditDraft: () -> Unit,
    onOpenMessage: (String) -> Unit,
) {
    val colors = LocalMx.current
    val dateMs = MailRules.parseIsoMs(detail.date)
    val sender = detail.from.firstOrNull()
    val senderName = MailRules.senderLabel(detail.from)
    val senderEmail = sender?.email.orEmpty()
    val avatarText = MailRules.initials(
        senderName,
        fallback = senderEmail.take(1).uppercase().ifBlank { "?" },
    )
    val cardShape = RoundedCornerShape(18.dp)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 6.dp, end = 16.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back",
                    tint = colors.text,
                )
            }
            Text(
                if (isDraft) "Draft" else folderName,
                color = colors.textMuted,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
        ) {
            Spacer(Modifier.height(4.dp))
            Text(
                detail.subject.ifBlank { "(no subject)" },
                color = colors.text,
                fontSize = 25.sp,
                fontWeight = FontWeight.Bold,
                lineHeight = 32.sp,
                letterSpacing = (-0.3).sp,
            )

            Spacer(Modifier.height(14.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (isDraft) {
                    ReaderChip(label = "Edit draft", primary = true, onClick = onEditDraft)
                }
                ReaderChip(label = "Reply", primary = true, onClick = { onReply("reply") })
                ReaderChip(label = "Reply all", onClick = { onReply("replyAll") })
                ReaderChip(label = "Forward", onClick = { onReply("forward") })
            }

            if (thread.size > 1) {
                Spacer(Modifier.height(16.dp))
                ConversationCard(
                    items = thread,
                    currentId = detail.id,
                    onOpenMessage = onOpenMessage,
                )
            }

            Spacer(Modifier.height(16.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(colors.surface)
                    .border(1.dp, colors.border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(colors.accentSoft),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            avatarText,
                            color = colors.accentStrong,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            senderName,
                            color = colors.text,
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (senderEmail.isNotBlank()) {
                            Text(
                                senderEmail,
                                color = colors.textSubtle,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        MailRules.formatShortDate(dateMs),
                        color = colors.textMuted,
                        fontSize = 11.5.sp,
                    )
                }
                Spacer(Modifier.height(11.dp))
                HorizontalDivider(color = colors.border)
                Spacer(Modifier.height(11.dp))
                Text(
                    "To: ${MailRules.addressLine(detail.to, unknown = "(no recipients)")}",
                    color = colors.textMuted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (detail.cc.isNotEmpty()) {
                    Text(
                        "Cc: ${MailRules.addressLine(detail.cc)}",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
                Text(
                    MailRules.formatFullDate(dateMs),
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }

            if (detail.attachments.isNotEmpty()) {
                Spacer(Modifier.height(18.dp))
                SectionLabel("ATTACHMENTS")
                Spacer(Modifier.height(8.dp))
                detail.attachments.forEach { att ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 6.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(colors.surfaceRaised)
                            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("📎", fontSize = 15.sp)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            att.filename,
                            color = colors.text,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(cardShape)
                    .background(colors.surface)
                    .border(1.dp, colors.border, cardShape)
                    .padding(horizontal = 16.dp, vertical = 18.dp),
            ) {
                val html = detail.bodyHtml
                if (!html.isNullOrBlank()) {
                    AndroidView(
                        modifier = Modifier.fillMaxWidth(),
                        factory = { ctx ->
                            TextView(ctx).apply {
                                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
                                setLineSpacing(0f, 1.25f)
                                setPadding(0, 0, 0, 0)
                                setBackgroundColor(android.graphics.Color.TRANSPARENT)
                                setMovementMethod(LinkMovementMethod.getInstance())
                                setTextIsSelectable(true)
                            }
                        },
                        update = { view ->
                            view.setTextColor(colors.text.toArgb())
                            view.setLinkTextColor(colors.accentStrong.toArgb())
                            view.text = Html.fromHtml(html, Html.FROM_HTML_MODE_LEGACY)
                        },
                    )
                } else {
                    Text(
                        detail.bodyText ?: "(No content)",
                        color = colors.text,
                        fontSize = 15.sp,
                        lineHeight = 23.sp,
                    )
                }
            }
            Spacer(Modifier.height(36.dp))
        }
    }
}

@Composable
private fun ReaderChip(label: String, primary: Boolean = false, onClick: () -> Unit) {
    val colors = LocalMx.current
    val shape = RoundedCornerShape(50)
    Box(
        modifier = Modifier
            .clip(shape)
            .background(if (primary) colors.accentSoft else colors.surfaceRaised)
            .border(
                1.dp,
                if (primary) colors.accent.copy(alpha = 0.35f) else colors.border,
                shape,
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Text(
            label,
            color = if (primary) colors.accentStrong else colors.textMuted,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun SectionLabel(text: String) {
    val colors = LocalMx.current
    Text(
        text,
        color = colors.textSubtle,
        fontSize = 10.5.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.1.sp,
    )
}

@Composable
private fun ConversationCard(
    items: List<MessageSummaryDto>,
    currentId: String,
    onOpenMessage: (String) -> Unit,
) {
    val colors = LocalMx.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.surface)
            .border(1.dp, colors.border, shape),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SectionLabel("CONVERSATION")
            Spacer(Modifier.weight(1f))
            Text(
                "${items.size} messages",
                color = colors.textSubtle,
                fontSize = 11.sp,
            )
        }
        HorizontalDivider(color = colors.border)
        items.forEach { item ->
            val current = item.id == currentId
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(if (current) colors.accentSoft else Color.Transparent)
                    .clickable(enabled = !current) { onOpenMessage(item.id) }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (current) colors.accentStrong else colors.borderStrong),
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        MailRules.senderLabel(item.from),
                        color = if (current) colors.text else colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = if (current) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        item.subject.ifBlank { "(no subject)" },
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 1.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    MailRules.formatShortDate(MailRules.parseIsoMs(item.date)),
                    color = colors.textSubtle,
                    fontSize = 10.5.sp,
                )
            }
        }
    }
}
