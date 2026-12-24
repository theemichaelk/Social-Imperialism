package com.socialimperialism.mobile.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.socialimperialism.mobile.core.ApiClient
import com.socialimperialism.mobile.core.AuthStore
import com.socialimperialism.mobile.core.BillingGate
import com.socialimperialism.mobile.core.SITheme
import com.socialimperialism.mobile.ui.SIScreenBg
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(auth: AuthStore, api: ApiClient, billing: BillingGate) {
    val plan by billing.plan.collectAsState()
    val projectId by auth.projectId.collectAsState()
    var showPaywall by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var deleteError by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) { billing.refresh() }

    if (showPaywall) {
        PaywallScreen(billing)
        TextButton(onClick = { showPaywall = false }, modifier = Modifier.padding(16.dp)) {
            Text("← Back to Settings", color = SITheme.Accent)
        }
        return
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { if (!deleting) confirmDelete = false },
            title = { Text("Delete Account") },
            text = {
                Text("This permanently deletes your Social Imperialism account, sessions, and workspace data. This cannot be undone.")
            },
            confirmButton = {
                TextButton(
                    enabled = !deleting,
                    onClick = {
                        scope.launch {
                            deleting = true
                            deleteError = ""
                            try {
                                auth.deleteAccount(api)
                                confirmDelete = false
                            } catch (e: Exception) {
                                deleteError = e.message ?: "Could not delete account. Please try again."
                                confirmDelete = false
                            } finally {
                                deleting = false
                            }
                        }
                    },
                ) {
                    Text(if (deleting) "Deleting…" else "Delete Account", color = SITheme.Warn)
                }
            },
            dismissButton = {
                TextButton(enabled = !deleting, onClick = { confirmDelete = false }) {
                    Text("Cancel")
                }
            },
        )
    }

    SIScreenBg {
        Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Settings", color = SITheme.Text, fontWeight = FontWeight.Bold)
            Text("Billing", color = SITheme.Accent, fontWeight = FontWeight.SemiBold)
            plan?.let {
                Text("Plan: ${it.planName ?: it.plan}", color = SITheme.Text)
                Text("Status: ${it.status}", color = SITheme.Muted)
                it.priceLabel?.let { p -> Text("Price: $p", color = SITheme.Muted) }
            }
            OutlinedButton(onClick = { scope.launch { billing.refresh() } }) { Text("Refresh billing") }
            OutlinedButton(onClick = { showPaywall = true }) { Text("Manage subscription") }
            Spacer(Modifier.height(8.dp))
            Text("Account", color = SITheme.Accent, fontWeight = FontWeight.SemiBold)
            projectId?.let { Text("Campaign: $it", color = SITheme.Muted) }
            TextButton(onClick = { scope.launch { auth.signOut(api) } }) {
                Text("Sign out", color = SITheme.Warn)
            }
            TextButton(onClick = { confirmDelete = true }, enabled = !deleting) {
                Text(if (deleting) "Deleting…" else "Delete Account", color = SITheme.Warn)
            }
            if (deleteError.isNotBlank()) {
                Text(deleteError, color = SITheme.Warn)
            }
        }
    }
}
