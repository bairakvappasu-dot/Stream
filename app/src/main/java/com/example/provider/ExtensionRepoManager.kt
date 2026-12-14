package com.example.provider

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.net.URI

object ExtensionRepoManager {
    fun normalizeRepoUrl(rawInput: String): String {
        var clean = rawInput.trim()
        if (clean.startsWith("stremio://", ignoreCase = true)) {
            clean = "https://" + clean.removePrefix("stremio://")
        }
        if (clean.isNotEmpty() && !clean.contains("://")) {
            clean = "https://$clean"
        }
        val ghBlob = Regex("^https?://github\\.com/([^/]+)/([^/]+)/blob/([^/]+)/(.+)$", RegexOption.IGNORE_CASE)
            .find(clean)
        if (ghBlob != null) {
            val (user, repo, branch, path) = ghBlob.destructured
            clean = "https://raw.githubusercontent.com/$user/$repo/$branch/$path"
        }
        return clean
    }

    suspend fun fetchRepo(rawUrl: String): SavedRepo {
        val cleanUrl = normalizeRepoUrl(rawUrl)
        if (!SecurityGuard.isSafeUrl(cleanUrl, requireHttps = true)) {
            throw IllegalArgumentException("Security Shield blocked URL: valid HTTPS URL required.")
        }
        val body = HttpHelper.getString(cleanUrl).trim()
        if (body.isEmpty()) {
            throw IllegalStateException("Empty response from $cleanUrl")
        }
        val parsed = JSONTokener(body).nextValue()

        // Case 1: Direct array of plugins (e.g. plugins.json)
        if (parsed is JSONArray) {
            val plugins = parsePluginArray(parsed, cleanUrl)
            val host = runCatching { URI(cleanUrl).host }.getOrNull() ?: "Extension Repo"
            return SavedRepo(
                url = cleanUrl,
                name = "Plugin List ($host)",
                plugins = plugins,
            )
        }

        if (parsed !is JSONObject) {
            throw IllegalArgumentException("Invalid JSON format at $cleanUrl")
        }

        // Case 2: CloudStream repo JSON with pluginLists (e.g. CNC.json)
        val pluginLists = parsed.optJSONArray("pluginLists")
        if (pluginLists != null && pluginLists.length() > 0) {
            val collected = mutableListOf<RepoPluginEntry>()
            for (i in 0 until pluginLists.length().coerceAtMost(10)) {
                val listUrlRaw = pluginLists.optString(i).trim()
                if (listUrlRaw.isBlank()) continue
                val listUrl = resolveRelativeUrl(cleanUrl, listUrlRaw)
                if (!SecurityGuard.isSafeUrl(listUrl, requireHttps = true)) continue
                val listBody = HttpHelper.getString(listUrl).trim()
                val listJson = JSONTokener(listBody).nextValue()
                when (listJson) {
                    is JSONArray -> collected.addAll(parsePluginArray(listJson, listUrl))
                    is JSONObject -> {
                        listJson.optJSONArray("plugins")?.let { arr ->
                            collected.addAll(parsePluginArray(arr, listUrl))
                        }
                    }
                }
            }
            return SavedRepo(
                url = cleanUrl,
                name = SecurityGuard.sanitizeText(parsed.optString("name")).ifBlank { "CloudStream Repo" },
                description = SecurityGuard.sanitizeText(parsed.optString("description")),
                iconUrl = parsed.optString("iconUrl").takeIf { SecurityGuard.isSafeUrl(it) },
                manifestVersion = parsed.optInt("manifestVersion", 1),
                plugins = collected.distinctBy { it.internalName },
            )
        }

        // Case 3: CloudStream repo JSON with inline plugins array
        val inlinePlugins = parsed.optJSONArray("plugins")
        if (inlinePlugins != null) {
            return SavedRepo(
                url = cleanUrl,
                name = SecurityGuard.sanitizeText(parsed.optString("name")).ifBlank { "Extension Repo" },
                description = SecurityGuard.sanitizeText(parsed.optString("description")),
                iconUrl = parsed.optString("iconUrl").takeIf { SecurityGuard.isSafeUrl(it) },
                manifestVersion = parsed.optInt("manifestVersion", 1),
                plugins = parsePluginArray(inlinePlugins, cleanUrl),
            )
        }

        // Case 4: Genuine Stremio addon manifest JSON
        if (parsed.has("catalogs") || parsed.has("resources")) {
            val addonName = SecurityGuard.sanitizeText(parsed.optString("name")).ifBlank { "Stremio Addon" }
            val internal = parsed.optString("id")
                .ifBlank { addonName.lowercase().replace(Regex("[^a-z0-9]+"), "-") }
            val entry = RepoPluginEntry(
                internalName = "stremio:$internal",
                name = addonName,
                url = cleanUrl,
                version = 1,
                apiVersion = 1,
                language = "multi",
                description = SecurityGuard.sanitizeText(parsed.optString("description")),
                iconUrl = parsed.optString("logo").takeIf { SecurityGuard.isSafeUrl(it) },
                tvTypes = listOf("Movie", "TvSeries"),
                isStremioAddon = true,
            )
            return SavedRepo(
                url = cleanUrl,
                name = addonName,
                description = entry.description,
                iconUrl = entry.iconUrl,
                manifestVersion = 1,
                plugins = listOf(entry),
            )
        }

        throw IllegalArgumentException("Unrecognized repository JSON. Expected CloudStream pluginLists/plugins or Stremio manifest.")
    }

    private fun parsePluginArray(arr: JSONArray, sourceUrl: String): List<RepoPluginEntry> {
        val list = mutableListOf<RepoPluginEntry>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val rawUrl = obj.optString("url").trim()
            if (rawUrl.isBlank()) continue
            val resolvedUrl = resolveRelativeUrl(sourceUrl, rawUrl)
            if (!SecurityGuard.isSafeUrl(resolvedUrl, requireHttps = true)) continue

            val rawName = SecurityGuard.sanitizeText(obj.optString("name"))
                .ifBlank { SecurityGuard.sanitizeText(obj.optString("internalName")) }
                .ifBlank { "Plugin ${i + 1}" }
            val internal = obj.optString("internalName").trim()
                .ifBlank { rawName.lowercase().replace(Regex("[^a-z0-9]+"), "-") }

            list.add(
                RepoPluginEntry(
                    internalName = internal,
                    name = rawName,
                    url = resolvedUrl,
                    version = obj.optInt("version", 1),
                    apiVersion = obj.optInt("apiVersion", 1),
                    language = obj.optString("language").ifBlank { obj.optString("lang", "multi") },
                    description = SecurityGuard.sanitizeText(obj.optString("description")),
                    iconUrl = obj.optString("iconUrl").takeIf { SecurityGuard.isSafeUrl(it) },
                    tvTypes = jsonArrayStrings(obj.optJSONArray("tvTypes")),
                    authors = jsonArrayStrings(obj.optJSONArray("authors")),
                    status = obj.optInt("status", 1),
                    isStremioAddon = false,
                )
            )
        }
        return list
    }

    private fun resolveRelativeUrl(baseUrl: String, target: String): String {
        val cleanTarget = target.trim().replace(" ", "%20")
        if (cleanTarget.startsWith("https://", true) || cleanTarget.startsWith("http://", true)) {
            return cleanTarget
        }
        return runCatching { URI(baseUrl.replace(" ", "%20")).resolve(cleanTarget).toString() }
            .getOrDefault(cleanTarget)
    }

    private fun jsonArrayStrings(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
    }
}
