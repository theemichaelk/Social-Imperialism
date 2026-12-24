package com.socialimperialism.mobile.core

import com.socialimperialism.mobile.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class ApiException(message: String) : Exception(message)

class ApiClient(private val auth: AuthStore) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val jsonType = "application/json".toMediaType()

    suspend fun login(email: String, password: String): SessionResponse = withContext(Dispatchers.IO) {
        val body = JSONObject().put("email", email).put("password", password)
        decodeSession(post("/api/auth/login", body, auth = false))
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        runCatching { post("/api/auth/logout", JSONObject(), auth = true) }
    }

    suspend fun deleteAccount() = withContext(Dispatchers.IO) {
        delete("/api/auth/account", auth = true)
    }

    suspend fun me(): MeResponse = withContext(Dispatchers.IO) {
        val json = JSONObject(get("/api/auth/me", auth = true))
        MeResponse(
            project = json.optJSONObject("project")?.let { decodeProject(it) },
            projects = json.optJSONArray("projects")?.let { arr ->
                (0 until arr.length()).mapNotNull { decodeProject(arr.getJSONObject(it)) }
            },
            email = json.optJSONObject("user")?.optString("email"),
        )
    }

    suspend fun listProjects(): List<ProjectRef> = withContext(Dispatchers.IO) {
        val json = JSONObject(get("/api/orgs/projects", auth = true))
        val arr = json.optJSONArray("projects") ?: JSONArray()
        (0 until arr.length()).mapNotNull { decodeProject(arr.getJSONObject(it)) }
    }

    suspend fun createProject(name: String): ProjectRef = withContext(Dispatchers.IO) {
        val json = JSONObject(post("/api/orgs/projects", JSONObject().put("name", name).put("brandName", name), auth = true))
        decodeProject(json.getJSONObject("project")) ?: throw ApiException("Could not create campaign")
    }

    suspend fun activateProject(id: String) = withContext(Dispatchers.IO) {
        post("/api/orgs/projects/$id/activate", JSONObject(), auth = true)
        auth.setProjectId(id)
    }

    suspend fun invokeJSON(channel: String, args: List<Any> = emptyList()): Any? = withContext(Dispatchers.IO) {
        val json = JSONObject(post("/api/invoke/$channel", JSONObject().put("args", toJsonArray(args)), auth = true))
        json.opt("data")
    }

    suspend fun invokeText(channel: String, args: List<Any> = emptyList()): String {
        return stringify(invokeJSON(channel, args))
    }

    suspend fun invokeRaw(channel: String, args: List<Any> = emptyList()): JSONObject = withContext(Dispatchers.IO) {
        JSONObject(post("/api/invoke/$channel", JSONObject().put("args", toJsonArray(args)), auth = true))
    }

    suspend inline fun <reified T> invoke(
        channel: String,
        args: List<Any> = emptyList(),
        noinline onCheckout: ((String) -> Unit)? = null,
    ): T = withContext(Dispatchers.IO) {
        val json = invokeRaw(channel, args)
        val data = json.opt("data")
        val checkout = when (data) {
            is JSONObject -> data.optString("checkoutUrl")
            else -> json.optString("checkoutUrl")
        }
        if (!checkout.isNullOrBlank()) onCheckout?.invoke(checkout)
        @Suppress("UNCHECKED_CAST")
        when (T::class) {
            String::class -> stringify(data) as T
            DashboardStats::class -> decodeDashboard(data) as T
            VaultResponse::class -> decodeVault(data) as T
            LoadPromptResponse::class -> decodeLoadPrompt(data) as T
            BillingPlan::class -> decodeBilling(data) as T
            CheckoutResult::class -> decodeCheckout(data) as T
            PublishResult::class -> decodePublish(data) as T
            else -> throw ApiException("Unsupported invoke decode: ${T::class}")
        }
    }

    suspend fun invokeLinkedAccounts(): List<LinkedAccount> = withContext(Dispatchers.IO) {
        val data = invokeJSON("get-linked-accounts")
        val arr = data as? JSONArray ?: JSONArray()
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            val id = o.optString("id").ifBlank { o.optString("accountId") }
            LinkedAccount(
                id = id,
                accountId = o.optString("accountId").ifBlank { id },
                platform = o.optString("platform"),
                name = o.optString("name"),
                handle = o.optString("handle").ifBlank { o.optString("username") },
            )
        }
    }

    suspend fun invokeEngagementQueue(): List<EngagementQueueItem> = withContext(Dispatchers.IO) {
        val data = invokeJSON("get-engagement-queue")
        decodeEngagementList(data as? JSONArray ?: JSONArray())
    }

    private fun get(path: String, auth: Boolean): String {
        val req = baseRequest(path, auth).get().build()
        return execute(req, auth, path, null, allowRetry = true)
    }

    private fun post(path: String, body: JSONObject, auth: Boolean): String {
        val req = baseRequest(path, auth)
            .post(body.toString().toRequestBody(jsonType))
            .build()
        return execute(req, auth, path, body, allowRetry = true)
    }

    private fun delete(path: String, auth: Boolean): String {
        val req = baseRequest(path, auth)
            .delete()
            .build()
        return execute(req, auth, path, null, allowRetry = false)
    }

    private fun baseRequest(path: String, auth: Boolean): Request.Builder {
        val builder = Request.Builder()
            .url(BuildConfig.API_BASE + path)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
        if (auth) {
            val token = this.auth.token.value ?: throw ApiException("Not authenticated")
            builder.header("Authorization", "Bearer $token")
            this.auth.projectId.value?.takeUnless { it.startsWith("camp_") }?.let {
                builder.header("x-project-id", it)
            }
        }
        return builder
    }

    private fun execute(req: Request, authed: Boolean, path: String, retryBody: JSONObject?, allowRetry: Boolean): String {
        val res = client.newCall(req).execute()
        val text = res.body?.string() ?: "{}"
        if (res.code == 401) {
            if (authed && !path.contains("/api/auth/login")) auth.clearSession()
            val err = try { JSONObject(text).optString("error", "Session expired") } catch (_: Exception) { "Session expired" }
            throw ApiException(err)
        }
        if (!res.isSuccessful) {
            val err = try { JSONObject(text).optString("error", res.message) } catch (_: Exception) { res.message }
            if (authed && allowRetry && err.contains("project not found", ignoreCase = true)) {
                auth.setProjectId(null)
                kotlinx.coroutines.runBlocking { auth.repairSession(this@ApiClient) }
                val retry = if (req.method == "GET") {
                    baseRequest(path, true).get().build()
                } else {
                    baseRequest(path, true).post((retryBody ?: JSONObject()).toString().toRequestBody(jsonType)).build()
                }
                return execute(retry, true, path, retryBody, allowRetry = false)
            }
            if (allowRetry && (res.code == 503 || res.code == 502 || res.code == 429)) {
                Thread.sleep(400)
                return execute(req, authed, path, retryBody, allowRetry = false)
            }
            throw ApiException(err)
        }
        return text
    }

    private fun decodeSession(text: String): SessionResponse {
        val json = JSONObject(text)
        val token = json.optString("token").ifBlank { json.optJSONObject("data")?.optString("token") ?: "" }
        if (token.isBlank()) throw ApiException(json.optString("error", "Login failed"))
        val project = json.optJSONObject("project") ?: json.optJSONObject("data")?.optJSONObject("project")
        return SessionResponse(token, project?.let { decodeProject(it) })
    }

    private fun decodeProject(o: JSONObject): ProjectRef? {
        val id = o.optString("id")
        if (id.isBlank() || id.startsWith("camp_")) return null
        return ProjectRef(
            id = id,
            name = o.optString("name"),
            brandName = o.optString("brandName"),
            domain = o.optString("domain"),
            description = o.optString("description"),
            isActive = o.optBoolean("isActive"),
        )
    }

    fun decodeDashboard(data: Any?): DashboardStats {
        val o = data as? JSONObject ?: JSONObject()
        return DashboardStats(
            totalPosts = o.optInt("totalPosts"),
            aiDrafts = o.optInt("aiDrafts"),
            totalEngagement = o.optInt("totalEngagement"),
            activeKeywords = o.optInt("activeKeywords"),
            linkedAccounts = o.optInt("linkedAccounts"),
            scheduled = o.optInt("scheduled"),
            workerStatus = o.optString("workerStatus"),
            autoRulesEnabled = o.optBoolean("autoRulesEnabled"),
            leadsGenerated = o.optInt("leadsGenerated"),
        )
    }

    fun decodeVault(data: Any?): VaultResponse {
        val o = data as? JSONObject ?: JSONObject()
        val arr = o.optJSONArray("prompts") ?: JSONArray()
        val prompts = (0 until arr.length()).map { i ->
            val p = arr.getJSONObject(i)
            VaultPrompt(p.optString("id"), p.optString("title"), p.optString("body"), p.optString("feature"))
        }
        return VaultResponse(prompts, o.optInt("total"))
    }

    fun decodeLoadPrompt(data: Any?) = LoadPromptResponse(
        success = (data as? JSONObject)?.optBoolean("success"),
        prompt = (data as? JSONObject)?.optString("prompt"),
        item = null,
    )

    fun decodeBilling(data: Any?): BillingPlan {
        val o = data as? JSONObject ?: JSONObject()
        return BillingPlan(o.optString("plan"), o.optString("planName"), o.optString("status"), o.optString("priceLabel"), o.optString("billingEmail"))
    }

    fun decodeCheckout(data: Any?) = CheckoutResult(
        success = (data as? JSONObject)?.optBoolean("success"),
        checkoutUrl = (data as? JSONObject)?.optString("checkoutUrl"),
        error = (data as? JSONObject)?.optString("error"),
    )

    fun decodePublish(data: Any?) = PublishResult(
        success = (data as? JSONObject)?.optBoolean("success"),
        error = (data as? JSONObject)?.optString("error"),
    )

    private fun decodeEngagementList(arr: JSONArray): List<EngagementQueueItem> =
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            EngagementQueueItem(o.optString("id", "q$i"), o.optString("platform"), o.optString("content"), o.optString("action"), o.optString("status"))
        }

    private fun toJsonArray(args: List<Any>): JSONArray {
        val argsJson = JSONArray()
        args.forEach { arg ->
            argsJson.put(toJsonValue(arg))
        }
        return argsJson
    }

    private fun mapToJson(map: Map<*, *>): JSONObject {
        val o = JSONObject()
        map.forEach { (k, v) -> o.put(k.toString(), toJsonValue(v)) }
        return o
    }

    private fun toJsonValue(value: Any?): Any? = when (value) {
        null -> JSONObject.NULL
        is Map<*, *> -> mapToJson(value)
        is List<*> -> JSONArray().also { arr -> value.forEach { arr.put(toJsonValue(it)) } }
        else -> value
    }

    companion object {
        fun stringify(value: Any?): String = when (value) {
            null, JSONObject.NULL -> ""
            is String -> value
            is JSONObject -> value.optString("text").ifBlank {
                value.optString("content").ifBlank { value.optString("prompt").ifBlank { value.toString(2) } }
            }
            else -> value.toString()
        }
    }
}
