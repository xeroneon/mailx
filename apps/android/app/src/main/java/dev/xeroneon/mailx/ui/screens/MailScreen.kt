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
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.CutCornerShape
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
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
import dev.xeroneon.mailx.ui.theme.MxCut
import dev.xeroneon.mailx.ui.theme.MxCutSmall
import dev.xeroneon.mailx.ui.theme.MxDisplay
import dev.xeroneon.mailx.ui.theme.MxInk
import dev.xeroneon.mailx.ui.theme.MxLime
import dev.xeroneon.mailx.ui.theme.MxMono
import dev.xeroneon.mailx.ui.theme.MxPaper
import dev.xeroneon.mailx.ui.theme.MxPaperHi
import dev.xeroneon.mailx.ui.theme.MxSans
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
                modifier = Modifier.width(308.dp),
                drawerContainerColor = MxInk,
                drawerShape = RectangleShape,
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
                        .height(1.5.dp)
                        .background(colors.borderStrong),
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
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                        .clip(MxCutSmall)
                        .background(colors.dangerSoft)
                        .border(1.dp, colors.danger, MxCutSmall)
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
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                        .fillMaxWidth()
                        .clip(MxCutSmall)
                        .background(colors.surface)
                        .border(1.dp, colors.border, MxCutSmall)
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                )
            }
            controller.sentNotice?.let { notice ->
                Text(
                    notice,
                    color = MxInk,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                        .fillMaxWidth()
                        .clip(MxCutSmall)
                        .background(MxLime)
                        .border(1.dp, MxInk, MxCutSmall)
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
            .background(MxInk)
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            "${controller.selectedIds.size.toString().padStart(2, '0')} SELECTED",
            color = MxLime,
            fontFamily = MxMono,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.8.sp,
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
        shape = MxCut,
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
    val title = if (selecting) {
        "SELECTED"
    } else if (searching) {
        "SEARCH"
    } else {
        controller.currentFolder?.name?.let { if (it == "INBOX") "INBOX" else it.uppercase() } ?: "MAIL"
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(42.dp)
                .clip(MxCutSmall)
                .background(colors.surface)
                .border(1.dp, colors.borderStrong, MxCutSmall)
                .clickable(onClick = onMenu),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Menu, contentDescription = "Folders", tint = colors.text)
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                title,
                color = colors.text,
                fontFamily = MxDisplay,
                fontSize = 29.sp,
                lineHeight = 30.sp,
                letterSpacing = 0.4.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                subtitle.uppercase(),
                color = colors.textSubtle,
                fontFamily = MxMono,
                fontSize = 9.sp,
                lineHeight = 13.sp,
                letterSpacing = 0.6.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Box(
            modifier = Modifier
                .clip(MxCutSmall)
                .background(colors.accent)
                .clickable { controller.openCompose() }
                .padding(horizontal = 9.dp, vertical = 8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .background(colors.onAccent),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "+",
                        color = colors.accent,
                        fontFamily = MxMono,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        lineHeight = 13.sp,
                    )
                }
                Spacer(Modifier.width(6.dp))
                Text(
                    "COMPOSE",
                    color = colors.onAccent,
                    fontFamily = MxMono,
                    fontWeight = FontWeight.Bold,
                    fontSize = 9.5.sp,
                    letterSpacing = 0.6.sp,
                )
            }
        }
        Spacer(Modifier.width(6.dp))
        Box(
            modifier = Modifier
                .size(42.dp)
                .clip(MxCutSmall)
                .background(colors.surface)
                .border(1.dp, colors.borderStrong, MxCutSmall)
                .clickable(enabled = !controller.refreshing) { controller.refreshAsync() },
            contentAlignment = Alignment.Center,
        ) {
            if (controller.refreshing) {
                CircularProgressIndicator(
                    modifier = Modifier.size(16.dp),
                    strokeWidth = 2.dp,
                    color = colors.text,
                )
            } else {
                Icon(Icons.Filled.Refresh, contentDescription = "Sync", tint = colors.text)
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
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .clip(MxCutSmall)
            .background(colors.surface)
            .border(1.dp, colors.border, MxCutSmall)
            .padding(start = 11.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            Icons.Filled.Search,
            contentDescription = null,
            tint = colors.text,
            modifier = Modifier.size(17.dp),
        )
        Spacer(Modifier.width(8.dp))
        BasicTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 11.dp),
            singleLine = true,
            textStyle = TextStyle(
                color = colors.text,
                fontSize = 12.5.sp,
                fontFamily = MxMono,
            ),
            cursorBrush = SolidColor(colors.accent),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { controller.searchAsync(query) }),
            decorationBox = { inner ->
                Box {
                    if (query.isEmpty()) {
                        Text(
                            "SEARCH MAIL…",
                            color = colors.textSubtle.copy(alpha = 0.75f),
                            fontSize = 11.sp,
                            fontFamily = MxMono,
                            letterSpacing = 0.8.sp,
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
    val account = controller.account
    val accountLabel = account?.displayName?.takeIf { it.isNotBlank() } ?: account?.email.orEmpty()
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MxInk)
            .padding(top = 20.dp, bottom = 14.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LogoMark(size = 44.dp)
            Spacer(Modifier.width(11.dp))
            Column {
                Text(
                    "MAILX",
                    color = MxLime,
                    fontFamily = MxDisplay,
                    fontSize = 28.sp,
                    lineHeight = 30.sp,
                    letterSpacing = 0.6.sp,
                )
                Text(
                    "PRIVATE MAIL / PAPER SIGNAL",
                    color = MxPaper.copy(alpha = 0.55f),
                    fontFamily = MxMono,
                    fontSize = 8.sp,
                    letterSpacing = 0.9.sp,
                )
            }
        }

        if (account != null) {
            Spacer(Modifier.height(18.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .clip(MxCut)
                    .background(MxLime)
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MxAvatar(
                    MailRules.initials(accountLabel, fallback = "?"),
                    size = 38.dp,
                    highlighted = true,
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        account.displayName.ifBlank { account.email }.uppercase(),
                        color = MxInk,
                        fontFamily = MxMono,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        account.email,
                        color = MxInk.copy(alpha = 0.7f),
                        fontFamily = MxMono,
                        fontSize = 10.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        Spacer(Modifier.height(20.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "MAILBOXES",
                color = MxLime,
                fontFamily = MxMono,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.3.sp,
                modifier = Modifier.weight(1f),
            )
            Text(
                controller.folders.size.toString().padStart(2, '0'),
                color = MxPaper.copy(alpha = 0.5f),
                fontFamily = MxMono,
                fontSize = 9.5.sp,
            )
        }
        Spacer(Modifier.height(8.dp))

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 8.dp),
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
                    "SYNCING FOLDERS FROM ZOHO…",
                    color = MxPaper.copy(alpha = 0.55f),
                    fontFamily = MxMono,
                    fontSize = 10.sp,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                )
            }
        }

        Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0xFF2C2F27)))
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
                    if (controller.refreshing) "SYNCING…" else "SYNC NOW",
                    color = MxLime,
                    fontFamily = MxMono,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.5.sp,
                )
            }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { controller.openSettings() }) {
                Text(
                    "SETTINGS",
                    color = MxPaper,
                    fontFamily = MxMono,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.5.sp,
                )
            }
            TextButton(onClick = { controller.signOutAsync() }, enabled = !controller.busy) {
                Text(
                    if (controller.busy) "SIGNING OUT…" else "SIGN OUT",
                    color = MxPaper.copy(alpha = 0.55f),
                    fontFamily = MxMono,
                    fontSize = 10.sp,
                    letterSpacing = 0.5.sp,
                )
            }
        }
    }
}

@Composable
private fun DrawerFolderRow(folder: FolderDto, active: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 6.dp, vertical = 2.dp)
            .clip(MxCutSmall)
            .background(if (active) MxLime else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            folder.name.uppercase(),
            color = if (active) MxInk else MxPaper,
            fontFamily = MxMono,
            fontSize = 11.5.sp,
            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
            letterSpacing = 0.6.sp,
            modifier = Modifier.weight(1f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        when {
            folder.unreadCount > 0 -> Box(
                modifier = Modifier
                    .clip(MxCutSmall)
                    .background(if (active) MxInk else MxLime)
                    .padding(horizontal = 7.dp, vertical = 2.dp),
            ) {
                Text(
                    folder.unreadCount.toString().padStart(2, '0'),
                    color = if (active) MxLime else MxInk,
                    fontFamily = MxMono,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            folder.totalCount > 0 -> Text(
                folder.totalCount.toString().padStart(2, '0'),
                color = if (active) MxInk.copy(alpha = 0.6f) else MxPaper.copy(alpha = 0.45f),
                fontFamily = MxMono,
                fontSize = 9.5.sp,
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
                .padding(28.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .size(76.dp)
                    .clip(MxCut)
                    .background(MxLime)
                    .border(1.5.dp, MxInk, MxCut),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (searching) "⌕" else "✉",
                    color = MxInk,
                    fontSize = 30.sp,
                    fontFamily = MxMono,
                )
            }
            Spacer(Modifier.height(18.dp))
            Text(
                if (searching) {
                    if (controller.searching) "SEARCHING…" else "NO MATCHES"
                } else if (controller.refreshing) {
                    "SYNCING FROM ZOHO…"
                } else {
                    "ALL CAUGHT UP"
                },
                color = colors.text,
                fontFamily = MxDisplay,
                fontSize = 28.sp,
                lineHeight = 32.sp,
                letterSpacing = 0.4.sp,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
            Spacer(Modifier.height(8.dp))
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
                Spacer(Modifier.height(20.dp))
                Box(
                    modifier = Modifier
                        .clip(MxCutSmall)
                        .background(colors.accent)
                        .clickable(enabled = !controller.refreshing) { controller.refreshAsync() }
                        .padding(horizontal = 20.dp, vertical = 11.dp),
                ) {
                    Text(
                        if (controller.refreshing) "SYNCING…" else "SYNC NOW",
                        color = colors.onAccent,
                        fontFamily = MxMono,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.8.sp,
                    )
                }
            }
        }
        return
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .clip(CutCornerShape(topEnd = 24.dp))
            .background(MxInk),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(3.dp)
                .background(MxLime),
        )
        LazyColumn(
            modifier = Modifier.fillMaxWidth().weight(1f),
            contentPadding = PaddingValues(bottom = 16.dp),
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
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .clip(MxCutSmall)
                            .background(MxPaperHi)
                            .border(1.dp, MxInk, MxCutSmall)
                            .clickable(enabled = !controller.loadingMore) { controller.loadMoreAsync() }
                            .padding(horizontal = 18.dp, vertical = 10.dp),
                    ) {
                        Text(
                            if (controller.loadingMore) "LOADING…" else "LOAD MORE",
                            color = MxInk,
                            fontFamily = MxMono,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.8.sp,
                        )
                    }
                }
            }
        }
        }
    }
}

/**
 * Paper Signal receipt row: paper stock, mono sender/date meta, Archivo
 * subject, ink slab when selected and a lime unread square.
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
    val metaName = (if (folderLabel.isNullOrBlank()) name else "$name / $folderLabel").uppercase()
    val unread = !message.seen
    val bg = if (selected) MxLime else MxInk
    val fg = if (selected) MxInk else MxPaperHi
    val muted = if (selected) MxInk.copy(alpha = 0.62f) else MxPaperHi.copy(alpha = 0.55f)
    val rowRule = if (selected) MxInk else Color(0xFF2A2D25)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(bg)
            .combinedClickable(
                onClick = onClick,
                onLongClick = { onLongClick?.invoke() },
            ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 13.dp, bottom = 13.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (selectionMode) {
                    Box(
                        modifier = Modifier
                            .size(16.dp)
                            .clip(MxCutSmall)
                            .background(if (selected) MxInk else Color.Transparent)
                            .border(1.2.dp, if (selected) MxInk else MxPaperHi, MxCutSmall),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (selected) {
                            Text("✓", color = MxLime, fontSize = 11.sp, lineHeight = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    Spacer(Modifier.width(7.dp))
                }
                Text(
                    metaName,
                    color = if (selected || unread) fg else MxPaperHi.copy(alpha = 0.68f),
                    fontFamily = MxMono,
                    fontSize = 9.5.sp,
                    lineHeight = 14.sp,
                    fontWeight = if (unread) FontWeight.Bold else FontWeight.Medium,
                    letterSpacing = 0.6.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    dateLabel.uppercase(),
                    color = muted,
                    fontFamily = MxMono,
                    fontSize = 9.5.sp,
                    lineHeight = 14.sp,
                    letterSpacing = 0.4.sp,
                )
                if (unread && !selectionMode) {
                    Spacer(Modifier.width(7.dp))
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .background(if (selected) MxInk else MxLime),
                    )
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                message.subject.ifBlank { "(no subject)" },
                color = if (selected) MxInk else if (unread) MxPaperHi else MxPaperHi.copy(alpha = 0.82f),
                fontFamily = MxSans,
                fontSize = 16.sp,
                lineHeight = 21.sp,
                fontWeight = if (unread) FontWeight.Bold else FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (message.snippet.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(
                    message.snippet,
                    color = muted,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (message.hasAttachments) {
                Spacer(Modifier.height(7.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .clip(MxCutSmall)
                            .background(if (selected) MxInk else MxLime)
                            .padding(horizontal = 5.dp, vertical = 2.dp),
                    ) {
                        Text(
                            "FILE",
                            color = if (selected) MxLime else MxInk,
                            fontFamily = MxMono,
                            fontSize = 7.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.5.sp,
                        )
                    }
                    Spacer(Modifier.width(5.dp))
                    Text(
                        "ATTACHMENT",
                        color = muted,
                        fontFamily = MxMono,
                        fontSize = 8.5.sp,
                        letterSpacing = 0.5.sp,
                    )
                }
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(rowRule),
        )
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
    val cardShape = MxCut

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MxInk)
                .padding(start = 4.dp, end = 14.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back",
                    tint = MxPaperHi,
                )
            }
            Spacer(Modifier.width(2.dp))
            Text(
                (if (isDraft) "DRAFT" else folderName).uppercase(),
                color = MxLime,
                fontFamily = MxMono,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.2.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.weight(1f))
            if (thread.size > 1) {
                Text(
                    "${thread.size.toString().padStart(2, '0')} IN THREAD",
                    color = MxPaperHi.copy(alpha = 0.6f),
                    fontFamily = MxMono,
                    fontSize = 9.sp,
                    letterSpacing = 0.6.sp,
                )
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
        ) {
            Spacer(Modifier.height(14.dp))
            Text(
                "RECEIVED / ${MailRules.formatShortDate(dateMs).uppercase()}",
                color = colors.textSubtle,
                fontFamily = MxMono,
                fontSize = 9.sp,
                letterSpacing = 1.0.sp,
            )
            Spacer(Modifier.height(7.dp))
            Text(
                detail.subject.ifBlank { "(no subject)" },
                color = colors.text,
                fontFamily = MxSans,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
                lineHeight = 34.sp,
                letterSpacing = (-0.5).sp,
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
                    shape = MxCut,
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
                    .clip(cardShape)
                    .background(colors.surface)
                    .border(1.5.dp, colors.borderStrong, cardShape)
                    .padding(14.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    MxAvatar(label = avatarText, size = 44.dp, highlighted = true)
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
                        MailRules.formatShortDate(dateMs).uppercase(),
                        color = colors.textMuted,
                        fontFamily = MxMono,
                        fontSize = 9.5.sp,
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
                            .padding(bottom = 7.dp)
                            .clip(MxCutSmall)
                            .background(colors.surface)
                            .border(1.dp, colors.borderStrong, MxCutSmall)
                            .clickable { onDownloadAttachment(att) }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(MxCutSmall)
                                .background(MxLime)
                                .border(1.dp, MxInk, MxCutSmall)
                                .padding(horizontal = 6.dp, vertical = 3.dp),
                        ) {
                            Text(
                                "FILE",
                                color = MxInk,
                                fontFamily = MxMono,
                                fontSize = 8.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 0.5.sp,
                            )
                        }
                        Spacer(Modifier.width(9.dp))
                        Text(
                            att.filename,
                            color = colors.text,
                            fontFamily = MxMono,
                            fontSize = 11.sp,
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
                    .border(1.5.dp, colors.borderStrong, cardShape)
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
                        fontSize = 15.5.sp,
                        lineHeight = 24.sp,
                    )
                }
            }
            BarcodeFooter(detail.id)
            Spacer(Modifier.height(36.dp))
        }
    }
}

@Composable
private fun BarcodeFooter(messageId: String) {
    val colors = LocalMx.current
    val widths = remember(messageId) {
        val list = mutableListOf<Int>()
        var seed = messageId.hashCode()
        repeat(58) {
            seed = seed * 1103515245 + 12345
            list += 1 + (kotlin.math.abs(seed / 65536) % 4)
        }
        list
    }
    val total = widths.sumOf { it } + widths.size
    Column(modifier = Modifier.fillMaxWidth().padding(top = 22.dp)) {
        Canvas(modifier = Modifier.fillMaxWidth().height(30.dp)) {
            val unit = size.width / total.coerceAtLeast(1)
            var x = 0f
            widths.forEachIndexed { index, w ->
                val barWidth = w * unit
                if (index % 2 == 0) {
                    drawRect(
                        color = colors.text,
                        topLeft = Offset(x, 0f),
                        size = Size(barWidth.coerceAtLeast(unit * 0.8f), size.height),
                    )
                }
                x += barWidth + unit
            }
        }
        Spacer(Modifier.height(5.dp))
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "MAILX / PAPER SIGNAL",
                color = colors.text.copy(alpha = 0.55f),
                fontFamily = MxMono,
                fontSize = 8.sp,
                letterSpacing = 0.8.sp,
            )
            Spacer(Modifier.weight(1f))
            Text(
                messageId.take(12).uppercase(),
                color = colors.text.copy(alpha = 0.55f),
                fontFamily = MxMono,
                fontSize = 8.sp,
                letterSpacing = 0.8.sp,
            )
        }
    }
}

@Composable
private fun ReaderChip(label: String, primary: Boolean = false, onClick: () -> Unit) {
    val colors = LocalMx.current
    val shape = MxCutSmall
    Box(
        modifier = Modifier
            .clip(shape)
            .background(if (primary) MxLime else colors.surface)
            .border(1.dp, if (primary) MxInk else colors.border, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Text(
            label.uppercase(),
            color = if (primary) MxInk else colors.text,
            fontFamily = MxMono,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.5.sp,
        )
    }
}

@Composable
private fun SectionLabel(text: String) {
    val colors = LocalMx.current
    Text(
        text.uppercase(),
        color = colors.textSubtle,
        fontFamily = MxMono,
        fontSize = 9.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.3.sp,
    )
}

@Composable
private fun ConversationCard(
    items: List<MessageSummaryDto>,
    currentId: String,
    onOpenMessage: (String) -> Unit,
) {
    val colors = LocalMx.current
    val shape = MxCut
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.surface)
            .border(1.5.dp, colors.borderStrong, shape),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MxInk)
                .padding(horizontal = 14.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "CONVERSATION",
                color = MxLime,
                fontFamily = MxMono,
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.3.sp,
            )
            Spacer(Modifier.weight(1f))
            Text(
                "${items.size.toString().padStart(2, '0')} MESSAGES",
                color = MxPaperHi.copy(alpha = 0.6f),
                fontFamily = MxMono,
                fontSize = 9.sp,
                letterSpacing = 0.5.sp,
            )
        }
        items.forEach { item ->
            val current = item.id == currentId
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(if (current) MxLime else Color.Transparent)
                    .clickable(enabled = !current) { onOpenMessage(item.id) }
                    .padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .background(if (current) MxInk else colors.borderStrong),
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        MailRules.senderLabel(item.from).uppercase(),
                        color = if (current) MxInk else colors.text,
                        fontFamily = MxMono,
                        fontSize = 10.sp,
                        fontWeight = if (current) FontWeight.Bold else FontWeight.Medium,
                        letterSpacing = 0.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        item.subject.ifBlank { "(no subject)" },
                        color = if (current) MxInk.copy(alpha = 0.75f) else colors.textMuted,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 1.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    MailRules.formatShortDate(MailRules.parseIsoMs(item.date)).uppercase(),
                    color = if (current) MxInk.copy(alpha = 0.6f) else colors.textSubtle,
                    fontFamily = MxMono,
                    fontSize = 9.sp,
                )
            }
            if (item.id != items.last().id) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(colors.border))
            }
        }
    }
}