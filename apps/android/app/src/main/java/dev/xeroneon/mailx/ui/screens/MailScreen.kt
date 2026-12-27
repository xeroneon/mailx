package dev.xeroneon.mailx.ui.screens

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.Html
import android.text.method.LinkMovementMethod
import android.util.TypedValue
import android.widget.TextView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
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
import dev.xeroneon.mailx.ui.components.MxAvatar
import dev.xeroneon.mailx.ui.theme.LocalMx
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import java.util.Calendar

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
    BackHandler(enabled = controller.selectedIds.isNotEmpty()) {
        controller.clearSelection()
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
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .height(1.dp)
                        .background(colors.border),
                )
                MailSearchBar(controller)
                if (controller.selectedIds.isNotEmpty()) {
                    SelectionBar(controller)
                }
            }
            if (controller.openingMessage || controller.refreshing || controller.searching) {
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
                        .padding(horizontal = 16.dp, vertical = 6.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.dangerSoft)
                        .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        err,
                        color = colors.danger,
                        fontSize = 12.5.sp,
                        lineHeight = 17.sp,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { controller.clearError() }) {
                        Text("Dismiss", color = colors.danger, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            if (controller.offlineCacheActive) {
                Text(
                    "Offline — showing cached folders, messages and opened messages.",
                    color = colors.textMuted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .padding(horizontal = 16.dp, vertical = 6.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.surface)
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                )
            }
            controller.sentNotice?.let { notice ->
                Text(
                    notice,
                    color = colors.accentStrong,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .padding(horizontal = 16.dp, vertical = 6.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.accentSoft)
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                )
            }
            Box(modifier = Modifier.fillMaxSize()) {
                if (detail != null) {
                    val detailFolder = controller.folders.firstOrNull { it.id == detail.folderId }
                    val isDraft = detailFolder?.role == "drafts"
                    ReaderView(
                        detail = detail,
                        thread = controller.thread,
                        isDraft = isDraft,
                        folderName = detailFolder?.name ?: controller.currentFolder?.name ?: "Message",
                        folderRole = detailFolder?.role ?: "other",
                        onBack = { controller.closeMessage() },
                        onReply = { mode -> controller.openReply(mode) },
                        onEditDraft = { controller.editDraft() },
                        onStar = { controller.toggleStarAsync() },
                        onToggleRead = { controller.toggleReadAsync() },
                        onArchive = { controller.archiveSelectedAsync() },
                        onDelete = { controller.deleteSelectedAsync() },
                        onMove = { controller.openMovePicker() },
                        onSnooze = { minutes -> controller.snoozeSelectedAsync(minutes) },
                        onSnoozeUntil = { millis -> controller.snoozeSelectedUntilAsync(millis) },
                        onUnsnooze = { controller.unsnoozeSelectedAsync() },
                        onDownloadAttachment = { att -> controller.downloadAttachmentAsync(att) },
                        onOpenMessage = { id -> controller.openMessageAsync(id) },
                    )
                } else {
                    MessageList(controller, scope)
                }
            }
        }
    }
    if (controller.movePickerOpen) {
        MovePickerDialog(controller)
    }
}

@Composable
private fun SelectionBar(controller: MailXController) {
    val colors = LocalMx.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            "${controller.selectedIds.size} selected",
            color = colors.text,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
        )
        ReaderChip(label = "Archive", onClick = { controller.bulkActionAsync("archive") })
        ReaderChip(label = "Trash", onClick = { controller.bulkActionAsync("trash") })
        ReaderChip(label = "Read", onClick = { controller.bulkActionAsync("read") })
        ReaderChip(label = "Unread", onClick = { controller.bulkActionAsync("unread") })
        ReaderChip(label = "Star", onClick = { controller.bulkActionAsync("star") })
        ReaderChip(label = "Clear", onClick = { controller.clearSelection() })
    }
}

@Composable
private fun MovePickerDialog(controller: MailXController) {
    val colors = LocalMx.current
    val currentFolder = controller.selectedMessage?.let { msg ->
        controller.folders.firstOrNull { it.id == msg.folderId }
    }
    AlertDialog(
        onDismissRequest = { controller.closeMovePicker() },
        containerColor = colors.surface,
        title = { Text("Move to folder", color = colors.text, fontWeight = FontWeight.SemiBold) },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                controller.folders
                    .filter { it.id != currentFolder?.id && it.role != "drafts" }
                    .forEach { folder ->
                        TextButton(
                            onClick = { controller.moveSelectedAsync(folder.id) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                folder.name,
                                color = colors.text,
                                fontSize = 14.sp,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
            }
        },
        confirmButton = {
            TextButton(onClick = { controller.closeMovePicker() }) {
                Text("Cancel", color = colors.textMuted)
            }
        },
    )
}

@Composable
private fun MailTopBar(controller: MailXController, onMenu: () -> Unit, scope: CoroutineScope) {
    val colors = LocalMx.current
    val searching = controller.searchTerm.isNotBlank()
    val selecting = controller.selectedIds.isNotEmpty()
    val unread = controller.currentFolder?.unreadCount ?: 0
    val subtitle = if (selecting) {
        "${controller.selectedIds.size} selected · long-press to toggle"
    } else if (searching) {
        if (controller.searching) "Searching…" else "${controller.searchResults.size} results"
    } else if (unread > 0) {
        "${controller.messagesTotal} messages · $unread unread"
    } else {
        "${controller.messagesTotal} messages"
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 8.dp, end = 12.dp, top = 6.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(
            onClick = onMenu,
            modifier = Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(colors.surface),
        ) {
            Icon(Icons.Filled.Menu, contentDescription = "Folders", tint = colors.text)
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                if (selecting) {
                    "Selected"
                } else if (searching) {
                    "Search"
                } else {
                    controller.currentFolder?.name?.let { if (it == "INBOX") "Inbox" else it } ?: "Mail"
                },
                color = colors.text,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.3).sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                subtitle,
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                maxLines = 1,
            )
        }
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(colors.accent)
                .clickable { controller.openCompose() }
                .padding(horizontal = 15.dp, vertical = 9.dp),
        ) {
            Text(
                "Compose",
                color = colors.onAccent,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.5.sp,
            )
        }
        Spacer(Modifier.width(6.dp))
        IconButton(
            onClick = { controller.refreshAsync() },
            enabled = !controller.refreshing,
            modifier = Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(colors.surface),
        ) {
            if (controller.refreshing) {
                CircularProgressIndicator(
                    modifier = Modifier.size(17.dp),
                    strokeWidth = 2.dp,
                    color = colors.accentStrong,
                )
            } else {
                Icon(Icons.Filled.Refresh, contentDescription = "Sync", tint = colors.accentStrong)
            }
        }
    }
}

@Composable
private fun MailSearchBar(controller: MailXController) {
    val colors = LocalMx.current
    var query by remember(controller.selectedFolderId) { mutableStateOf(controller.searchTerm) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(start = 11.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            Icons.Filled.Search,
            contentDescription = null,
            tint = colors.textSubtle,
            modifier = Modifier.size(18.dp),
        )
        Spacer(Modifier.width(8.dp))
        BasicTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 11.dp),
            singleLine = true,
            textStyle = TextStyle(color = colors.text, fontSize = 13.5.sp),
            cursorBrush = SolidColor(colors.accentStrong),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { controller.searchAsync(query) }),
            decorationBox = { inner ->
                Box {
                    if (query.isEmpty()) {
                        Text(
                            "Search mail…",
                            color = colors.textSubtle.copy(alpha = 0.7f),
                            fontSize = 13.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    inner()
                }
            },
        )
        if (query.isNotEmpty() || controller.searchTerm.isNotEmpty()) {
            IconButton(
                onClick = {
                    query = ""
                    controller.clearSearch()
                },
                modifier = Modifier.size(32.dp),
            ) {
                Icon(
                    Icons.Filled.Close,
                    contentDescription = "Clear search",
                    tint = colors.textMuted,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
private fun MailDrawer(controller: MailXController, onClose: () -> Unit) {
    val colors = LocalMx.current
    val account = controller.account
    val accountLabel = account?.displayName?.takeIf { it.isNotBlank() } ?: account?.email.orEmpty()
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(top = 18.dp, bottom = 14.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LogoMark(size = 34.dp)
            Spacer(Modifier.width(10.dp))
            Column {
                Text("MailX", color = colors.text, fontWeight = FontWeight.Bold, fontSize = 17.sp, letterSpacing = (-0.2).sp)
                Text("Private mail", color = colors.textSubtle, fontSize = 11.5.sp)
            }
        }

        if (account != null) {
            Spacer(Modifier.height(16.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(colors.surfaceRaised)
                    .border(1.dp, colors.border, RoundedCornerShape(16.dp))
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MxAvatar(
                    MailRules.initials(accountLabel, fallback = "?"),
                    size = 36.dp,
                    highlighted = true,
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        account.displayName.ifBlank { account.email },
                        color = colors.text,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        account.email,
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        Spacer(Modifier.height(18.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "MAILBOXES",
                color = colors.textSubtle,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.1.sp,
                modifier = Modifier.weight(1f),
            )
            Text("${controller.folders.size}", color = colors.textSubtle, fontSize = 11.sp)
        }
        Spacer(Modifier.height(8.dp))

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 10.dp),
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
                .padding(horizontal = 14.dp, vertical = 8.dp),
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
            TextButton(onClick = { controller.openSettings() }) {
                Text("Settings", color = colors.textMuted, fontSize = 12.5.sp)
            }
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
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 2.dp, vertical = 2.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (active) colors.accentSoft else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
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
        when {
            folder.unreadCount > 0 -> Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (active) colors.accent else colors.surfaceRaised)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                Text(
                    folder.unreadCount.toString(),
                    color = if (active) colors.onAccent else colors.textMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            folder.totalCount > 0 -> Text(
                folder.totalCount.toString(),
                color = colors.textSubtle,
                fontSize = 11.sp,
            )
        }
    }
}

@Composable
private fun MessageList(controller: MailXController, scope: CoroutineScope) {
    val colors = LocalMx.current
    val searching = controller.searchTerm.isNotBlank()
    val items = if (searching) controller.searchResults else controller.messages
    if (items.isEmpty()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .size(64.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(colors.surfaceRaised)
                    .border(1.dp, colors.border, RoundedCornerShape(22.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(if (searching) "⌕" else "✉", color = colors.accentStrong, fontSize = 26.sp)
            }
            Spacer(Modifier.height(16.dp))
            Text(
                if (searching) {
                    if (controller.searching) "Searching…" else "No matches"
                } else if (controller.refreshing) {
                    "Syncing from Zoho…"
                } else {
                    "You're all caught up"
                },
                color = colors.text,
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                if (searching) {
                    "Try different words or operators like from:, subject:, is:unread, has:attachment, in:inbox."
                } else {
                    "No messages in this folder yet. Pull the latest mail from your MailX server."
                },
                color = colors.textMuted,
                fontSize = 12.5.sp,
                lineHeight = 18.sp,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
            if (!searching) {
                Spacer(Modifier.height(18.dp))
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(colors.accent)
                        .clickable(enabled = !controller.refreshing) { controller.refreshAsync() }
                        .padding(horizontal = 20.dp, vertical = 10.dp),
                ) {
                    Text(
                        if (controller.refreshing) "Syncing…" else "Sync now",
                        color = colors.onAccent,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
        return
    }
    if (items.isNotEmpty()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 4.dp, bottom = 16.dp),
        ) {
            items(items, key = { it.id }) { message ->
                MessageRow(
                    message = message,
                    folderLabel = if (searching) {
                        controller.folders.firstOrNull { it.id == message.folderId }?.name
                    } else {
                        null
                    },
                    selectionMode = controller.selectedIds.isNotEmpty(),
                    selected = message.id in controller.selectedIds,
                    onClick = {
                        if (controller.selectedIds.isNotEmpty()) {
                            controller.toggleSelection(message.id)
                        } else {
                            controller.openMessageAsync(message.id)
                        }
                    },
                    onLongClick = { controller.toggleSelection(message.id) },
                )
            }
            val nextCursor = if (searching) controller.searchNextCursor else controller.messagesNextCursor
            if (!nextCursor.isNullOrBlank()) {
                item(key = "load-more") {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(colors.surfaceRaised)
                                .border(1.dp, colors.border, RoundedCornerShape(50))
                                .clickable(enabled = !controller.loadingMore) { controller.loadMoreAsync() }
                                .padding(horizontal = 18.dp, vertical = 9.dp),
                        ) {
                            Text(
                                if (controller.loadingMore) "Loading more…" else "Load more messages",
                                color = colors.text,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 4.dp, bottom = 16.dp),
    ) {
        items(items, key = { it.id }) { message ->
            MessageRow(
                message = message,
                folderLabel = if (searching) {
                    controller.folders.firstOrNull { it.id == message.folderId }?.name
                } else {
                    null
                },
                selectionMode = controller.selectedIds.isNotEmpty(),
                selected = message.id in controller.selectedIds,
                onClick = {
                    if (controller.selectedIds.isNotEmpty()) {
                        controller.toggleSelection(message.id)
                    } else {
                        controller.openMessageAsync(message.id)
                    }
                },
                onLongClick = { controller.toggleSelection(message.id) },
            )
        }
    }
}

/**
 * Orb-library-style row card: inset 6dp/4dp on the black canvas, 12dp radius,
 * dark nav card under a horizontal violet wash (stronger when unread), primary
 * subject, meta line, snippet and a neutral attachment marker.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MessageRow(
    message: MessageSummaryDto,
    folderLabel: String? = null,
    selectionMode: Boolean = false,
    selected: Boolean = false,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)? = null,
) {
    val colors = LocalMx.current
    val name = MailRules.senderLabel(message.from)
    val dateLabel = MailRules.formatShortDate(MailRules.parseIsoMs(message.date))
    val metaName = if (folderLabel.isNullOrBlank()) name else "$name · $folderLabel"
    val cardShape = RoundedCornerShape(12.dp)
    val cardBg = if (colors.dark) Color(0xFF151A24) else colors.surface
    val unread = !message.seen

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 6.dp, vertical = 4.dp)
            .clip(cardShape)
            .background(if (selected) colors.surfaceRaised else cardBg)
            .background(
                Brush.horizontalGradient(
                    listOf(
                        colors.accent.copy(alpha = if (unread) 0.16f else 0.06f),
                        Color.Transparent,
                    ),
                ),
            )
            .combinedClickable(
                onClick = onClick,
                onLongClick = { onLongClick?.invoke() },
            )
            .padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                message.subject.ifBlank { "(no subject)" },
                color = if (unread) colors.text else colors.textMuted,
                fontSize = 15.sp,
                lineHeight = 20.sp,
                fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(5.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (selectionMode) {
                    Box(
                        modifier = Modifier
                            .size(17.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (selected) colors.accent else Color.Transparent)
                            .border(
                                1.dp,
                                if (selected) colors.accent else colors.border,
                                RoundedCornerShape(6.dp),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (selected) {
                            Text("✓", color = colors.onAccent, fontSize = 11.sp, lineHeight = 11.sp)
                        }
                    }
                    Spacer(Modifier.width(6.dp))
                } else if (unread) {
                    Box(
                        modifier = Modifier
                            .size(6.dp)
                            .clip(CircleShape)
                            .background(colors.accentStrong),
                    )
                    Spacer(Modifier.width(5.dp))
                }
                Text(
                    metaName,
                    color = if (unread) colors.text else colors.textMuted,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    fontWeight = if (unread) FontWeight.Medium else FontWeight.Normal,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                Text(dateLabel, color = colors.textSubtle, fontSize = 11.sp, lineHeight = 15.sp)
            }
            if (message.snippet.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(
                    message.snippet,
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (message.hasAttachments) {
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("📎", fontSize = 12.sp, lineHeight = 15.sp)
                    Spacer(Modifier.width(4.dp))
                    Text(
                        "with attachment",
                        color = colors.textSubtle,
                        fontSize = 11.sp,
                        lineHeight = 15.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun ReaderView(
    detail: MessageDetailDto,
    thread: List<MessageSummaryDto>,
    isDraft: Boolean,
    folderName: String,
    folderRole: String,
    onBack: () -> Unit,
    onReply: (String) -> Unit,
    onEditDraft: () -> Unit,
    onStar: () -> Unit,
    onToggleRead: () -> Unit,
    onArchive: () -> Unit,
    onDelete: () -> Unit,
    onMove: () -> Unit,
    onSnooze: (Int) -> Unit,
    onSnoozeUntil: (Long) -> Unit,
    onUnsnooze: () -> Unit,
    onDownloadAttachment: (dev.xeroneon.mailx.data.AttachmentDto) -> Unit,
    onOpenMessage: (String) -> Unit,
) {
    val colors = LocalMx.current
    val context = LocalContext.current
    var snoozeOpen by remember { mutableStateOf(false) }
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
                ReaderChip(
                    label = if (detail.starred) "★ Starred" else "☆ Star",
                    primary = detail.starred,
                    onClick = onStar,
                )
                ReaderChip(label = "Reply", primary = true, onClick = { onReply("reply") })
                ReaderChip(label = "Reply all", onClick = { onReply("replyAll") })
                ReaderChip(label = "Forward", onClick = { onReply("forward") })
                ReaderChip(
                    label = if (detail.seen) "Mark unread" else "Mark read",
                    onClick = onToggleRead,
                )
                if (folderRole in listOf("inbox", "notification", "other")) {
                    ReaderChip(label = "Archive", onClick = onArchive)
                }
                ReaderChip(
                    label = if (folderRole == "trash") "Delete forever" else "Trash",
                    onClick = onDelete,
                )
                ReaderChip(label = "Move…", onClick = onMove)
                if (folderRole == "snooze") {
                    ReaderChip(label = "Return now", primary = true, onClick = onUnsnooze)
                } else {
                    ReaderChip(label = "Snooze…", onClick = { snoozeOpen = true })
                }
            }
            if (snoozeOpen) {
                AlertDialog(
                    onDismissRequest = { snoozeOpen = false },
                    containerColor = colors.surface,
                    title = { Text("Snooze message", color = colors.text, fontWeight = FontWeight.SemiBold) },
                    text = {
                        Column {
                            listOf(
                                60 to "1 hour",
                                240 to "4 hours",
                                1440 to "Tomorrow (24h)",
                                10080 to "1 week",
                            ).forEach { (minutes, label) ->
                                TextButton(
                                    onClick = {
                                        snoozeOpen = false
                                        onSnooze(minutes)
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(label, color = colors.text, fontSize = 14.sp, modifier = Modifier.fillMaxWidth())
                                }
                            }
                            TextButton(
                                onClick = {
                                    snoozeOpen = false
                                    val now = Calendar.getInstance()
                                    DatePickerDialog(
                                        context,
                                        { _, year, month, day ->
                                            TimePickerDialog(
                                                context,
                                                { _, hour, minute ->
                                                    val picked = Calendar.getInstance().apply {
                                                        set(year, month, day, hour, minute, 0)
                                                        set(Calendar.MILLISECOND, 0)
                                                    }
                                                    onSnoozeUntil(picked.timeInMillis)
                                                },
                                                now.get(Calendar.HOUR_OF_DAY),
                                                now.get(Calendar.MINUTE),
                                                false,
                                            ).show()
                                        },
                                        now.get(Calendar.YEAR),
                                        now.get(Calendar.MONTH),
                                        now.get(Calendar.DAY_OF_MONTH),
                                    ).show()
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    "Custom date & time…",
                                    color = colors.accentStrong,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = { snoozeOpen = false }) {
                            Text("Cancel", color = colors.textMuted)
                        }
                    },
                )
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
                    MxAvatar(label = avatarText, size = 42.dp, highlighted = true)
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
                            .clickable { onDownloadAttachment(att) }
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
