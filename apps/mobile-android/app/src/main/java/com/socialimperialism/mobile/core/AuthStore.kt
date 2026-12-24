package com.socialimperialism.mobile.core

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class AuthStore(context: Context) {
    private val prefs = EncryptedSharedPreferences.create(
        context,
        "si_auth",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    private val _token = MutableStateFlow(prefs.getString(KEY_TOKEN, null))
    val token: StateFlow<String?> = _token.asStateFlow()

    private val _projectId = MutableStateFlow(loadProjectId())
    val projectId: StateFlow<String?> = _projectId.asStateFlow()

    private val _projects = MutableStateFlow<List<ProjectRef>>(emptyList())
    val projects: StateFlow<List<ProjectRef>> = _projects.asStateFlow()

    private val _bootstrapped = MutableStateFlow(false)
    val bootstrapped: StateFlow<Boolean> = _bootstrapped.asStateFlow()

    val isAuthenticated: Boolean get() = _token.value != null

    fun setSession(session: SessionResponse) {
        prefs.edit().putString(KEY_TOKEN, session.token).apply()
        _token.value = session.token
        session.project?.id?.let { setProjectId(it) }
    }

    fun clearSession() {
        prefs.edit().remove(KEY_TOKEN).remove(KEY_PROJECT).remove(KEY_CAMPAIGN).apply()
        _token.value = null
        _projectId.value = null
        _projects.value = emptyList()
    }

    suspend fun signOut(api: ApiClient) {
        api.logout()
        clearSession()
    }

    suspend fun deleteAccount(api: ApiClient) {
        api.deleteAccount()
        clearSession()
    }

    fun setProjectId(id: String?) {
        val clean = sanitize(id)
        if (clean == null) {
            prefs.edit().remove(KEY_PROJECT).remove(KEY_CAMPAIGN).apply()
            _projectId.value = null
        } else {
            prefs.edit().putString(KEY_PROJECT, clean).putString(KEY_CAMPAIGN, clean).apply()
            _projectId.value = clean
        }
    }

    suspend fun bootstrap(api: ApiClient) {
        try {
            if (_token.value != null) repairSession(api)
        } catch (_: Exception) {
            clearSession()
        } finally {
            _bootstrapped.value = true
        }
    }

    suspend fun repairSession(api: ApiClient) {
        val me = api.me()
        var list = me.projects.orEmpty()
        if (list.isEmpty()) list = runCatching { api.listProjects() }.getOrDefault(emptyList())
        _projects.value = list
        val stored = sanitize(_projectId.value)
        val active = stored?.takeIf { id -> list.any { it.id == id } }
            ?: sanitize(me.project?.id)
            ?: list.firstOrNull { it.isActive == true }?.id
            ?: list.firstOrNull()?.id
        setProjectId(active)
    }

    suspend fun switchCampaign(api: ApiClient, id: String) {
        try {
            api.activateProject(id)
            repairSession(api)
        } catch (_: Exception) {
            setProjectId(id)
        }
    }

    private fun loadProjectId(): String? {
        val raw = prefs.getString(KEY_PROJECT, null) ?: prefs.getString(KEY_CAMPAIGN, null)
        return sanitize(raw)
    }

    private fun sanitize(id: String?): String? {
        if (id.isNullOrBlank() || id.startsWith("camp_")) return null
        return id
    }

    companion object {
        private const val KEY_TOKEN = "si_token"
        private const val KEY_PROJECT = "si_project_id"
        private const val KEY_CAMPAIGN = "siActiveCampaignId"
    }
}
