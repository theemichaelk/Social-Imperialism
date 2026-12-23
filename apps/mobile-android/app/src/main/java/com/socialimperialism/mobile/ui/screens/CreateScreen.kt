package com.socialimperialism.mobile.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.socialimperialism.mobile.core.ApiClient
import com.socialimperialism.mobile.core.BillingGate
import com.socialimperialism.mobile.core.LinkedAccount
import com.socialimperialism.mobile.core.SITheme
import com.socialimperialism.mobile.ui.SIPrimaryButton
import com.socialimperialism.mobile.ui.SIScreenBg
import com.socialimperialism.mobile.ui.SISkeleton
import com.socialimperialism.mobile.ui.SIStatusPill
import com.socialimperialism.mobile.ui.SITextField
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.temporal.ChronoUnit

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateScreen(api: ApiClient, billing: BillingGate) {
    if (billing.needsPaywall) {
        PaywallScreen(billing)
        return
    }

    var prompt by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }
    var accounts by remember { mutableStateOf<List<LinkedAccount>>(emptyList()) }
    var selectedIds by remember { mutableStateOf(setOf<String>()) }
    var hoursAhead by remember { mutableStateOf("1") }
    var status by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var fetching by remember { mutableStateOf(true) }
    val scope = rememberCoroutineScope()

    fun load() {
        scope.launch {
            fetching = true
            try {
                accounts = api.invokeLinkedAccounts()
                if (selectedIds.isEmpty()) selectedIds = accounts.firstOrNull()?.stableId?.let { setOf(it) } ?: emptySet()
            } catch (e: Exception) {
                status = e.message ?: "Failed to load accounts"
            }
            fetching = false
        }
    }

    LaunchedEffect(Unit) { load() }

    fun selectedAccounts() = accounts.filter { selectedIds.contains(it.stableId) }.ifEmpty { accounts.take(1) }

    SIScreenBg {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Create", color = SITheme.Text, fontWeight = FontWeight.Bold)
            TextButton(onClick = { load() }) { Text("Refresh accounts", color = SITheme.Accent) }
            if (fetching) SISkeleton(3)
            if (accounts.isEmpty() && !fetching) {
                Text("Link an account in Account Hub, then return here.", color = SITheme.Muted, fontSize = 12.sp)
            } else {
                SIStatusPill("${selectedIds.size} selected")
                accounts.forEach { acc ->
                    val on = selectedIds.contains(acc.stableId)
                    FilterChip(
                        selected = on,
                        onClick = {
                            selectedIds = if (on) selectedIds - acc.stableId else selectedIds + acc.stableId
                        },
                        label = { Text("${acc.platform ?: "?"} — ${acc.name ?: acc.handle ?: acc.stableId}") },
                    )
                }
            }
            SITextField(prompt, { prompt = it }, "Topic or brief for AI…")
            OutlinedButton(onClick = {
                scope.launch {
                    loading = true
                    try {
                        content = api.invokeText("generate-ai", listOf("Write a social post: ${prompt.ifBlank { content }}"))
                        status = "Draft ready"
                    } catch (e: Exception) { status = e.message ?: "Error" }
                    loading = false
                }
            }) { Text("Generate with AI") }
            OutlinedTextField(
                value = content,
                onValueChange = { content = it },
                modifier = Modifier.fillMaxWidth().height(160.dp),
                colors = OutlinedTextFieldDefaults.colors(focusedTextColor = SITheme.Text, unfocusedTextColor = SITheme.Text, focusedContainerColor = SITheme.Panel, unfocusedContainerColor = SITheme.Panel),
            )
            SITextField(hoursAhead, { hoursAhead = it }, "Schedule hours from now")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = {
                    scope.launch {
                        loading = true
                        try {
                            content = api.invokeText("generate-ai", listOf("Enhance this social post: $content"))
                            status = "Enhanced"
                        } catch (e: Exception) { status = e.message ?: "Error" }
                        loading = false
                    }
                }) { Text("AI Enhance") }
                OutlinedButton(onClick = {
                    val targets = selectedAccounts()
                    if (targets.isEmpty()) return@OutlinedButton
                    scope.launch {
                        loading = true
                        try {
                            val hours = hoursAhead.toLongOrNull() ?: 1L
                            val whenIso = Instant.now().plus(hours, ChronoUnit.HOURS).toString()
                            targets.forEach { acc ->
                                api.invokeRaw("schedule-post", listOf(mapOf(
                                    "platform" to (acc.platform ?: "LinkedIn"),
                                    "accountId" to acc.stableId,
                                    "content" to content,
                                    "scheduleTime" to whenIso,
                                )))
                            }
                            status = "Scheduled ${targets.size} post(s) for +${hours}h"
                        } catch (e: Exception) { status = e.message ?: "Error" }
                        loading = false
                    }
                }) { Text("Schedule") }
            }
            SIPrimaryButton(if (loading) "Publishing…" else "Publish Now", !loading && content.isNotBlank()) {
                val targets = selectedAccounts()
                if (targets.isEmpty()) return@SIPrimaryButton
                scope.launch {
                    loading = true
                    status = "Publishing…"
                    try {
                        val notes = targets.map { acc ->
                            val res = api.invoke<com.socialimperialism.mobile.core.PublishResult>("publish-post", listOf(mapOf(
                                "accountId" to acc.stableId,
                                "platform" to (acc.platform ?: "LinkedIn"),
                                "content" to content,
                                "hasMedia" to false,
                                "humanLike" to false,
                            )))
                            if (res.success == false) res.error ?: "Failed" else "Published ${acc.platform}"
                        }
                        status = notes.joinToString(" · ")
                    } catch (e: Exception) { status = e.message ?: "Error" }
                    loading = false
                }
            }
            if (status.isNotBlank()) Text(status, color = SITheme.Muted, fontSize = 12.sp)
        }
    }
}
