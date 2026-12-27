package dev.xeroneon.mailx.data

import kotlinx.serialization.Serializable
import java.io.File

@Serializable
data class CachedFolderPage(
    val items: List<MessageSummaryDto> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class OfflineSnapshot(
    val me: MeData? = null,
    val accounts: List<AccountDto> = emptyList(),
    val folders: Map<String, List<FolderDto>> = emptyMap(),
    val messages: Map<String, CachedFolderPage> = emptyMap(),
    val details: Map<String, MessageDetailDto> = emptyMap(),
)

/**
 * Small JSON read cache for offline reading (M9). Pure file-backed so it can be
 * unit-tested on the JVM; bounded (per-folder summaries, recent message bodies,
 * attachments metadata only).
 */
class OfflineCache(private val file: File) {
    private var snapshot: OfflineSnapshot = loadFromDisk()

    private fun loadFromDisk(): OfflineSnapshot {
        if (!file.exists()) return OfflineSnapshot()
        return runCatching {
            ApiJson.decodeFromString(OfflineSnapshot.serializer(), file.readText())
        }.getOrDefault(OfflineSnapshot())
    }

    private fun persist() {
        runCatching {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, "${file.name}.tmp")
            tmp.writeText(ApiJson.encodeToString(OfflineSnapshot.serializer(), snapshot))
            if (!tmp.renameTo(file)) {
                file.writeText(tmp.readText())
                tmp.delete()
            }
        }
    }

    @Synchronized
    fun putMe(me: MeData) {
        snapshot = snapshot.copy(me = me)
        persist()
    }

    @Synchronized
    fun putAccounts(accounts: List<AccountDto>) {
        val sameAccounts = snapshot.accounts.map { it.id }.toSet() == accounts.map { it.id }.toSet()
        snapshot = snapshot.copy(
            accounts = accounts,
            messages = if (sameAccounts) snapshot.messages else emptyMap(),
            details = if (sameAccounts) snapshot.details else emptyMap(),
        )
        persist()
    }

    @Synchronized
    fun putFolders(accountId: String, folders: List<FolderDto>) {
        snapshot = snapshot.copy(folders = snapshot.folders + (accountId to folders))
        persist()
    }

    @Synchronized
    fun putMessages(folderId: String, items: List<MessageSummaryDto>, total: Int) {
        val bounded = items.take(100)
        snapshot = snapshot.copy(messages = snapshot.messages + (folderId to CachedFolderPage(bounded, total)))
        persist()
    }

    @Synchronized
    fun putDetail(detail: MessageDetailDto) {
        val details = snapshot.details.toMutableMap()
        details[detail.id] = detail
        while (details.size > 80) {
            val oldest = details.keys.firstOrNull() ?: break
            details.remove(oldest)
        }
        snapshot = snapshot.copy(details = details)
        persist()
    }

    @Synchronized
    fun loadSnapshot(): OfflineSnapshot = snapshot

    @Synchronized
    fun getMe(): MeData? = snapshot.me

    @Synchronized
    fun getAccounts(): List<AccountDto> = snapshot.accounts

    @Synchronized
    fun getFolders(accountId: String): List<FolderDto>? = snapshot.folders[accountId]

    @Synchronized
    fun getMessages(folderId: String): CachedFolderPage? = snapshot.messages[folderId]

    @Synchronized
    fun getDetail(id: String): MessageDetailDto? = snapshot.details[id]

    /** Simple offline search across cached summaries + opened message bodies. */
    @Synchronized
    fun search(query: String, limit: Int = 40): List<MessageSummaryDto> {
        val terms = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (terms.isEmpty()) return emptyList()
        val byId = LinkedHashMap<String, MessageSummaryDto>()
        for (page in snapshot.messages.values) {
            for (item in page.items) byId.putIfAbsent(item.id, item)
        }
        return byId.values
            .filter { item ->
                val detail = snapshot.details[item.id]
                val haystack = buildString {
                    append(item.subject).append(' ')
                    item.from.forEach { append(it.name).append(' ').append(it.email).append(' ') }
                    append(item.snippet).append(' ')
                    detail?.let { d ->
                        append(d.bodyText.orEmpty()).append(' ')
                        d.attachments.forEach { append(it.filename).append(' ') }
                    }
                }.lowercase()
                terms.all { haystack.contains(it) }
            }
            .sortedByDescending { it.date }
            .take(limit)
    }

    @Synchronized
    fun clear() {
        snapshot = OfflineSnapshot()
        runCatching { if (file.exists()) file.delete() }
    }
}
