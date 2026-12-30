package dev.xeroneon.mailx.ui

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.OpenableColumns
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.xeroneon.mailx.MailXApplication
import dev.xeroneon.mailx.data.AccountDto
import dev.xeroneon.mailx.data.AddressDto
import dev.xeroneon.mailx.data.ApiJson
import dev.xeroneon.mailx.data.ApiResult
import dev.xeroneon.mailx.data.ApiTokenDto
import dev.xeroneon.mailx.data.AttachmentDto
import dev.xeroneon.mailx.data.ContactDto
import dev.xeroneon.mailx.data.CreateTemplateRequest
import dev.xeroneon.mailx.data.ExportDataDto
import dev.xeroneon.mailx.data.FolderDto
import dev.xeroneon.mailx.data.ImportDataRequest
import dev.xeroneon.mailx.data.OfflineCache
import dev.xeroneon.mailx.data.OfflineSnapshot
import dev.xeroneon.mailx.data.TemplateDto
import dev.xeroneon.mailx.data.UploadRef
import dev.xeroneon.mailx.data.UploadedAttachmentDto
import dev.xeroneon.mailx.data.UpdateTemplateRequest
import dev.xeroneon.mailx.data.MeData
import dev.xeroneon.mailx.data.MessageDetailDto
import dev.xeroneon.mailx.data.MessageSummaryDto
import dev.xeroneon.mailx.data.SessionEntryDto
import dev.xeroneon.mailx.data.PushSettingsDto
import dev.xeroneon.mailx.data.SaveDraftRequest
import dev.xeroneon.mailx.data.SendMessageRequest
import dev.xeroneon.mailx.data.UpdateFlagsRequest
import dev.xeroneon.mailx.data.UpdatePushSettingsRequest
import dev.xeroneon.mailx.data.UpdateSettingsRequest
import dev.xeroneon.mailx.data.UserSettingsDto
import dev.xeroneon.mailx.domain.AuthRules
import dev.xeroneon.mailx.domain.MailRules
import dev.xeroneon.mailx.push.MailXPushService
import org.unifiedpush.android.connector.UnifiedPush
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import java.io.File
import java.time.Instant

enum class Boot { Checking, SignedOut, SignedIn }

data class ComposeDraft(
    val title: String = "Compose",
    val to: String = "",
    val cc: String = "",
    val subject: String = "",
    val text: String = "",
    val inReplyTo: String? = null,
    val draftMessageId: String? = null,
)

/**
 * State holder for the native app: session → connected Zoho account → folders →
 * message list → open message. All UI state lives here so tab/rotation
 * recreation doesn't lose the open folder or message.
 */
class MailXController(private val app: MailXApplication) {
    // Survives screens being swapped out when boot/account state changes; a
    // rememberCoroutineScope() in AuthScreen/ConnectScreen would be cancelled
    // mid-sign-in the moment the screen leaves composition, leaving busy stuck.
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val offlineCache = OfflineCache(File(app.filesDir, "mailx-offline-cache.json"))

    var boot by mutableStateOf(Boot.Checking)
        private set
    var mfaRequired by mutableStateOf(false)
        private set
    var offlineCacheActive by mutableStateOf(false)
        private set
    var me by mutableStateOf<MeData?>(null)
        private set
    var accounts by mutableStateOf<List<AccountDto>>(emptyList())
        private set
    var account by mutableStateOf<AccountDto?>(null)
        private set
    var addingAccount by mutableStateOf(false)
        private set
    var userSettings by mutableStateOf<UserSettingsDto?>(null)
        private set
    var settingsLoading by mutableStateOf(false)
        private set
    var settingsNotice by mutableStateOf<String?>(null)
        private set
    var themePreview by mutableStateOf<String?>(null)
    var dynamicAccent by mutableStateOf(app.prefs.dynamicAccent())
        private set
    var contactSuggestions by mutableStateOf<List<ContactDto>>(emptyList())
        private set
    var templates by mutableStateOf<List<TemplateDto>>(emptyList())
        private set
    var tokens by mutableStateOf<List<ApiTokenDto>>(emptyList())
        private set
    var newPlainToken by mutableStateOf<String?>(null)
        private set
    var sessions by mutableStateOf<List<SessionEntryDto>>(emptyList())
        private set
    var m6Loading by mutableStateOf(false)
        private set
    var folders by mutableStateOf<List<FolderDto>>(emptyList())
        private set
    var selectedFolderId by mutableStateOf<String?>(null)
        private set
    var messages by mutableStateOf<List<MessageSummaryDto>>(emptyList())
        private set
    var messagesTotal by mutableStateOf(0)
        private set
    var messagesNextCursor by mutableStateOf<String?>(null)
        private set
    var loadingMore by mutableStateOf(false)
        private set
    var selectedMessage by mutableStateOf<MessageDetailDto?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var openingMessage by mutableStateOf(false)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var thread by mutableStateOf<List<MessageSummaryDto>>(emptyList())
        private set
    var composer by mutableStateOf<ComposeDraft?>(null)
        private set
    var composerAttachments by mutableStateOf<List<UploadedAttachmentDto>>(emptyList())
        private set
    var composerUploading by mutableStateOf(false)
        private set
    var sending by mutableStateOf(false)
        private set
    var savingDraft by mutableStateOf(false)
        private set
    var sentNotice by mutableStateOf<String?>(null)
        private set
    var searchTerm by mutableStateOf("")
        private set
    var searchResults by mutableStateOf<List<MessageSummaryDto>>(emptyList())
        private set
    var searchNextCursor by mutableStateOf<String?>(null)
        private set
    var searching by mutableStateOf(false)
        private set
    var selectedIds by mutableStateOf<Set<String>>(emptySet())
        private set
    var movePickerOpen by mutableStateOf(false)
        private set
    var showSettings by mutableStateOf(false)
        private set
    private var openRequestSeq = 0
    private var pendingOpenId: String? = null
    private val prefetchingIds = mutableSetOf<String>()
    var pushSettings by mutableStateOf<PushSettingsDto?>(null)
        private set
    var pushLoading by mutableStateOf(false)
        private set
    var pushNotice by mutableStateOf<String?>(null)
        private set

    val pushStatus: String
        get() = app.pushStatus
    val pushEndpoint: String?
        get() = app.prefs.pushEndpoint()
    val pushDistributor: String?
        get() = runCatching { UnifiedPush.getSavedDistributor(app) }.getOrNull()
    val pushDistributors: List<String>
        get() = runCatching { UnifiedPush.getDistributors(app) }.getOrDefault(emptyList())

    val origin: String
        get() = app.prefs.origin() ?: AuthRules.DEFAULT_ORIGIN
    val initialEmail: String
        get() = app.prefs.email().orEmpty()
    val themePreference: String
        get() = app.prefs.theme()
    val signature: String
        get() = userSettings?.signature?.trim().orEmpty()

    val currentFolder: FolderDto?
        get() = folders.firstOrNull { it.id == selectedFolderId }

    private fun token(): String? = app.tokens.readToken()

    fun clearError() {
        error = null
    }

    fun signInAsync(origin: String, email: String, password: String, mfaCode: String? = null) {
        if (busy) return
        scope.launch { signIn(origin, email, password, mfaCode) }
    }

    fun signOutAsync() {
        if (busy) return
        scope.launch { signOut() }
    }

    fun connectZohoAsync(email: String, password: String) {
        if (busy) return
        scope.launch { connectZoho(email, password) }
    }

    fun refreshAsync() {
        scope.launch { refresh() }
    }

    fun selectFolderAsync(id: String) {
        scope.launch { selectFolder(id) }
    }

    fun openMessageAsync(id: String) {
        scope.launch { openMessage(id) }
    }

    fun searchAsync(query: String) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            clearSearch()
            return
        }
        val o = origin
        val t = token()
        if (t == null) {
            error = "You are not signed in."
            return
        }
        searchTerm = trimmed
        searching = true
        searchResults = emptyList()
        searchNextCursor = null
        error = null
        scope.launch {
            when (val res = app.api.search(o, t, trimmed)) {
                is ApiResult.Ok -> {
                    if (searchTerm == trimmed) {
                        searchResults = res.value.items
                        searchNextCursor = res.value.nextCursor
                        searching = false
                    }
                }
                is ApiResult.Err -> {
                    searching = false
                    val cached = offlineCache.search(trimmed)
                    if (cached.isNotEmpty() && searchTerm == trimmed) {
                        searchResults = cached
                        searchNextCursor = null
                        offlineCacheActive = true
                        error = null
                    } else {
                        error = res.message
                    }
                }
            }
        }
    }

    fun clearSearch() {
        searchTerm = ""
        searchResults = emptyList()
        searchNextCursor = null
        searching = false
    }

    fun loadMoreAsync() {
        if (loadingMore) return
        val o = origin
        val t = token() ?: return
        val searchingNow = searchTerm.isNotBlank()
        val cursor = if (searchingNow) searchNextCursor else messagesNextCursor
        if (cursor.isNullOrBlank()) return
        if (!searchingNow && selectedFolderId == null) return
        loadingMore = true
        error = null
        scope.launch {
            if (searchingNow) {
                val term = searchTerm
                when (val res = app.api.search(o, t, term, 50, cursor)) {
                    is ApiResult.Ok -> {
                        if (searchTerm == term) {
                            val seen = searchResults.map { it.id }.toSet()
                            searchResults = searchResults + res.value.items.filterNot { it.id in seen }
                            searchNextCursor = res.value.nextCursor
                            offlineCacheActive = false
                        }
                    }
                    is ApiResult.Err -> error = res.message
                }
            } else {
                val folderId = selectedFolderId
                if (folderId != null) {
                    when (val res = app.api.messages(o, t, folderId, 50, cursor)) {
                        is ApiResult.Ok -> {
                            if (selectedFolderId == folderId) {
                                val seen = messages.map { it.id }.toSet()
                                messages = messages + res.value.items.filterNot { it.id in seen }
                                messagesNextCursor = res.value.nextCursor
                                offlineCache.putMessages(folderId, messages, messagesTotal)
                                offlineCacheActive = false
                            }
                        }
                        is ApiResult.Err -> error = res.message
                    }
                }
            }
            loadingMore = false
        }
    }

    fun attachComposerAsync(context: Context, uri: Uri) {
        if (composerUploading || composer == null) return
        if (composerAttachments.size >= 5) {
            error = "You can attach up to 5 files."
            return
        }
        val o = origin
        val t = token() ?: return
        composerUploading = true
        error = null
        scope.launch {
            try {
                val resolver = context.contentResolver
                var displayName = "attachment"
                resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (index >= 0) {
                            val value = cursor.getString(index)
                            if (!value.isNullOrBlank()) displayName = value
                        }
                    }
                }
                val contentType = resolver.getType(uri)?.takeIf { it.isNotBlank() } ?: "application/octet-stream"
                val bytes = withContext(Dispatchers.IO) {
                    resolver.openInputStream(uri)?.use { it.readBytes() }
                }
                if (bytes == null) {
                    error = "Could not read that file."
                    composerUploading = false
                    return@launch
                }
                if (bytes.size > 10 * 1024 * 1024) {
                    error = "Attachments are limited to 10 MB each."
                    composerUploading = false
                    return@launch
                }
                val currentTotal = composerAttachments.sumOf { it.sizeBytes }
                if (currentTotal + bytes.size > 20 * 1024 * 1024) {
                    error = "Attachments total more than 20 MB."
                    composerUploading = false
                    return@launch
                }
                when (val res = app.api.uploadAttachment(o, t, displayName, contentType, bytes)) {
                    is ApiResult.Ok -> composerAttachments = composerAttachments + res.value.upload
                    is ApiResult.Err -> error = res.message
                }
            } catch (_: Exception) {
                error = "Could not read that file."
            }
            composerUploading = false
        }
    }

    fun removeComposerAttachment(id: String) {
        composerAttachments = composerAttachments.filterNot { it.id == id }
    }

    private fun syncSummaryFlags(updated: MessageDetailDto) {
        messages = messages.map { item ->
            if (item.id == updated.id) {
                item.copy(seen = updated.seen, starred = updated.starred, flagged = updated.flagged)
            } else {
                item
            }
        }
        searchResults = searchResults.map { item ->
            if (item.id == updated.id) {
                item.copy(seen = updated.seen, starred = updated.starred, flagged = updated.flagged)
            } else {
                item
            }
        }
    }

    fun toggleStarAsync() {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.updateFlags(o, t, detail.id, UpdateFlagsRequest(starred = !detail.starred))) {
                is ApiResult.Ok -> {
                    val updated = res.value.message
                    selectedMessage = updated
                    syncSummaryFlags(updated)
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun toggleReadAsync() {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        val nextRead = !detail.seen
        error = null
        scope.launch {
            when (val res = app.api.updateFlags(o, t, detail.id, UpdateFlagsRequest(seen = nextRead))) {
                is ApiResult.Ok -> {
                    val updated = res.value.message
                    selectedMessage = updated
                    syncSummaryFlags(updated)
                    folders = folders.map { folder ->
                        if (folder.id == detail.folderId) {
                            val delta = if (nextRead) -1 else 1
                            folder.copy(unreadCount = (folder.unreadCount + delta).coerceAtLeast(0))
                        } else {
                            folder
                        }
                    }
                    if (!nextRead) closeMessage()
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun archiveSelectedAsync() {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.archiveMessage(o, t, detail.id)) {
                is ApiResult.Ok -> {
                    finishMessageAction(detail.id, "Message archived.")
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun deleteSelectedAsync() {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.deleteMessage(o, t, detail.id)) {
                is ApiResult.Ok -> {
                    finishMessageAction(
                        detail.id,
                        if (res.value.trashed) "Message moved to Trash." else "Message deleted.",
                    )
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    private suspend fun finishMessageAction(id: String, notice: String) {
        movePickerOpen = false
        closeMessage()
        messages = messages.filterNot { it.id == id }
        searchResults = searchResults.filterNot { it.id == id }
        sentNotice = notice
        loadFolders()
        delay(4000)
        sentNotice = null
    }

    fun toggleSelection(id: String) {
        selectedIds = if (id in selectedIds) selectedIds - id else selectedIds + id
    }

    fun clearSelection() {
        selectedIds = emptySet()
        movePickerOpen = false
    }

    fun bulkActionAsync(action: String) {
        val ids = selectedIds.toList()
        if (ids.isEmpty()) return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.bulkMessages(o, t, ids, action)) {
                is ApiResult.Ok -> {
                    val result = res.value
                    selectedIds = emptySet()
                    sentNotice = buildString {
                        append(result.updated)
                        append(if (result.updated == 1) " message updated" else " messages updated")
                        if (result.failed > 0) append(" · ${result.failed} failed")
                        append('.')
                    }
                    loadFolders()
                    if (searchTerm.isNotBlank()) searchAsync(searchTerm)
                    delay(4000)
                    sentNotice = null
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun openMovePicker() {
        movePickerOpen = true
    }

    fun closeMovePicker() {
        movePickerOpen = false
    }

    fun moveSelectedAsync(folderId: String) {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        movePickerOpen = false
        error = null
        scope.launch {
            when (val res = app.api.moveMessage(o, t, detail.id, folderId)) {
                is ApiResult.Ok -> finishMessageAction(detail.id, "Message moved.")
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun openSettings() {
        showSettings = true
        pushNotice = null
        settingsNotice = null
        themePreview = null
        newPlainToken = null
        refreshPushSettingsAsync()
        loadUserSettingsAsync()
        loadTemplatesAsync()
        loadTokensAsync()
        loadSessionsAsync()
    }

    fun loadSessionsAsync() {
        val o = origin
        val t = token() ?: return
        scope.launch {
            when (val res = app.api.sessions(o, t)) {
                is ApiResult.Ok -> sessions = res.value.sessions
                is ApiResult.Err -> Unit
            }
        }
    }

    fun revokeSessionAsync(id: String) {
        if (m6Loading) return
        val o = origin
        val t = token() ?: return
        m6Loading = true
        settingsNotice = null
        error = null
        scope.launch {
            when (val res = app.api.revokeSession(o, t, id)) {
                is ApiResult.Ok -> {
                    settingsNotice = "Session signed out."
                    loadSessionsAsync()
                }
                is ApiResult.Err -> error = res.message
            }
            m6Loading = false
        }
    }

    fun loadTemplatesAsync() {
        val o = origin
        val t = token() ?: return
        scope.launch {
            when (val res = app.api.templates(o, t)) {
                is ApiResult.Ok -> templates = res.value.templates
                is ApiResult.Err -> Unit
            }
        }
    }

    fun loadTokensAsync() {
        val o = origin
        val t = token() ?: return
        scope.launch {
            when (val res = app.api.tokens(o, t)) {
                is ApiResult.Ok -> tokens = res.value.tokens
                is ApiResult.Err -> Unit
            }
        }
    }

    fun createTokenAsync(
        name: String,
        tokenScope: String = "full",
        expiresInDays: Int? = null,
    ) {
        if (m6Loading) return
        val trimmed = name.trim()
        if (trimmed.isEmpty()) {
            error = "Enter a token name."
            return
        }
        val o = origin
        val t = token() ?: return
        m6Loading = true
        settingsNotice = null
        error = null
        scope.launch {
            when (val res = app.api.createToken(o, t, trimmed, tokenScope, expiresInDays)) {
                is ApiResult.Ok -> {
                    newPlainToken = res.value.plainToken
                    settingsNotice = "API token created — copy it now; it will not be shown again."
                    loadTokensAsync()
                }
                is ApiResult.Err -> error = res.message
            }
            m6Loading = false
        }
    }

    fun revokeTokenAsync(id: String) {
        if (m6Loading) return
        val o = origin
        val t = token() ?: return
        m6Loading = true
        settingsNotice = null
        error = null
        scope.launch {
            when (val res = app.api.revokeToken(o, t, id)) {
                is ApiResult.Ok -> {
                    settingsNotice = "API token revoked."
                    loadTokensAsync()
                }
                is ApiResult.Err -> error = res.message
            }
            m6Loading = false
        }
    }

    fun createTemplateAsync(name: String, subject: String, body: String, editId: String? = null) {
        if (m6Loading) return
        val trimmed = name.trim()
        if (trimmed.isEmpty()) {
            error = "Enter a template name."
            return
        }
        val o = origin
        val t = token() ?: return
        m6Loading = true
        settingsNotice = null
        error = null
        scope.launch {
            val res = if (editId != null) {
                app.api.updateTemplate(
                    o,
                    t,
                    editId,
                    UpdateTemplateRequest(
                        name = trimmed,
                        subject = subject,
                        body = body,
                    ),
                )
            } else {
                app.api.createTemplate(
                    o,
                    t,
                    CreateTemplateRequest(
                        name = trimmed,
                        subject = subject.ifBlank { null },
                        body = body.ifBlank { null },
                    ),
                )
            }
            when (res) {
                is ApiResult.Ok -> {
                    settingsNotice = if (editId != null) "Template updated." else "Template saved."
                    loadTemplatesAsync()
                }
                is ApiResult.Err -> error = res.message
            }
            m6Loading = false
        }
    }

    fun deleteTemplateAsync(id: String) {
        if (m6Loading) return
        val o = origin
        val t = token() ?: return
        m6Loading = true
        settingsNotice = null
        error = null
        scope.launch {
            when (val res = app.api.deleteTemplate(o, t, id)) {
                is ApiResult.Ok -> {
                    settingsNotice = "Template deleted."
                    loadTemplatesAsync()
                }
                is ApiResult.Err -> error = res.message
            }
            m6Loading = false
        }
    }

    fun snoozeSelectedAsync(minutes: Int) {
        snoozeSelectedInternal(minutes = minutes, until = null)
    }

    fun snoozeSelectedUntilAsync(untilMs: Long) {
        if (untilMs <= System.currentTimeMillis() + 1000) {
            error = "Snooze time must be in the future."
            return
        }
        snoozeSelectedInternal(minutes = null, until = Instant.ofEpochMilli(untilMs).toString())
    }

    private fun snoozeSelectedInternal(minutes: Int?, until: String?) {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.snoozeMessage(o, t, detail.id, minutes, until)) {
                is ApiResult.Ok -> {
                    closeMessage()
                    messages = messages.filterNot { it.id == detail.id }
                    searchResults = searchResults.filterNot { it.id == detail.id }
                    sentNotice = "Message snoozed until ${res.value.snoozeUntil.take(16).replace('T', ' ')} UTC."
                    loadFolders()
                    delay(4500)
                    sentNotice = null
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun unsnoozeSelectedAsync() {
        val detail = selectedMessage ?: return
        val o = origin
        val t = token() ?: return
        error = null
        scope.launch {
            when (val res = app.api.unsnoozeMessage(o, t, detail.id)) {
                is ApiResult.Ok -> {
                    closeMessage()
                    messages = messages.filterNot { it.id == detail.id }
                    searchResults = searchResults.filterNot { it.id == detail.id }
                    sentNotice = "Message returned from Snoozed."
                    loadFolders()
                    delay(4500)
                    sentNotice = null
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun postSettingsNotice(message: String) {
        settingsNotice = message
        scope.launch {
            delay(3000)
            if (settingsNotice == message) settingsNotice = null
        }
    }

    fun exportDataAsync(context: Context) {
        val o = origin
        val t = token() ?: return
        settingsNotice = null
        error = null
        scope.launch {
            when (val res = app.api.exportData(o, t)) {
                is ApiResult.Ok -> {
                    val json = ApiJson.encodeToString(ExportDataDto.serializer(), res.value)
                    val share = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, "MailX export")
                        putExtra(Intent.EXTRA_TEXT, json)
                    }
                    context.startActivity(Intent.createChooser(share, "Share MailX export"))
                    settingsNotice = "Export ready to share."
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun importDataJsonAsync(jsonText: String) {
        val o = origin
        val t = token() ?: return
        settingsNotice = null
        error = null
        val request = try {
            ApiJson.decodeFromString(ImportDataRequest.serializer(), jsonText)
        } catch (_: Exception) {
            error = "Could not import data — check the JSON file."
            return
        }
        scope.launch {
            when (val res = app.api.importData(o, t, request)) {
                is ApiResult.Ok -> {
                    val value = res.value
                    val suffix = if (value.settingsUpdated) " and updated settings" else ""
                    settingsNotice =
                        "Imported ${value.templatesImported} template${if (value.templatesImported == 1) "" else "s"}$suffix."
                    loadUserSettingsAsync()
                    loadTemplatesAsync()
                }
                is ApiResult.Err -> error = res.message
            }
        }
    }

    fun loadUserSettingsAsync() {
        val o = origin
        val t = token() ?: return
        scope.launch { loadUserSettings(o, t) }
    }

    private suspend fun loadUserSettings(o: String, t: String) {
        when (val res = app.api.settings(o, t)) {
            is ApiResult.Ok -> {
                val settings = res.value.settings
                userSettings = settings
                val theme = if (settings.theme == "dark" || settings.theme == "light") settings.theme else "system"
                if (app.prefs.theme() != theme) app.prefs.saveTheme(theme)
            }
            is ApiResult.Err -> Unit
        }
    }

    fun saveUserSettingsAsync(signature: String, theme: String) {
        val o = origin
        val t = token() ?: return
        settingsLoading = true
        settingsNotice = null
        error = null
        scope.launch {
            when (
                val res = app.api.updateSettings(
                    o,
                    t,
                    UpdateSettingsRequest(signature = signature, theme = theme),
                )
            ) {
                is ApiResult.Ok -> {
                    val settings = res.value.settings
                    userSettings = settings
                    app.prefs.saveTheme(settings.theme)
                    themePreview = null
                    settingsNotice = "Settings saved."
                    delay(3000)
                    if (settingsNotice == "Settings saved.") settingsNotice = null
                }
                is ApiResult.Err -> error = res.message
            }
            settingsLoading = false
        }
    }

    fun searchContactsAsync(query: String) {
        val trimmed = query.trim()
        contactsQueryToken += 1
        val tokenAtRequest = contactsQueryToken
        if (trimmed.isEmpty()) {
            contactSuggestions = emptyList()
            return
        }
        val o = origin
        val t = token() ?: return
        scope.launch {
            delay(180)
            if (tokenAtRequest != contactsQueryToken) return@launch
            when (val res = app.api.contacts(o, t, trimmed, 6)) {
                is ApiResult.Ok -> {
                    if (tokenAtRequest == contactsQueryToken) contactSuggestions = res.value.contacts
                }
                is ApiResult.Err -> Unit
            }
        }
    }

    fun clearContactSuggestions() {
        contactsQueryToken += 1
        contactSuggestions = emptyList()
    }

    private var contactsQueryToken = 0

    fun selectAccountAsync(id: String) {
        if (id == account?.id) return
        val selected = accounts.firstOrNull { it.id == id } ?: return
        openRequestSeq += 1
        pendingOpenId = null
        openingMessage = false
        account = selected
        app.prefs.saveActiveAccountId(id)
        folders = emptyList()
        selectedFolderId = null
        messages = emptyList()
        messagesTotal = 0
        selectedMessage = null
        thread = emptyList()
        clearSearch()
        clearSelection()
        error = null
        scope.launch { loadFolders() }
    }

    fun startAddAccount() {
        error = null
        addingAccount = true
        showSettings = false
    }

    fun cancelAddAccount() {
        error = null
        addingAccount = false
    }

    fun saveSettingsFromScreen() {
        settingsNotice = null
    }

    fun closeSettings() {
        showSettings = false
        themePreview = null
    }

    fun updateDynamicAccent(enabled: Boolean) {
        dynamicAccent = enabled
        app.prefs.saveDynamicAccent(enabled)
    }

    fun previewTheme(theme: String) {
        themePreview = when (theme) {
            "dark", "light", "system" -> theme
            else -> "system"
        }
    }

    fun refreshPushSettingsAsync() {
        val o = origin
        val t = token() ?: return
        pushLoading = true
        scope.launch {
            when (val res = app.api.pushSettings(o, t)) {
                is ApiResult.Ok -> pushSettings = res.value.settings
                is ApiResult.Err -> error = res.message
            }
            pushLoading = false
        }
    }

    fun savePushSettingsAsync(
        enabled: Boolean? = null,
        quietStart: String? = null,
        quietEnd: String? = null,
    ) {
        val o = origin
        val t = token() ?: return
        pushLoading = true
        pushNotice = null
        error = null
        scope.launch {
            when (
                val res = app.api.updatePushSettings(
                    o,
                    t,
                    UpdatePushSettingsRequest(enabled = enabled, quietStart = quietStart, quietEnd = quietEnd),
                )
            ) {
                is ApiResult.Ok -> {
                    pushSettings = res.value.settings
                    pushNotice = "Notification settings saved."
                }
                is ApiResult.Err -> error = res.message
            }
            pushLoading = false
        }
    }

    fun sendTestPushAsync() {
        val o = origin
        val t = token() ?: return
        pushLoading = true
        pushNotice = null
        error = null
        scope.launch {
            when (val res = app.api.testPush(o, t)) {
                is ApiResult.Ok -> {
                    pushNotice = when {
                        res.value.sent > 0 && res.value.failed > 0 ->
                            "Test sent to ${res.value.sent} endpoint(s), ${res.value.failed} failed."
                        res.value.sent > 0 -> "Test notification sent to ${res.value.sent} device endpoint(s)."
                        res.value.failed > 0 -> "Test failed for ${res.value.failed} endpoint(s)."
                        else -> "No linked devices yet — connect a UnifiedPush distributor first."
                    }
                }
                is ApiResult.Err -> error = res.message
            }
            pushLoading = false
        }
    }

    fun reconnectPush(context: Context) {
        pushNotice = null
        error = null
        MailXPushService.registerWithDistributor(context)
        scope.launch {
            delay(2500)
            refreshPushSettingsAsync()
        }
    }

    fun pickPushDistributor(context: Context) {
        pushNotice = null
        error = null
        MailXPushService.pickDistributor(context)
        scope.launch {
            delay(2500)
            refreshPushSettingsAsync()
        }
    }

    fun downloadAttachmentAsync(attachment: AttachmentDto) {
        val t = token()
        if (t == null) {
            error = "You are not signed in."
            return
        }
        val manager = app.getSystemService(DownloadManager::class.java)
        if (manager == null) {
            error = "Downloads are unavailable on this device."
            return
        }
        val safeName = attachment.filename
            .replace(Regex("[\\\\/:*?\"<>|]"), "_")
            .ifBlank { "attachment" }
        val request = DownloadManager.Request(
            Uri.parse("${origin.trimEnd('/')}/api/v1/attachments/${attachment.id}"),
        )
            .addRequestHeader("Authorization", "Bearer $t")
            .setTitle(safeName)
            .setDescription("MailX attachment")
            .setMimeType(attachment.contentType.ifBlank { "application/octet-stream" })
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(app, Environment.DIRECTORY_DOWNLOADS, safeName)
        runCatching { manager.enqueue(request) }
            .onSuccess {
                sentNotice = "Downloading $safeName…"
                scope.launch {
                    delay(4000)
                    if (sentNotice == "Downloading $safeName…") sentNotice = null
                }
            }
            .onFailure { error = "Could not start the download." }
    }

    fun openCompose() {
        error = null
        composerAttachments = emptyList()
        composerUploading = false
        val sig = signature
        composer = ComposeDraft(text = if (sig.isNotEmpty()) "\n\n$sig" else "")
    }

    fun closeComposer() {
        if (!sending) {
            composer = null
            composerAttachments = emptyList()
        }
    }

    fun openReply(mode: String) {
        val detail = selectedMessage ?: return
        error = null
        val from = detail.from.firstOrNull()
        val fromLabel = from?.let { if (it.name.isNotBlank()) "${it.name} <${it.email}>" else it.email }.orEmpty()
        val ownEmail = account?.email.orEmpty().lowercase()
        val ccList = if (mode == "replyAll") {
            (detail.to + detail.cc)
                .filter { it.email.lowercase() != ownEmail && it.email.lowercase() != from?.email?.lowercase() }
                .joinToString(", ") { if (it.name.isNotBlank()) "${it.name} <${it.email}>" else it.email }
        } else ""
        val quote = detail.bodyText.orEmpty()
        val body = if (mode == "forward") {
            buildString {
                append("\n\n---------- Forwarded message ----------\n")
                append("From: ").append(fromLabel).append('\n')
                append("Date: ").append(detail.date).append('\n')
                append("Subject: ").append(detail.subject).append('\n')
                append("To: ").append(detail.to.joinToString(", ") { it.email }).append("\n\n")
                append(quote)
            }
        } else {
            buildString {
                append("\n\nOn ").append(detail.date).append(", ").append(fromLabel).append(" wrote:\n")
                quote.split('\n').forEach { append("> ").append(it).append('\n') }
            }
        }
        val subject = if (mode == "forward") {
            if (detail.subject.trim().startsWith("fwd:", ignoreCase = true)) detail.subject else "Fwd: ${detail.subject}"
        } else {
            if (detail.subject.trim().startsWith("re:", ignoreCase = true)) detail.subject else "Re: ${detail.subject}"
        }
        val sig = signature
        composerAttachments = emptyList()
        composerUploading = false
        composer = ComposeDraft(
            title = if (mode == "forward") "Forward" else if (mode == "replyAll") "Reply all" else "Reply",
            to = if (mode == "forward") "" else fromLabel,
            cc = ccList,
            subject = subject,
            text = if (sig.isNotEmpty()) "$sig\n$body" else body,
            inReplyTo = if (mode == "forward") null else detail.messageId,
            draftMessageId = null,
        )
    }

    fun editDraft() {
        val detail = selectedMessage ?: return
        error = null
        fun label(address: AddressDto): String =
            if (address.name.isNotBlank()) "${address.name} <${address.email}>" else address.email
        composerAttachments = emptyList()
        composerUploading = false
        composer = ComposeDraft(
            title = "Edit draft",
            to = detail.to.joinToString(", ") { label(it) },
            cc = detail.cc.joinToString(", ") { label(it) },
            subject = detail.subject,
            text = detail.bodyText.orEmpty(),
            inReplyTo = null,
            draftMessageId = detail.messageId,
        )
    }

    /**
     * Closing the composer saves the draft automatically when there is
     * content or an existing draft was changed. Empty composers just close.
     * On save failure the composer stays open with the error so nothing is lost.
     */
    fun dismissComposerAsync(original: ComposeDraft, current: ComposeDraft) {
        if (sending || savingDraft || composerUploading) return
        val sig = signature
        if (
            original.draftMessageId == null &&
            composerAttachments.isEmpty() &&
            current.to.isBlank() &&
            current.cc.isBlank() &&
            current.subject.isBlank() &&
            (current.text.trim().isEmpty() || current.text.trim() == sig)
        ) {
            error = null
            composer = null
            composerAttachments = emptyList()
            return
        }
        val shouldSave = composerAttachments.isNotEmpty() || MailRules.shouldSaveDraftOnClose(
            existingDraft = original.draftMessageId != null,
            originalTo = original.to,
            originalCc = original.cc,
            originalSubject = original.subject,
            originalText = original.text,
            to = current.to,
            cc = current.cc,
            subject = current.subject,
            text = current.text,
        )
        if (!shouldSave) {
            error = null
            composer = null
            composerAttachments = emptyList()
            return
        }
        val o = origin
        val t = token()
        val acc = account
        if (t == null || acc == null) {
            error = "You are not signed in."
            return
        }
        savingDraft = true
        error = null
        scope.launch {
            val request = SaveDraftRequest(
                accountId = acc.id,
                messageId = original.draftMessageId ?: current.draftMessageId,
                to = current.to.trim().ifBlank { null },
                cc = current.cc.trim().ifBlank { null },
                subject = current.subject,
                text = current.text,
                attachments = composerAttachments.map { UploadRef(it.id) }.ifEmpty { null },
            )
            when (val res = app.api.saveDraft(o, t, request)) {
                is ApiResult.Ok -> {
                    savingDraft = false
                    composer = null
                    composerAttachments = emptyList()
                    sentNotice = "Draft saved to Zoho Drafts."
                    delay(1800)
                    loadFolders()
                    delay(4000)
                    sentNotice = null
                }
                is ApiResult.Err -> {
                    savingDraft = false
                    error = res.message
                }
            }
        }
    }

    fun sendAsync(draft: ComposeDraft) {
        if (sending || composerUploading) return
        val o = origin
        val t = token()
        val acc = account
        if (t == null || acc == null) {
            error = "You are not signed in."
            return
        }
        if (draft.to.trim().isEmpty()) {
            error = "Add at least one recipient."
            return
        }
        sending = true
        error = null
        scope.launch {
            val request = SendMessageRequest(
                accountId = acc.id,
                to = draft.to.trim(),
                cc = draft.cc.trim().ifBlank { null },
                subject = draft.subject,
                text = draft.text,
                attachments = composerAttachments.map { UploadRef(it.id) }.ifEmpty { null },
                inReplyTo = draft.inReplyTo,
                draftMessageId = draft.draftMessageId,
            )
            when (val res = app.api.sendMessage(o, t, request)) {
                is ApiResult.Ok -> {
                    sending = false
                    composer = null
                    composerAttachments = emptyList()
                    sentNotice = "Message sent through Zoho Mail."
                    delay(1800)
                    loadFolders()
                    delay(4000)
                    sentNotice = null
                }
                is ApiResult.Err -> {
                    sending = false
                    error = res.message
                }
            }
        }
    }

    private fun restoreCachedMailbox(snapshot: OfflineSnapshot, fromAccountFetch: Boolean) {
        offlineCacheActive = true
        val cachedAccounts = snapshot.accounts
        if (cachedAccounts.isNotEmpty()) {
            accounts = cachedAccounts
            val saved = app.prefs.activeAccountId()
            account = cachedAccounts.firstOrNull { it.id == saved } ?: cachedAccounts.firstOrNull()
        }
        val acc = account
        if (acc != null) {
            app.prefs.saveActiveAccountId(acc.id)
            val cachedFolders = snapshot.folders[acc.id].orEmpty()
            folders = cachedFolders
            val existing = selectedFolderId?.takeIf { id -> cachedFolders.any { it.id == id } }
            val next = existing
                ?: cachedFolders.firstOrNull { it.role == "inbox" }?.id
                ?: cachedFolders.firstOrNull()?.id
            selectedFolderId = next
            val page = next?.let { snapshot.messages[it] }
            messages = page?.items.orEmpty()
            messagesTotal = page?.total ?: 0
            messagesNextCursor = null
        } else if (!fromAccountFetch) {
            folders = emptyList()
            selectedFolderId = null
            messages = emptyList()
            messagesTotal = 0
        }
    }

    private fun cacheFolderFromCachedFolders(accId: String) {
        val cachedFolders = offlineCache.getFolders(accId).orEmpty()
        folders = cachedFolders
        val existing = selectedFolderId?.takeIf { id -> cachedFolders.any { it.id == id } }
        val next = existing
            ?: cachedFolders.firstOrNull { it.role == "inbox" }?.id
            ?: cachedFolders.firstOrNull()?.id
        selectedFolderId = next
        val page = next?.let { offlineCache.getMessages(it) }
        messages = page?.items.orEmpty()
        messagesTotal = page?.total ?: 0
        messagesNextCursor = null
        offlineCacheActive = true
    }

    suspend fun start() {
        boot = Boot.Checking
        val savedOrigin = app.prefs.origin()
        val savedToken = token()
        if (savedOrigin != null && savedToken != null) {
            // Paint the cached mailbox immediately when available; refresh silently.
            val cachedMe = offlineCache.getMe()
            if (cachedMe != null) {
                me = cachedMe
                boot = Boot.SignedIn
                restoreCachedMailbox(offlineCache.loadSnapshot(), fromAccountFetch = false)
                offlineCacheActive = false
            }
            when (val res = app.api.me(savedOrigin, savedToken)) {
                is ApiResult.Ok -> {
                    me = res.value
                    offlineCache.putMe(res.value)
                    offlineCacheActive = false
                    boot = Boot.SignedIn
                    loadUserSettings(savedOrigin, savedToken)
                    loadAccounts()
                }
                is ApiResult.Err -> {
                    if (res.status == 401) {
                        app.tokens.clear()
                        offlineCache.clear()
                        me = null
                        boot = Boot.SignedOut
                    } else if (cachedMe == null) {
                        error = res.message
                        boot = Boot.SignedOut
                    } else {
                        offlineCacheActive = true
                    }
                }
            }
        } else {
            boot = Boot.SignedOut
        }
    }

    suspend fun signIn(origin: String, email: String, password: String, mfaCode: String? = null) {
        if (busy) return
        busy = true
        error = null
        val deviceName = AuthRules.deviceName(Build.MANUFACTURER, Build.MODEL)
        val code = mfaCode?.trim()?.takeIf { it.isNotEmpty() }
        val totp = code?.takeIf { Regex("^\\d{6}$").matches(it) }
        val recovery = code?.takeIf { totp == null }
        when (val res = app.api.login(origin, email, password, deviceName, totp, recovery)) {
            is ApiResult.Ok -> {
                mfaRequired = false
                val data = res.value
                val issued = data.token
                if (issued == null) {
                    error = "The server did not return a device token."
                } else {
                    app.prefs.saveOrigin(origin)
                    app.prefs.saveEmail(email)
                    app.tokens.saveToken(issued)
                    offlineCache.clear()
                    offlineCacheActive = false
                    me = MeData(data.user, data.session)
                    offlineCache.putMe(MeData(data.user, data.session))
                    loadUserSettings(origin, issued)
                    loadAccounts()
                    boot = Boot.SignedIn
                }
            }
            is ApiResult.Err -> {
                if (res.code == "two_factor_required" || res.code == "invalid_two_factor") {
                    mfaRequired = true
                }
                error = res.message
            }
        }
        busy = false
    }

    suspend fun signOut() {
        if (busy) return
        busy = true
        val t = token()
        if (t != null) {
            app.api.unregisterPush(origin, t, MailXApplication.PUSH_INSTANCE)
            app.api.logout(origin, t)
        }
        MailXPushService.unregisterWithDistributor(app)
        app.tokens.clear()
        offlineCache.clear()
        offlineCacheActive = false
        showSettings = false
        pushSettings = null
        pushNotice = null
        app.pushStatus = "Signed out"
        clearSelection()
        me = null
        accounts = emptyList()
        account = null
        addingAccount = false
        userSettings = null
        settingsNotice = null
        contactSuggestions = emptyList()
        templates = emptyList()
        tokens = emptyList()
        sessions = emptyList()
        newPlainToken = null
        app.prefs.saveActiveAccountId(null)
        folders = emptyList()
        selectedFolderId = null
        messages = emptyList()
        messagesTotal = 0
        openRequestSeq += 1
        pendingOpenId = null
        openingMessage = false
        selectedMessage = null
        error = null
        thread = emptyList()
        composer = null
        sentNotice = null
        boot = Boot.SignedOut
        busy = false
    }

    private suspend fun loadAccounts() {
        val o = origin
        val t = token() ?: return
        when (val res = app.api.accounts(o, t)) {
            is ApiResult.Ok -> {
                val list = res.value.accounts
                accounts = list
                offlineCache.putAccounts(list)
                offlineCacheActive = false
                val saved = app.prefs.activeAccountId()
                val next = list.firstOrNull { it.id == saved } ?: list.firstOrNull()
                account = next
                if (next != null) app.prefs.saveActiveAccountId(next.id)
                if (next == null) {
                    folders = emptyList()
                    selectedFolderId = null
                    messages = emptyList()
                    messagesTotal = 0
                } else {
                    loadFolders()
                }
            }
            is ApiResult.Err -> {
                val cached = offlineCache.getAccounts()
                if (cached.isNotEmpty()) {
                    restoreCachedMailbox(offlineCache.loadSnapshot(), fromAccountFetch = true)
                } else {
                    error = res.message
                }
            }
        }
    }

    suspend fun connectZoho(email: String, password: String) {
        if (busy) return
        busy = true
        error = null
        val o = origin
        val t = token()
        if (t == null) {
            error = "You are not signed in."
            busy = false
            return
        }
        when (val res = app.api.connectAccount(o, t, email, password)) {
            is ApiResult.Ok -> {
                val added = res.value.account
                accounts = accounts.filterNot { it.id == added.id } + added
                account = added
                app.prefs.saveActiveAccountId(added.id)
                addingAccount = false
                folders = emptyList()
                selectedFolderId = null
                messages = emptyList()
                messagesTotal = 0
                messagesNextCursor = null
                selectedMessage = null
                thread = emptyList()
                clearSearch()
                clearSelection()
                busy = false
                loadFolders()
            }
            is ApiResult.Err -> {
                error = res.message
                busy = false
            }
        }
    }

    suspend fun loadFolders() {
        val o = origin
        val t = token() ?: return
        val acc = account ?: return
        when (val res = app.api.folders(o, t, acc.id)) {
            is ApiResult.Ok -> {
                folders = res.value.folders
                offlineCache.putFolders(acc.id, folders)
                offlineCacheActive = false
                val existing = selectedFolderId?.takeIf { id -> folders.any { it.id == id } }
                val next = existing
                    ?: folders.firstOrNull { it.role == "inbox" }?.id
                    ?: folders.firstOrNull()?.id
                selectedFolderId = next
                if (next != null) loadMessages()
            }
            is ApiResult.Err -> {
                if (offlineCache.getFolders(acc.id) != null) {
                    cacheFolderFromCachedFolders(acc.id)
                } else {
                    error = res.message
                }
            }
        }
    }

    suspend fun loadMessages() {
        val o = origin
        val t = token() ?: return
        val folderId = selectedFolderId ?: return
        if (messages.isEmpty()) {
            val cached = offlineCache.getMessages(folderId)
            if (cached != null) {
                messages = cached.items
                messagesTotal = cached.total
                messagesNextCursor = null
            }
        }
        when (val res = app.api.messages(o, t, folderId)) {
            is ApiResult.Ok -> {
                messages = res.value.items
                messagesTotal = res.value.total
                messagesNextCursor = res.value.nextCursor
                offlineCache.putMessages(folderId, res.value.items, res.value.total)
                offlineCacheActive = false
                prefetchDetails(res.value.items.take(6).map { it.id })
            }
            is ApiResult.Err -> {
                val cached = offlineCache.getMessages(folderId)
                if (cached != null) {
                    messages = cached.items
                    messagesTotal = cached.total
                    messagesNextCursor = null
                    offlineCacheActive = true
                    error = null
                } else {
                    error = res.message
                }
            }
        }
    }

    /**
     * Warm recent message details in the background so opening a row shows the
     * cached body immediately instead of a loading bar. Server-side prefetch
     * usually makes these requests instant; uncached ones warm the server too.
     */
    private fun prefetchDetails(ids: List<String>) {
        val o = origin
        val t = token() ?: return
        val targets = ids
            .filter { offlineCache.getDetail(it) == null && prefetchingIds.add(it) }
            .take(6)
        if (targets.isEmpty()) return
        scope.launch {
            try {
                for (id in targets) {
                    if (offlineCache.getDetail(id) == null) {
                        when (val res = app.api.message(o, t, id)) {
                            is ApiResult.Ok -> withContext(Dispatchers.IO) {
                                offlineCache.putDetail(res.value.message)
                            }
                            is ApiResult.Err -> Unit
                        }
                    }
                    prefetchingIds.remove(id)
                }
            } finally {
                targets.forEach { prefetchingIds.remove(it) }
            }
        }
    }

    suspend fun selectFolder(id: String) {
        if (id == selectedFolderId) return
        openRequestSeq += 1
        pendingOpenId = null
        openingMessage = false
        selectedFolderId = id
        selectedMessage = null
        thread = emptyList()
        messages = emptyList()
        messagesTotal = 0
        messagesNextCursor = null
        clearSearch()
        clearSelection()
        error = null
        loadMessages()
    }

    private fun markLocalSeen(id: String, detailFolderId: String) {
        messages = messages.map { if (it.id == id) it.copy(seen = true) else it }
        searchResults = searchResults.map { if (it.id == id) it.copy(seen = true) else it }
        if (detailFolderId.isNotEmpty()) {
            folders = folders.map {
                if (it.id == detailFolderId && it.unreadCount > 0) {
                    it.copy(unreadCount = it.unreadCount - 1)
                } else {
                    it
                }
            }
        }
    }

    suspend fun openMessage(id: String) {
        if (pendingOpenId == id) return
        pendingOpenId = id
        val requestId = ++openRequestSeq
        error = null
        val o = origin
        val t = token()
        if (t == null) {
            if (requestId == openRequestSeq) pendingOpenId = null
            openingMessage = false
            return
        }
        // Show any cached copy instantly (no loading bar); refresh in background.
        val cached = offlineCache.getDetail(id)
        if (cached != null) {
            selectedMessage = cached
            offlineCacheActive = false
            openingMessage = false
        } else {
            openingMessage = true
        }
        thread = emptyList()
        when (val res = app.api.message(o, t, id)) {
            is ApiResult.Ok -> {
                val detail = res.value.message
                withContext(Dispatchers.IO) { offlineCache.putDetail(detail) }
                if (requestId != openRequestSeq) return
                pendingOpenId = null
                selectedMessage = detail
                offlineCacheActive = false
                openingMessage = false
                if (detail.seen) markLocalSeen(id, detail.folderId)
                // Thread and mark-read run in the background so the reader paints now.
                scope.launch {
                    when (val tr = app.api.thread(o, t, id)) {
                        is ApiResult.Ok -> {
                            if (requestId == openRequestSeq && selectedMessage?.id == id) {
                                thread = tr.value.items
                            }
                        }
                        is ApiResult.Err -> Unit
                    }
                }
                if (!detail.seen) {
                    scope.launch {
                        when (val mark = app.api.markRead(o, t, id, true)) {
                            is ApiResult.Ok -> {
                                val updated = mark.value.message
                                withContext(Dispatchers.IO) { offlineCache.putDetail(updated) }
                                if (requestId == openRequestSeq) {
                                    if (selectedMessage?.id == id) selectedMessage = updated
                                    markLocalSeen(id, updated.folderId.ifEmpty { detail.folderId })
                                }
                            }
                            is ApiResult.Err -> Unit
                        }
                    }
                }
            }
            is ApiResult.Err -> {
                if (requestId != openRequestSeq) return
                pendingOpenId = null
                openingMessage = false
                if (cached != null) {
                    offlineCacheActive = true
                    error = null
                } else {
                    error = res.message
                }
            }
        }
    }

    fun closeMessage() {
        openRequestSeq += 1
        pendingOpenId = null
        openingMessage = false
        selectedMessage = null
        thread = emptyList()
    }

    suspend fun refresh() {
        if (refreshing) return
        refreshing = true
        error = null
        val o = origin
        val t = token()
        if (t != null) {
            account?.let { app.api.syncAccount(o, t, it.id) }
            delay(1600)
            loadAccounts()
            if (searchTerm.isNotBlank()) searchAsync(searchTerm)
        }
        refreshing = false
    }
}
