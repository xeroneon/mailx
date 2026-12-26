package dev.xeroneon.mailx.ui.screens

import android.text.Html
import android.util.TypedValue
import android.widget.TextView
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.bg)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            MailTopBar(
                controller = controller,
                onMenu = { scope.launch { drawerState.open() } },
                scope = scope,
            )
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
                val detail = controller.selectedMessage
                if (detail != null) {
                    val isDraft =
                        controller.folders.firstOrNull { it.id == controller.selectedFolderId }?.role == "drafts"
                    ReaderView(
                        detail = detail,
                        thread = controller.thread,
                        isDraft = isDraft,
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
    onBack: () -> Unit,
    onReply: (String) -> Unit,
    onEditDraft: () -> Unit,
    onOpenMessage: (String) -> Unit,
) {
    val colors = LocalMx.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        TextButton(onClick = onBack, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 4.dp)) {
            Text("← Back", color = colors.accentStrong, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
        Text(
            detail.subject.ifBlank { "(no subject)" },
            color = colors.text,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            lineHeight = 26.sp,
            modifier = Modifier.padding(top = 4.dp),
        )
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (isDraft) {
                TextButton(onClick = onEditDraft, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)) {
                    Text("Edit draft", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            TextButton(onClick = { onReply("reply") }, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)) {
                Text("Reply", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
            TextButton(onClick = { onReply("replyAll") }, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)) {
                Text("Reply all", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
            TextButton(onClick = { onReply("forward") }, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)) {
                Text("Forward", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        if (thread.size > 1) {
            Text(
                "${thread.size} in conversation",
                color = colors.textSubtle,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 6.dp),
            )
            thread.forEach { item ->
                val current = item.id == detail.id
                TextButton(
                    onClick = { if (!current) onOpenMessage(item.id) },
                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp),
                ) {
                    Text(
                        (if (current) "● " else "○ ") + MailRules.senderLabel(item.from) +
                            " — " + item.subject.ifBlank { "(no subject)" },
                        color = if (current) colors.text else colors.textMuted,
                        fontSize = 12.sp,
                        fontWeight = if (current) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                    )
                }
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(
            MailRules.senderLabel(detail.from),
            color = colors.text,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.5.sp,
        )
        Text(
            detail.from.firstOrNull()?.email.orEmpty(),
            color = colors.textSubtle,
            fontSize = 12.sp,
        )
        Text(
            "To: ${MailRules.addressLine(detail.to)}",
            color = colors.textSubtle,
            fontSize = 12.sp,
            modifier = Modifier.padding(top = 4.dp),
        )
        Text(
            MailRules.formatFullDate(MailRules.parseIsoMs(detail.date)),
            color = colors.textSubtle,
            fontSize = 12.sp,
            modifier = Modifier.padding(top = 2.dp),
        )
        if (detail.attachments.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            detail.attachments.forEach { att ->
                Text("📎 ${att.filename}", color = colors.textMuted, fontSize = 12.5.sp)
            }
        }
        Spacer(Modifier.height(14.dp))
        val html = detail.bodyHtml
        if (!html.isNullOrBlank()) {
            AndroidView(
                modifier = Modifier.fillMaxWidth(),
                factory = { ctx ->
                    TextView(ctx).apply {
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                        setLineSpacing(0f, 1.15f)
                    }
                },
                update = { view ->
                    view.setTextColor(colors.text.toArgb())
                    view.text = Html.fromHtml(html, Html.FROM_HTML_MODE_LEGACY)
                },
            )
        } else {
            Text(
                detail.bodyText ?: "(No content)",
                color = colors.text,
                fontSize = 14.5.sp,
                lineHeight = 22.sp,
            )
        }
        Spacer(Modifier.height(28.dp))
    }
}
