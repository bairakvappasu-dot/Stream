package com.example.provider

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class SpidyStorage(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("spidy_stream_store_v2", Context.MODE_PRIVATE)

    companion object {
        private const val KEY_REPOS = "saved_repos"
        private const val KEY_INSTALLED = "installed_plugins"
        private const val KEY_ACTIVE_PLUGIN = "active_plugin_id"
        private const val KEY_WATCHLIST = "watchlist"
        private const val KEY_HISTORY = "playback_history"
        private const val KEY_SETTINGS = "app_settings"
    }

    fun getSettings(): AppSettings {
        val raw = prefs.getString(KEY_SETTINGS, null) ?: return AppSettings()
        return runCatching {
            val obj = JSONObject(raw)
            AppSettings.normalize(
                AppSettings(
                    themeMode = obj.optString("themeMode", "dark"),
                    defaultPlaybackSpeed = obj.optDouble("defaultPlaybackSpeed", 1.0).toFloat(),
                    seekIncrementSec = obj.optInt("seekIncrementSec", 10),
                    autoPlayNext = obj.optBoolean("autoPlayNext", true),
                    rememberPosition = obj.optBoolean("rememberPosition", true),
                    defaultResizeMode = obj.optInt("defaultResizeMode", 0),
                    preferredQuality = obj.optString("preferredQuality", "auto"),
                    playerGesturesEnabled = obj.optBoolean("playerGesturesEnabled", true),
                    defaultSubtitlesEnabled = obj.optBoolean("defaultSubtitlesEnabled", true),
                    decoderMode = obj.optString("decoderMode", "auto"),
                    audioBoostPercent = obj.optInt("audioBoostPercent", 100),
                    backgroundPlay = obj.optBoolean("backgroundPlay", true),
                    autoFrameRate = obj.optBoolean("autoFrameRate", true),
                )
            )
        }.getOrDefault(AppSettings())
    }

    fun saveSettings(settings: AppSettings): AppSettings {
        val clean = AppSettings.normalize(settings)
        val obj = JSONObject().apply {
            put("themeMode", clean.themeMode)
            put("defaultPlaybackSpeed", clean.defaultPlaybackSpeed.toDouble())
            put("seekIncrementSec", clean.seekIncrementSec)
            put("autoPlayNext", clean.autoPlayNext)
            put("rememberPosition", clean.rememberPosition)
            put("defaultResizeMode", clean.defaultResizeMode)
            put("preferredQuality", clean.preferredQuality)
            put("playerGesturesEnabled", clean.playerGesturesEnabled)
            put("defaultSubtitlesEnabled", clean.defaultSubtitlesEnabled)
            put("decoderMode", clean.decoderMode)
            put("audioBoostPercent", clean.audioBoostPercent)
            put("backgroundPlay", clean.backgroundPlay)
            put("autoFrameRate", clean.autoFrameRate)
        }
        prefs.edit().putString(KEY_SETTINGS, obj.toString()).apply()
        return clean
    }

    fun resetSettings(): AppSettings = saveSettings(AppSettings())

    fun getRepos(): List<SavedRepo> {
        val raw = prefs.getString(KEY_REPOS, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i -> parseRepo(arr.optJSONObject(i)) }
        }.getOrDefault(emptyList())
    }

    fun saveRepos(repos: List<SavedRepo>) {
        val arr = JSONArray()
        repos.forEach { arr.put(repoToJson(it)) }
        prefs.edit().putString(KEY_REPOS, arr.toString()).apply()
    }

    fun getInstalledPlugins(): List<InstalledPluginState> {
        val raw = prefs.getString(KEY_INSTALLED, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i -> parseInstalled(arr.optJSONObject(i)) }
        }.getOrDefault(emptyList())
    }

    fun saveInstalledPlugins(list: List<InstalledPluginState>) {
        val arr = JSONArray()
        list.forEach { arr.put(installedToJson(it)) }
        prefs.edit().putString(KEY_INSTALLED, arr.toString()).apply()
    }

    fun getActivePluginId(): String? = prefs.getString(KEY_ACTIVE_PLUGIN, null)

    fun setActivePluginId(id: String?) {
        prefs.edit().putString(KEY_ACTIVE_PLUGIN, id).apply()
    }

    fun getWatchlist(): List<WatchlistEntry> {
        val raw = prefs.getString(KEY_WATCHLIST, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val obj = arr.optJSONObject(i) ?: return@mapNotNull null
                val item = parseMediaItem(obj.optJSONObject("item")) ?: return@mapNotNull null
                WatchlistEntry(item = item, addedAt = obj.optLong("addedAt", 0L))
            }
        }.getOrDefault(emptyList())
    }

    fun saveWatchlist(list: List<WatchlistEntry>) {
        val arr = JSONArray()
        list.forEach { w ->
            arr.put(JSONObject().apply {
                put("item", mediaItemToJson(w.item))
                put("addedAt", w.addedAt)
            })
        }
        prefs.edit().putString(KEY_WATCHLIST, arr.toString()).apply()
    }

    fun getHistory(): List<PlaybackHistoryEntry> {
        val raw = prefs.getString(KEY_HISTORY, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val obj = arr.optJSONObject(i) ?: return@mapNotNull null
                PlaybackHistoryEntry(
                    mediaUrl = obj.optString("mediaUrl"),
                    episodeUrl = obj.optString("episodeUrl"),
                    title = obj.optString("title"),
                    posterUrl = obj.optString("posterUrl").takeIf { it.isNotBlank() },
                    providerId = obj.optString("providerId"),
                    providerName = obj.optString("providerName"),
                    positionMs = obj.optLong("positionMs", 0L),
                    durationMs = obj.optLong("durationMs", 0L),
                    updatedAt = obj.optLong("updatedAt", 0L),
                )
            }.sortedByDescending { it.updatedAt }
        }.getOrDefault(emptyList())
    }

    fun saveHistory(list: List<PlaybackHistoryEntry>) {
        val arr = JSONArray()
        list.take(80).forEach { h ->
            arr.put(JSONObject().apply {
                put("mediaUrl", h.mediaUrl)
                put("episodeUrl", h.episodeUrl)
                put("title", h.title)
                put("posterUrl", h.posterUrl ?: "")
                put("providerId", h.providerId)
                put("providerName", h.providerName)
                put("positionMs", h.positionMs)
                put("durationMs", h.durationMs)
                put("updatedAt", h.updatedAt)
            })
        }
        prefs.edit().putString(KEY_HISTORY, arr.toString()).apply()
    }

    private fun pluginToJson(p: RepoPluginEntry): JSONObject = JSONObject().apply {
        put("internalName", p.internalName)
        put("name", p.name)
        put("url", p.url)
        put("version", p.version)
        put("apiVersion", p.apiVersion)
        put("language", p.language)
        put("description", p.description)
        put("iconUrl", p.iconUrl ?: "")
        put("tvTypes", JSONArray(p.tvTypes))
        put("authors", JSONArray(p.authors))
        put("status", p.status)
        put("isStremioAddon", p.isStremioAddon)
    }

    private fun parsePlugin(obj: JSONObject?): RepoPluginEntry? {
        obj ?: return null
        val url = obj.optString("url").trim()
        val internalName = obj.optString("internalName").trim()
        val name = obj.optString("name").ifBlank { internalName }
        if (url.isBlank() || internalName.isBlank()) return null
        return RepoPluginEntry(
            internalName = internalName,
            name = name,
            url = url,
            version = obj.optInt("version", 1),
            apiVersion = obj.optInt("apiVersion", 1),
            language = obj.optString("language", "multi"),
            description = obj.optString("description"),
            iconUrl = obj.optString("iconUrl").takeIf { it.isNotBlank() },
            tvTypes = jsonArrayStrings(obj.optJSONArray("tvTypes")),
            authors = jsonArrayStrings(obj.optJSONArray("authors")),
            status = obj.optInt("status", 1),
            isStremioAddon = obj.optBoolean("isStremioAddon", false),
        )
    }

    private fun repoToJson(r: SavedRepo): JSONObject = JSONObject().apply {
        put("url", r.url)
        put("name", r.name)
        put("description", r.description)
        put("iconUrl", r.iconUrl ?: "")
        put("manifestVersion", r.manifestVersion)
        put("addedAt", r.addedAt)
        put("plugins", JSONArray().apply { r.plugins.forEach { put(pluginToJson(it)) } })
    }

    private fun parseRepo(obj: JSONObject?): SavedRepo? {
        obj ?: return null
        val url = obj.optString("url").trim()
        if (url.isBlank()) return null
        val arr = obj.optJSONArray("plugins") ?: JSONArray()
        val plugins = (0 until arr.length()).mapNotNull { parsePlugin(arr.optJSONObject(it)) }
        return SavedRepo(
            url = url,
            name = obj.optString("name", "Extension Repo"),
            description = obj.optString("description"),
            iconUrl = obj.optString("iconUrl").takeIf { it.isNotBlank() },
            manifestVersion = obj.optInt("manifestVersion", 1),
            plugins = plugins,
            addedAt = obj.optLong("addedAt", 0L),
        )
    }

    private fun installedToJson(s: InstalledPluginState): JSONObject = JSONObject().apply {
        put("plugin", pluginToJson(s.plugin))
        put("repoUrl", s.repoUrl)
        put("localPath", s.localPath ?: "")
        put("enabled", s.enabled)
        put("installedAt", s.installedAt)
        put("loadError", s.loadError ?: "")
    }

    private fun parseInstalled(obj: JSONObject?): InstalledPluginState? {
        obj ?: return null
        val plugin = parsePlugin(obj.optJSONObject("plugin")) ?: return null
        return InstalledPluginState(
            plugin = plugin,
            repoUrl = obj.optString("repoUrl"),
            localPath = obj.optString("localPath").takeIf { it.isNotBlank() },
            enabled = obj.optBoolean("enabled", true),
            installedAt = obj.optLong("installedAt", 0L),
            loadError = obj.optString("loadError").takeIf { it.isNotBlank() },
        )
    }

    private fun mediaItemToJson(m: MediaItem): JSONObject = JSONObject().apply {
        put("id", m.id)
        put("title", m.title)
        put("url", m.url)
        put("posterUrl", m.posterUrl ?: "")
        put("backdropUrl", m.backdropUrl ?: "")
        put("year", m.year ?: -1)
        put("kind", m.kind)
        put("rating", m.rating ?: -1.0)
        put("badge", m.badge ?: "")
        put("providerId", m.providerId)
        put("providerName", m.providerName)
    }

    private fun parseMediaItem(obj: JSONObject?): MediaItem? {
        obj ?: return null
        val url = obj.optString("url").trim()
        val title = obj.optString("title").trim()
        if (url.isBlank() || title.isBlank()) return null
        val yearVal = obj.optInt("year", -1)
        val ratingVal = obj.optDouble("rating", -1.0)
        return MediaItem(
            id = obj.optString("id", url),
            title = title,
            url = url,
            posterUrl = obj.optString("posterUrl").takeIf { it.isNotBlank() },
            backdropUrl = obj.optString("backdropUrl").takeIf { it.isNotBlank() },
            year = if (yearVal > 0) yearVal else null,
            kind = obj.optString("kind", "movie"),
            rating = if (ratingVal >= 0.0) ratingVal else null,
            badge = obj.optString("badge").takeIf { it.isNotBlank() },
            providerId = obj.optString("providerId"),
            providerName = obj.optString("providerName"),
        )
    }

    private fun jsonArrayStrings(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
    }
}
