package dev.xeroneon.mailx.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>
    data class Err(val message: String, val status: Int? = null, val code: String? = null) : ApiResult<Nothing>
}

val ApiJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(45, TimeUnit.SECONDS)
    .build()

/**
 * MailX `/api/v1` client for the native app. Bearer device tokens ride on
 * every request; responses use the shared `{ok,data}` / `{ok:false,error}`
 * envelope from `@mailx/contract`.
 */
class ApiClient(
    private val http: OkHttpClient = defaultHttpClient(),
    private val json: Json = ApiJson,
) {

    // ── Auth ────────────────────────────────────────────────────────────────

    suspend fun login(
        origin: String,
        email: String,
        password: String,
        deviceName: String,
        totp: String? = null,
        recoveryCode: String? = null,
    ): ApiResult<AuthData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            LoginRequest.serializer(),
            LoginRequest(email.trim(), password, "device", deviceName, totp, recoveryCode),
        )
        executeData(postJson(origin, "/api/v1/auth/login", null, body), AuthData.serializer())
    }

    suspend fun me(origin: String, token: String): ApiResult<MeData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/auth/me", token), MeData.serializer())
    }

    suspend fun logout(origin: String, token: String): ApiResult<RevokedData> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/auth/logout", token, "{}"), RevokedData.serializer())
        }

    // ── Mail accounts + folders ────────────────────────────────────────────

    suspend fun accounts(origin: String, token: String): ApiResult<AccountsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/accounts", token), AccountsData.serializer())
        }

    suspend fun connectAccount(
        origin: String,
        token: String,
        email: String,
        password: String,
    ): ApiResult<AccountData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            ConnectRequest.serializer(),
            ConnectRequest(email.trim(), password),
        )
        executeData(postJson(origin, "/api/v1/accounts", token, body), AccountData.serializer())
    }

    suspend fun syncAccount(origin: String, token: String, accountId: String): ApiResult<SyncData> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/accounts/$accountId/sync", token, "{}"),
                SyncData.serializer(),
            )
        }

    suspend fun folders(origin: String, token: String, accountId: String): ApiResult<FoldersData> =
        withContext(Dispatchers.IO) {
            executeData(
                get(origin, "/api/v1/accounts/$accountId/folders", token),
                FoldersData.serializer(),
            )
        }

    // ── Messages ───────────────────────────────────────────────────────────

    suspend fun messages(
        origin: String,
        token: String,
        folderId: String,
        limit: Int = 50,
        cursor: String? = null,
    ): ApiResult<MessagesData> = withContext(Dispatchers.IO) {
        val cursorQuery = if (cursor == null) "" else "&cursor=${java.net.URLEncoder.encode(cursor, "UTF-8")}"
        executeData(
            get(origin, "/api/v1/folders/$folderId/messages?limit=$limit$cursorQuery", token),
            MessagesData.serializer(),
        )
    }

    suspend fun message(origin: String, token: String, id: String): ApiResult<MessageData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/messages/$id", token), MessageData.serializer())
        }

    suspend fun markRead(
        origin: String,
        token: String,
        id: String,
        read: Boolean = true,
    ): ApiResult<MessageData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(ReadRequest.serializer(), ReadRequest(read))
        executeData(postJson(origin, "/api/v1/messages/$id/read", token, body), MessageData.serializer())
    }

    suspend fun thread(origin: String, token: String, id: String): ApiResult<ThreadData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/messages/$id/thread", token), ThreadData.serializer())
        }

    suspend fun search(
        origin: String,
        token: String,
        query: String,
        limit: Int = 50,
        cursor: String? = null,
    ): ApiResult<SearchData> = withContext(Dispatchers.IO) {
        val encoded = java.net.URLEncoder.encode(query, "UTF-8")
        val cursorQuery = if (cursor == null) "" else "&cursor=${java.net.URLEncoder.encode(cursor, "UTF-8")}"
        executeData(get(origin, "/api/v1/search?q=$encoded&limit=$limit$cursorQuery", token), SearchData.serializer())
    }

    suspend fun updateFlags(
        origin: String,
        token: String,
        id: String,
        request: UpdateFlagsRequest,
    ): ApiResult<MessageData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(UpdateFlagsRequest.serializer(), request)
        executeData(
            methodJson("PATCH", origin, "/api/v1/messages/$id/flags", token, body),
            MessageData.serializer(),
        )
    }

    suspend fun archiveMessage(origin: String, token: String, id: String): ApiResult<MoveResult> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/messages/$id/archive", token, "{}"), MoveResult.serializer())
        }

    suspend fun moveMessage(
        origin: String,
        token: String,
        id: String,
        folderId: String,
    ): ApiResult<MoveResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(MoveRequest.serializer(), MoveRequest(folderId))
        executeData(postJson(origin, "/api/v1/messages/$id/move", token, body), MoveResult.serializer())
    }

    suspend fun bulkMessages(
        origin: String,
        token: String,
        ids: List<String>,
        action: String,
    ): ApiResult<BulkResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(BulkRequest.serializer(), BulkRequest(ids, action))
        executeData(postJson(origin, "/api/v1/messages/bulk", token, body), BulkResult.serializer())
    }

    suspend fun registerPush(
        origin: String,
        token: String,
        request: RegisterPushRequest,
    ): ApiResult<RegisterPushResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(RegisterPushRequest.serializer(), request)
        executeData(postJson(origin, "/api/v1/push/register", token, body), RegisterPushResult.serializer())
    }

    suspend fun unregisterPush(origin: String, token: String, instance: String): ApiResult<UnregisterPushResult> =
        withContext(Dispatchers.IO) {
            val encoded = java.net.URLEncoder.encode(instance, "UTF-8")
            val request = Request.Builder()
                .url("${origin.trimEnd('/')}/api/v1/push/register?instance=$encoded")
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $token")
                .delete()
                .build()
            executeData(request, UnregisterPushResult.serializer())
        }

    suspend fun pushSettings(origin: String, token: String): ApiResult<PushSettingsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/push/settings", token), PushSettingsData.serializer())
        }

    suspend fun updatePushSettings(
        origin: String,
        token: String,
        request: UpdatePushSettingsRequest,
    ): ApiResult<PushSettingsData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(UpdatePushSettingsRequest.serializer(), request)
        executeData(
            methodJson("PUT", origin, "/api/v1/push/settings", token, body),
            PushSettingsData.serializer(),
        )
    }

    suspend fun testPush(origin: String, token: String): ApiResult<TestPushResult> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/push/test", token, "{}"), TestPushResult.serializer())
        }

    suspend fun settings(origin: String, token: String): ApiResult<UserSettingsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/settings", token), UserSettingsData.serializer())
        }

    suspend fun updateSettings(
        origin: String,
        token: String,
        request: UpdateSettingsRequest,
    ): ApiResult<UserSettingsData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(UpdateSettingsRequest.serializer(), request)
        executeData(
            methodJson("PUT", origin, "/api/v1/settings", token, body),
            UserSettingsData.serializer(),
        )
    }

    suspend fun contacts(
        origin: String,
        token: String,
        query: String,
        limit: Int = 6,
    ): ApiResult<ContactsData> = withContext(Dispatchers.IO) {
        val encoded = java.net.URLEncoder.encode(query, "UTF-8")
        executeData(
            get(origin, "/api/v1/contacts?q=$encoded&limit=$limit", token),
            ContactsData.serializer(),
        )
    }

    suspend fun tokens(origin: String, token: String): ApiResult<TokensData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/tokens", token), TokensData.serializer())
        }

    suspend fun createToken(
        origin: String,
        token: String,
        name: String,
        scope: String? = null,
        expiresInDays: Int? = null,
    ): ApiResult<CreateTokenData> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(
                CreateTokenRequest.serializer(),
                CreateTokenRequest(name.trim(), scope, expiresInDays),
            )
            executeData(postJson(origin, "/api/v1/tokens", token, body), CreateTokenData.serializer())
        }

    suspend fun revokeToken(origin: String, token: String, id: String): ApiResult<RevokeTokenResult> =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("$origin/api/v1/tokens/$id")
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $token")
                .delete()
                .build()
            executeData(request, RevokeTokenResult.serializer())
        }

    suspend fun sessions(origin: String, token: String): ApiResult<SessionsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/auth/sessions", token), SessionsData.serializer())
        }

    suspend fun revokeSession(origin: String, token: String, id: String): ApiResult<RevokeSessionResult> =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("$origin/api/v1/auth/sessions/$id")
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $token")
                .delete()
                .build()
            executeData(request, RevokeSessionResult.serializer())
        }

    suspend fun templates(origin: String, token: String): ApiResult<TemplatesData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/templates", token), TemplatesData.serializer())
        }

    suspend fun createTemplate(
        origin: String,
        token: String,
        request: CreateTemplateRequest,
    ): ApiResult<TemplateData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(CreateTemplateRequest.serializer(), request)
        executeData(postJson(origin, "/api/v1/templates", token, body), TemplateData.serializer())
    }

    suspend fun deleteTemplate(origin: String, token: String, id: String): ApiResult<DeleteTemplateResult> =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("$origin/api/v1/templates/$id")
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $token")
                .delete()
                .build()
            executeData(request, DeleteTemplateResult.serializer())
        }

    suspend fun updateTemplate(
        origin: String,
        token: String,
        id: String,
        request: UpdateTemplateRequest,
    ): ApiResult<TemplateData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(UpdateTemplateRequest.serializer(), request)
        executeData(methodJson("PATCH", origin, "/api/v1/templates/$id", token, body), TemplateData.serializer())
    }

    suspend fun uploadAttachment(
        origin: String,
        token: String,
        filename: String,
        contentType: String,
        bytes: ByteArray,
    ): ApiResult<UploadData> = withContext(Dispatchers.IO) {
        val name = java.net.URLEncoder.encode(filename, "UTF-8")
        val type = java.net.URLEncoder.encode(contentType, "UTF-8")
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}/api/v1/uploads?filename=$name&type=$type")
            .header("Accept", "application/json")
            .header("Authorization", "Bearer $token")
            .post(bytes.toRequestBody("application/octet-stream".toMediaType()))
            .build()
        executeData(request, UploadData.serializer())
    }

    suspend fun importData(
        origin: String,
        token: String,
        request: ImportDataRequest,
    ): ApiResult<ImportDataResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(ImportDataRequest.serializer(), request)
        executeData(postJson(origin, "/api/v1/import", token, body), ImportDataResult.serializer())
    }

    suspend fun snoozeMessage(
        origin: String,
        token: String,
        id: String,
        minutes: Int? = null,
        until: String? = null,
    ): ApiResult<SnoozeResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(SnoozeRequest.serializer(), SnoozeRequest(minutes, until))
        executeData(
            postJson(origin, "/api/v1/messages/$id/snooze", token, body),
            SnoozeResult.serializer(),
        )
    }

    suspend fun unsnoozeMessage(origin: String, token: String, id: String): ApiResult<UnsnoozeResult> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/messages/$id/unsnooze", token, "{}"),
                UnsnoozeResult.serializer(),
            )
        }

    suspend fun exportData(origin: String, token: String): ApiResult<ExportDataDto> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/export", token), ExportDataDto.serializer())
        }

    suspend fun deleteMessage(origin: String, token: String, id: String): ApiResult<DeleteResult> =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("${origin.trimEnd('/')}/api/v1/messages/$id")
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $token")
                .delete()
                .build()
            executeData(request, DeleteResult.serializer())
        }

    suspend fun sendMessage(
        origin: String,
        token: String,
        request: SendMessageRequest,
    ): ApiResult<SendResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(SendMessageRequest.serializer(), request)
        executeData(postJson(origin, "/api/v1/messages/send", token, body), SendResult.serializer())
    }

    suspend fun saveDraft(
        origin: String,
        token: String,
        request: SaveDraftRequest,
    ): ApiResult<SaveDraftResult> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(SaveDraftRequest.serializer(), request)
        executeData(postJson(origin, "/api/v1/drafts", token, body), SaveDraftResult.serializer())
    }

    // ── Plumbing ───────────────────────────────────────────────────────────

    private fun get(origin: String, path: String, token: String): Request {
        return Request.Builder()
            .url("${origin.trimEnd('/')}$path")
            .header("Accept", "application/json")
            .header("Authorization", "Bearer $token")
            .get()
            .build()
    }

    private fun postJson(origin: String, path: String, token: String?, body: String): Request {
        return methodJson("POST", origin, path, token, body)
    }

    private fun methodJson(method: String, origin: String, path: String, token: String?, body: String): Request {
        val builder = Request.Builder()
            .url("${origin.trimEnd('/')}$path")
            .header("Accept", "application/json")
            .method(method, body.toRequestBody("application/json".toMediaType()))
        if (token != null) builder.header("Authorization", "Bearer $token")
        return builder.build()
    }

    private fun <T> executeData(request: Request, serializer: KSerializer<T>): ApiResult<T> {
        return try {
            http.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                val root = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
                val ok = root?.get("ok")?.jsonPrimitive?.booleanOrNull == true
                if (!response.isSuccessful || root == null || !ok) {
                    val envelope = root?.let {
                        runCatching { json.decodeFromJsonElement(ApiErrorEnvelope.serializer(), it) }
                            .getOrNull()
                    }
                    val message = envelope?.error?.message ?: "Request failed (${response.code})"
                    ApiResult.Err(message, response.code, envelope?.error?.code)
                } else {
                    val data = root["data"]
                    if (data == null) {
                        ApiResult.Err("Unexpected response from the server.")
                    } else {
                        ApiResult.Ok(json.decodeFromJsonElement(serializer, data))
                    }
                }
            }
        } catch (e: IOException) {
            ApiResult.Err("Can't reach the server. Check the URL and your connection.")
        } catch (e: Exception) {
            ApiResult.Err(e.message ?: "Something went wrong.")
        }
    }
}
