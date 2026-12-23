package com.socialimperialism.mobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.socialimperialism.mobile.ui.SISkeleton
import com.socialimperialism.mobile.ui.SIStatusPill
import com.socialimperialism.mobile.ui.copyToClipboard
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.socialimperialism.mobile.core.ApiClient
import com.socialimperialism.mobile.core.ApiClient.Companion.stringify
import com.socialimperialism.mobile.core.AuthStore
import com.socialimperialism.mobile.core.BillingGate
import com.socialimperialism.mobile.core.LinkedAccount
import com.socialimperialism.mobile.core.SITheme
import com.socialimperialism.mobile.ui.CampaignBar
import com.socialimperialism.mobile.ui.SICard
import com.socialimperialism.mobile.ui.SIEmptyState
import com.socialimperialism.mobile.ui.SIErrorBanner
import com.socialimperialism.mobile.ui.SIPrimaryButton
import com.socialimperialism.mobile.ui.SIScreenBg
import com.socialimperialism.mobile.ui.SITextField
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun MoreHubScreen(auth: AuthStore, billing: BillingGate, onOpen: (String) -> Unit) {
    val items = listOf(
        "campaigns" to "Campaigns",
        "accounts" to "Account Hub",
        "calendar" to "Calendar",
        "library" to "Content Library",
        "vault" to "Prompt Vault",
        "brand" to "Brand Brain",
        "keywords" to "Keywords",
        "engage" to "Engagement",
        "design" to "Design Studio",
        "video" to "Video Studio",
        "seo" to "SEO Tools",
        "analytics" to "Analytics & Leads",
        "scheduler" to "Scheduler",
        "settings" to "Settings",
    )
    SIScreenBg {
        LazyColumn(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Text("More", color = SITheme.Text, fontWeight = FontWeight.Bold, fontSize = 22.sp) }
            item { CampaignBar(auth) { onOpen("campaigns") } }
            items(items) { (id, label) ->
                SICard(Modifier.clickable { onOpen(id) }) {
                    Text(label, color = SITheme.Text)
                }
            }
        }
    }
}

@Composable
fun CampaignsScreen(auth: AuthStore, api: ApiClient) {
    var name by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val projects = auth.projects.collectAsState().value
    val active = auth.projectId.collectAsState().value
    LaunchedEffect(Unit) { runCatching { auth.repairSession(api) } }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Campaigns", color = SITheme.Text, fontWeight = FontWeight.Bold)
            if (projects.isEmpty()) SIEmptyState("No campaigns", "Create a brand campaign to scope this workspace.")
            projects.forEach { p ->
                SICard(Modifier.clickable { scope.launch { auth.switchCampaign(api, p.id) } }) {
                    Text(p.displayName, color = SITheme.Text)
                    Text(if (p.id == active) "Active" else (p.domain ?: p.id), color = SITheme.Muted, fontSize = 12.sp)
                }
            }
            SITextField(name, { name = it }, "New campaign name")
            SIPrimaryButton("Create campaign", name.isNotBlank()) {
                scope.launch {
                    try {
                        val created = api.createProject(name.trim())
                        api.activateProject(created.id)
                        auth.repairSession(api)
                        name = ""
                        message = "Campaign created."
                    } catch (e: Exception) {
                        message = e.message ?: "Create failed"
                    }
                }
            }
            if (message.isNotBlank()) Text(message, color = SITheme.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
fun AccountsScreen(auth: AuthStore, api: ApiClient) {
    var accounts by remember { mutableStateOf<List<LinkedAccount>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var platform by remember { mutableStateOf("LinkedIn") }
    var handle by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun load() {
        scope.launch {
            try { accounts = api.invokeLinkedAccounts(); error = "" }
            catch (e: Exception) { error = e.message ?: "Load failed" }
        }
    }
    LaunchedEffect(Unit) { load() }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Account Hub", color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SIErrorBanner(error) { load() }
            if (accounts.isEmpty() && error.isBlank()) SIEmptyState("No linked accounts", "Save a handle for this campaign.")
            accounts.forEach { acc ->
                SICard {
                    Text(acc.platform ?: "Social", color = SITheme.Accent, fontSize = 12.sp)
                    Text(acc.name ?: acc.handle ?: acc.stableId, color = SITheme.Text)
                    TextButton(onClick = {
                        scope.launch {
                            runCatching { api.invokeRaw("unlink-account", listOf(acc.stableId)) }
                            load()
                        }
                    }) { Text("Disconnect", color = SITheme.Danger) }
                }
            }
            SITextField(platform, { platform = it }, "Platform")
            SITextField(handle, { handle = it }, "Handle")
            SIPrimaryButton("Save account", handle.isNotBlank()) {
                scope.launch {
                    try {
                        api.invokeRaw("link-account", listOf(mapOf("platform" to platform, "username" to handle, "handle" to handle, "method" to "credentials")))
                        handle = ""
                        message = "Account saved."
                        load()
                    } catch (e: Exception) { message = e.message ?: "Link failed" }
                }
            }
            if (message.isNotBlank()) Text(message, color = SITheme.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
fun CalendarScreen(auth: AuthStore, api: ApiClient) {
    var posts by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    val scope = rememberCoroutineScope()
    val projectId = auth.projectId.collectAsState().value
    fun load() {
        scope.launch {
            loading = true
            try {
                val data = api.invokeJSON("get-scheduled-posts")
                val arr = data as? JSONArray ?: JSONArray()
                posts = (0 until arr.length()).map { arr.getJSONObject(it) }
                    .sortedBy { it.optString("timestamp").ifBlank { it.optString("scheduleTime") } }
                error = ""
            } catch (e: Exception) { error = e.message ?: "Load failed" }
            loading = false
        }
    }
    LaunchedEffect(projectId) { load() }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Calendar", color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            TextButton(onClick = { load() }) { Text("Refresh", color = SITheme.Accent) }
            SIErrorBanner(error) { load() }
            if (loading) SISkeleton(3)
            if (!loading && posts.isEmpty()) SIEmptyState("Nothing scheduled", "Schedule a post from Create.")
            posts.forEach { post ->
                SICard {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(post.optString("platform", "Social"), color = SITheme.Accent, fontSize = 12.sp)
                        SIStatusPill(post.optString("status", "scheduled"))
                    }
                    Text(post.optString("content"), color = SITheme.Text, fontSize = 13.sp)
                    Text(post.optString("timestamp").ifBlank { post.optString("scheduleTime") }, color = SITheme.Muted, fontSize = 12.sp)
                    val id = post.optString("id")
                    if (id.isNotBlank()) {
                        TextButton(onClick = {
                            scope.launch {
                                runCatching { api.invokeRaw("publish-scheduled-post-now", listOf(id)) }
                                message = "Published"
                                load()
                            }
                        }) { Text("Publish now", color = SITheme.Accent) }
                        TextButton(onClick = {
                            scope.launch {
                                runCatching { api.invokeRaw("delete-scheduled-post", listOf(id)) }
                                message = "Removed"
                                load()
                            }
                        }) { Text("Remove", color = SITheme.Danger) }
                    }
                }
            }
            if (message.isNotBlank()) Text(message, color = SITheme.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
fun LibraryScreen(auth: AuthStore, api: ApiClient) {
    var assets by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var query by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val projectId = auth.projectId.collectAsState().value
    fun load() {
        scope.launch {
            loading = true
            try {
                val data = api.invokeJSON("get-content-library")
                val arr = when (data) {
                    is JSONObject -> data.optJSONArray("assets") ?: JSONArray()
                    is JSONArray -> data
                    else -> JSONArray()
                }
                assets = (0 until arr.length()).map { arr.getJSONObject(it) }
                error = ""
            } catch (e: Exception) { error = e.message ?: "Load failed" }
            loading = false
        }
    }
    LaunchedEffect(projectId) { load() }
    val filtered = assets.filter {
        val hay = "${it.optString("title")} ${it.optString("body")} ${it.optString("content")}".lowercase()
        query.isBlank() || hay.contains(query.lowercase())
    }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Library", color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SITextField(query, { query = it }, "Search library…")
            TextButton(onClick = { load() }) { Text("Refresh", color = SITheme.Accent) }
            SIErrorBanner(error) { load() }
            if (loading) SISkeleton(3)
            if (!loading && filtered.isEmpty()) SIEmptyState("No matching assets", "Save a caption or clear search.")
            filtered.forEach { asset ->
                SICard {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(asset.optString("title").ifBlank { asset.optString("name", "Asset") }, color = SITheme.Text)
                        SIStatusPill(asset.optString("type", "item"))
                    }
                    Text(asset.optString("body").ifBlank { asset.optString("content") }, color = SITheme.Muted, fontSize = 12.sp)
                    TextButton(onClick = {
                        copyToClipboard(context, asset.optString("body").ifBlank { asset.optString("content") })
                        message = "Copied"
                    }) { Text("Copy", color = SITheme.Accent) }
                    val id = asset.optString("id")
                    if (id.isNotBlank()) {
                        TextButton(onClick = {
                            scope.launch {
                                runCatching { api.invokeRaw("delete-content-asset", listOf(mapOf("id" to id))) }
                                load()
                            }
                        }) { Text("Delete", color = SITheme.Danger) }
                    }
                }
            }
            if (message.isNotBlank()) Text(message, color = SITheme.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
fun KeywordsScreen(auth: AuthStore, api: ApiClient) {
    var term by remember { mutableStateOf("") }
    var dump by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun load() {
        scope.launch {
            try { dump = stringify(api.invokeJSON("get-keywords")); error = "" }
            catch (e: Exception) { error = e.message ?: "Load failed" }
        }
    }
    LaunchedEffect(Unit) { load() }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Keywords", color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SIErrorBanner(error) { load() }
            SICard { Text(dump.ifBlank { "No keywords yet" }, color = SITheme.Text, fontSize = 12.sp) }
            SITextField(term, { term = it }, "Add keyword")
            SIPrimaryButton("Save keyword", term.isNotBlank()) {
                scope.launch {
                    api.invokeRaw("save-keywords", listOf(mapOf("merge" to true, "keywords" to listOf(mapOf("term" to term.trim())))))
                    term = ""
                    load()
                }
            }
        }
    }
}

@Composable
fun BrandScreen(auth: AuthStore, api: ApiClient) {
    var brandName by remember { mutableStateOf("") }
    var tone by remember { mutableStateOf("") }
    var audience by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        runCatching {
            val o = api.invokeJSON("get-brand-guidelines") as? JSONObject ?: JSONObject()
            brandName = o.optString("brandName")
            tone = o.optString("tone")
            audience = o.optString("audience")
            description = o.optString("description")
        }
    }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Brand Brain", color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SITextField(brandName, { brandName = it }, "Brand name")
            SITextField(tone, { tone = it }, "Tone")
            SITextField(audience, { audience = it }, "Audience")
            SITextField(description, { description = it }, "Description")
            SIPrimaryButton("Save brand brain") {
                scope.launch {
                    try {
                        api.invokeRaw("save-brand-guidelines", listOf(mapOf(
                            "brandName" to brandName, "tone" to tone, "audience" to audience, "description" to description,
                        )))
                        message = "Saved."
                    } catch (e: Exception) { message = e.message ?: "Save failed" }
                }
            }
            if (message.isNotBlank()) Text(message, color = SITheme.Muted)
        }
    }
}

@Composable
fun DesignScreen(auth: AuthStore, api: ApiClient) {
    ActionDumpScreen(auth, api, "Design Studio", "Headline") { input ->
        val templates = api.invokeJSON("get-design-templates")
        val render = api.invokeJSON("render-design-post", listOf(mapOf("templateId" to "promo-bold", "fields" to mapOf("headline" to input, "cta" to "Learn more"))))
        JSONObject().put("templates", templates).put("render", render).toString(2)
    }
}

@Composable
fun VideoScreen(auth: AuthStore, api: ApiClient) {
    ActionDumpScreen(auth, api, "Video Studio", "Video brief") { input ->
        val config = api.invokeJSON("get-imperial-video-studio-config")
        val pipeline = api.invokeJSON("run-imperial-video-pipeline", listOf(mapOf("pipelineId" to "social-explainer", "brief" to input, "quick" to true)))
        JSONObject().put("config", config).put("pipeline", pipeline).toString(2)
    }
}

@Composable
fun SeoScreen(auth: AuthStore, api: ApiClient) {
    ActionDumpScreen(auth, api, "SEO Tools", "Query or URL") { input ->
        val tools = api.invokeJSON("get-seo-tools-list")
        val run = if (input.isBlank()) tools else api.invokeJSON("run-seo-tool", listOf(mapOf("toolId" to "serp", "payload" to mapOf("query" to input))))
        stringify(run)
    }
}

@Composable
fun AnalyticsScreen(auth: AuthStore, api: ApiClient) {
    JsonChannelScreen(auth, api, "Analytics", "get-dashboard-stats")
}

@Composable
fun SchedulerScreen(auth: AuthStore, api: ApiClient) {
    JsonChannelScreen(auth, api, "Scheduler", "get-background-run-status")
}

@Composable
fun JsonChannelScreen(auth: AuthStore, api: ApiClient, title: String, channel: String) {
    var dump by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun load() {
        scope.launch {
            try { dump = stringify(api.invokeJSON(channel)); error = "" }
            catch (e: Exception) { error = e.message ?: "Load failed" }
        }
    }
    LaunchedEffect(channel) { load() }
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SIErrorBanner(error) { load() }
            if (dump.isBlank() && error.isBlank()) SIEmptyState("Nothing here yet", "Pull campaign data from the API.")
            else SICard { Text(dump, color = SITheme.Text, fontSize = 12.sp) }
        }
    }
}

@Composable
fun ActionDumpScreen(
    auth: AuthStore,
    api: ApiClient,
    title: String,
    placeholder: String,
    run: suspend (String) -> String,
) {
    var input by remember { mutableStateOf("") }
    var dump by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    SIScreenBg {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = SITheme.Text, fontWeight = FontWeight.Bold)
            CampaignBar(auth) {}
            SIErrorBanner(error)
            SITextField(input, { input = it }, placeholder)
            SIPrimaryButton("Run") {
                scope.launch {
                    try { dump = run(input); error = "" }
                    catch (e: Exception) { error = e.message ?: "Request failed" }
                }
            }
            if (dump.isNotBlank()) SICard { Text(dump, color = SITheme.Text, fontSize = 12.sp) }
        }
    }
}
