package dev.xeroneon.mailx.data

import kotlinx.serialization.Serializable

@Serializable
data class UserDto(
    val id: String,
    val email: String,
    val displayName: String,
    val role: String,
    val createdAt: String,
)

@Serializable
data class SessionDto(
    val id: String,
    val kind: String,
    val deviceName: String? = null,
    val createdAt: String,
    val lastUsedAt: String,
    val expiresAt: String,
)

@Serializable
data class AuthData(
    val user: UserDto,
    val session: SessionDto,
    val token: String? = null,
)

@Serializable
data class MeData(
    val user: UserDto,
    val session: SessionDto,
)

@Serializable
data class RevokedData(val revoked: Boolean)

@Serializable
data class LoginRequest(
    val email: String,
    val password: String,
    val client: String,
    val deviceName: String? = null,
    val totp: String? = null,
    val recoveryCode: String? = null,
)

@Serializable
data class ConnectRequest(
    val email: String,
    val password: String,
)

@Serializable
data class ReadRequest(val read: Boolean = true)

@Serializable
data class ApiErrorBody(
    val code: String? = null,
    val message: String? = null,
)

@Serializable
data class ApiErrorEnvelope(
    val ok: Boolean = false,
    val error: ApiErrorBody? = null,
)

// ── Mail (M1) ───────────────────────────────────────────────────────────────
@Serializable
data class AddressDto(
    val name: String = "",
    val email: String = "",
)

@Serializable
data class AccountDto(
    val id: String,
    val provider: String = "zoho",
    val email: String,
    val displayName: String = "",
    val imapHost: String = "",
    val imapPort: Int = 993,
    val smtpHost: String = "",
    val smtpPort: Int = 587,
    val lastSyncAt: String? = null,
    val lastSyncError: String? = null,
    val createdAt: String = "",
)

@Serializable
data class FolderDto(
    val id: String,
    val name: String,
    val path: String,
    val role: String = "other",
    val delimiter: String = "/",
    val specialUse: String? = null,
    val unreadCount: Int = 0,
    val totalCount: Int = 0,
    val lastSyncedAt: String? = null,
)

@Serializable
data class AttachmentDto(
    val id: String,
    val filename: String,
    val contentType: String = "application/octet-stream",
    val sizeBytes: Int = 0,
)

@Serializable
data class MessageSummaryDto(
    val id: String,
    val folderId: String,
    val uid: Int = 0,
    val messageId: String? = null,
    val threadId: String? = null,
    val subject: String = "",
    val from: List<AddressDto> = emptyList(),
    val to: List<AddressDto> = emptyList(),
    val date: String = "",
    val snippet: String = "",
    val seen: Boolean = false,
    val starred: Boolean = false,
    val flagged: Boolean = false,
    val hasAttachments: Boolean = false,
    val sizeBytes: Int = 0,
)

@Serializable
data class MessageDetailDto(
    val id: String,
    val folderId: String = "",
    val messageId: String? = null,
    val subject: String = "",
    val from: List<AddressDto> = emptyList(),
    val to: List<AddressDto> = emptyList(),
    val cc: List<AddressDto> = emptyList(),
    val date: String = "",
    val snippet: String = "",
    val seen: Boolean = false,
    val starred: Boolean = false,
    val flagged: Boolean = false,
    val hasAttachments: Boolean = false,
    val bodyText: String? = null,
    val bodyHtml: String? = null,
    val attachments: List<AttachmentDto> = emptyList(),
)

@Serializable
data class AccountsData(val accounts: List<AccountDto> = emptyList())

@Serializable
data class AccountData(val account: AccountDto)

@Serializable
data class FoldersData(val folders: List<FolderDto> = emptyList())

@Serializable
data class MessagesData(
    val items: List<MessageSummaryDto> = emptyList(),
    val total: Int = 0,
    val nextCursor: String? = null,
)

@Serializable
data class MessageData(val message: MessageDetailDto)

@Serializable
data class SyncData(
    val started: Boolean = false,
    val syncing: Boolean = false,
)

// ── Compose + threads (M2) ──────────────────────────────────────────────────
@Serializable
data class UploadRef(val uploadId: String)

@Serializable
data class UploadedAttachmentDto(
    val id: String,
    val filename: String = "",
    val contentType: String = "application/octet-stream",
    val sizeBytes: Int = 0,
    val createdAt: String = "",
)

@Serializable
data class UploadData(val upload: UploadedAttachmentDto)

@Serializable
data class SendMessageRequest(
    val accountId: String,
    val to: String,
    val cc: String? = null,
    val subject: String? = null,
    val text: String,
    val attachments: List<UploadRef>? = null,
    val inReplyTo: String? = null,
    val draftMessageId: String? = null,
)

@Serializable
data class SendResult(
    val sent: Boolean = true,
    val savedToSent: Boolean = true,
)

@Serializable
data class SaveDraftRequest(
    val accountId: String,
    val messageId: String? = null,
    val to: String? = null,
    val cc: String? = null,
    val subject: String? = null,
    val text: String,
    val attachments: List<UploadRef>? = null,
)

@Serializable
data class SaveDraftResult(
    val saved: Boolean = true,
    val messageId: String,
    val replaced: Boolean = false,
)

@Serializable
data class ThreadData(val items: List<MessageSummaryDto> = emptyList())

@Serializable
data class SearchData(
    val items: List<MessageSummaryDto> = emptyList(),
    val total: Int = 0,
    val nextCursor: String? = null,
)

@Serializable
data class UpdateFlagsRequest(
    val seen: Boolean? = null,
    val starred: Boolean? = null,
    val flagged: Boolean? = null,
)

@Serializable
data class MoveResult(
    val moved: Boolean = true,
    val folderId: String = "",
)

@Serializable
data class DeleteResult(
    val deleted: Boolean = true,
    val trashed: Boolean = false,
)

@Serializable
data class MoveRequest(val folderId: String)

@Serializable
data class BulkRequest(
    val ids: List<String>,
    val action: String,
)

@Serializable
data class BulkResult(
    val updated: Int = 0,
    val failed: Int = 0,
)

@Serializable
data class RegisterPushRequest(
    val endpoint: String,
    val instance: String,
    val deviceName: String? = null,
)

@Serializable
data class RegisterPushResult(
    val registered: Boolean = true,
    val endpointCount: Int = 0,
)

@Serializable
data class UnregisterPushResult(
    val unregistered: Boolean = true,
    val endpointCount: Int = 0,
)

@Serializable
data class PushSettingsDto(
    val enabled: Boolean = true,
    val quietStart: String = "22:00",
    val quietEnd: String = "07:00",
    val endpointCount: Int = 0,
    val timezone: String = "America/Los_Angeles",
)

@Serializable
data class PushSettingsData(val settings: PushSettingsDto = PushSettingsDto())

@Serializable
data class UpdatePushSettingsRequest(
    val enabled: Boolean? = null,
    val quietStart: String? = null,
    val quietEnd: String? = null,
)

@Serializable
data class TestPushResult(
    val sent: Int = 0,
    val failed: Int = 0,
)

// ── M5: settings + contacts ────────────────────────────────────────────────
@Serializable
data class UserSettingsDto(
    val signature: String = "",
    val theme: String = "system",
)

@Serializable
data class UserSettingsData(val settings: UserSettingsDto = UserSettingsDto())

@Serializable
data class UpdateSettingsRequest(
    val signature: String? = null,
    val theme: String? = null,
)

@Serializable
data class ContactDto(
    val name: String = "",
    val email: String = "",
    val count: Int = 0,
)

// ── M6: tokens, templates, snooze, export ─────────────────────────────────
@Serializable
data class ApiTokenDto(
    val id: String,
    val name: String = "",
    val prefix: String = "",
    val scope: String = "full",
    val createdAt: String = "",
    val lastUsedAt: String? = null,
    val expiresAt: String? = null,
    val revokedAt: String? = null,
)

@Serializable
data class TokensData(val tokens: List<ApiTokenDto> = emptyList())

@Serializable
data class CreateTokenRequest(
    val name: String,
    val scope: String? = null,
    val expiresInDays: Int? = null,
)

@Serializable
data class CreateTokenData(
    val token: ApiTokenDto,
    val plainToken: String = "",
)

@Serializable
data class RevokeTokenResult(val revoked: Boolean = true)

@Serializable
data class SessionEntryDto(
    val id: String,
    val kind: String = "browser",
    val deviceName: String? = null,
    val createdAt: String = "",
    val lastUsedAt: String = "",
    val expiresAt: String = "",
    val current: Boolean = false,
)

@Serializable
data class SessionsData(val sessions: List<SessionEntryDto> = emptyList())

@Serializable
data class RevokeSessionResult(val revoked: Boolean = true)

@Serializable
data class TemplateDto(
    val id: String,
    val name: String = "",
    val subject: String = "",
    val body: String = "",
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class TemplatesData(val templates: List<TemplateDto> = emptyList())

@Serializable
data class CreateTemplateRequest(
    val name: String,
    val subject: String? = null,
    val body: String? = null,
)

@Serializable
data class UpdateTemplateRequest(
    val name: String? = null,
    val subject: String? = null,
    val body: String? = null,
)

@Serializable
data class ImportDataRequest(
    val settings: UpdateSettingsRequest? = null,
    val templates: List<ExportTemplateDto>? = null,
)

@Serializable
data class ImportDataResult(
    val settingsUpdated: Boolean = false,
    val templatesImported: Int = 0,
)

@Serializable
data class TemplateData(val template: TemplateDto)

@Serializable
data class DeleteTemplateResult(val deleted: Boolean = true)

@Serializable
data class SnoozeRequest(
    val minutes: Int? = null,
    val until: String? = null,
)

@Serializable
data class SnoozeResult(
    val snoozed: Boolean = true,
    val snoozeUntil: String = "",
)

@Serializable
data class UnsnoozeResult(
    val returned: Boolean = true,
    val folderId: String? = null,
)

@Serializable
data class ExportTemplateDto(
    val name: String = "",
    val subject: String = "",
    val body: String = "",
)

@Serializable
data class ExportDataDto(
    val exportedAt: String = "",
    val settings: UserSettingsDto = UserSettingsDto(),
    val templates: List<ExportTemplateDto> = emptyList(),
)

@Serializable
data class ContactsData(val contacts: List<ContactDto> = emptyList())
