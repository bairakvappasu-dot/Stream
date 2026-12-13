package com.example.provider

data class AndroidSafetyReport(
    val healthy: Boolean,
    val repairedCount: Int,
    val blockedCount: Int,
    val summary: String,
)

object SecurityGuard {
    private val dangerousScheme = Regex("^\\s*(javascript|vbscript|data|file|content):", RegexOption.IGNORE_CASE)
    private val dangerousExt = Regex("\\.(exe|msi|bat|cmd|scr|vbs|ps1|sh|apk|jar|dll)(\\?|$|#)", RegexOption.IGNORE_CASE)
    private val scriptTags = Regex("<(script|iframe)[^>]*>[\\s\\S]*?</\\1>|<[^>]+>", RegexOption.IGNORE_CASE)

    fun isSafeUrl(url: String?, requireHttps: Boolean = false): Boolean {
        val clean = url?.trim().orEmpty()
        if (clean.isEmpty()) return false
        if (dangerousScheme.containsMatchIn(clean)) return false
        if (dangerousExt.containsMatchIn(clean)) return false
        val lower = clean.lowercase()
        if (requireHttps) return lower.startsWith("https://")
        return lower.startsWith("https://") || lower.startsWith("http://")
    }

    fun sanitizeText(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return raw
            .replace(scriptTags, " ")
            .replace(Regex("[\\u0000-\\u001F\\u007F]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    fun sanitizeItems(items: List<MediaItem>): Pair<List<MediaItem>, Int> {
        var repaired = 0
        val out = mutableListOf<MediaItem>()
        for (item in items) {
            if (!isSafeUrl(item.url)) {
                repaired++
                continue
            }
            val cleanTitle = sanitizeText(item.title).ifBlank { "Untitled" }
            if (cleanTitle != item.title) repaired++
            val safePoster = item.posterUrl?.takeIf { isSafeUrl(it) }
            if (item.posterUrl != null && safePoster == null) repaired++
            out.add(item.copy(title = cleanTitle, posterUrl = safePoster))
        }
        return out to repaired
    }

    fun sanitizeLinks(links: List<StreamLink>): Pair<List<StreamLink>, Int> {
        var blocked = 0
        val out = mutableListOf<StreamLink>()
        for (link in links) {
            if (!isSafeUrl(link.url)) {
                blocked++
                continue
            }
            out.add(link.copy(name = sanitizeText(link.name).ifBlank { "Stream" }))
        }
        return out to blocked
    }
}
