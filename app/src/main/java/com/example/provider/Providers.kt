package com.example.provider

import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject

internal object HttpHelper {
    val client: OkHttpClient =
        OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build()

    suspend fun getString(url: String): String =
        withContext(Dispatchers.IO) {
            val encodedUrl = url.trim().replace(" ", "%20")
            val req =
                Request.Builder()
                    .url(encodedUrl)
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    )
                    .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    throw IllegalStateException("HTTP ${res.code} for $encodedUrl")
                }
                res.body?.string() ?: ""
            }
        }

    suspend fun downloadBytes(url: String): ByteArray =
        withContext(Dispatchers.IO) {
            val encodedUrl = url.trim().replace(" ", "%20")
            val req =
                Request.Builder()
                    .url(encodedUrl)
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    )
                    .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    throw IllegalStateException("HTTP ${res.code} downloading $encodedUrl")
                }
                res.body?.bytes() ?: throw IllegalStateException("Empty response from $encodedUrl")
            }
        }
}

private fun urlEncode(value: String): String = URLEncoder.encode(value, "UTF-8")

class StremioAddonProvider(
    override val id: String,
    override val name: String,
    override val lang: String,
    override val baseUrl: String,
    private val catalogType: String = "movie",
    private val catalogId: String = "top",
) : Provider {
    override suspend fun home(page: Int): List<MediaItem> {
        val skip = (page.coerceAtLeast(1) - 1) * 20
        val url =
            if (skip > 0) "$baseUrl/catalog/$catalogType/$catalogId/skip=$skip.json"
            else "$baseUrl/catalog/$catalogType/$catalogId.json"
        return parseMetas(HttpHelper.getString(url))
    }

    override suspend fun search(q: String, page: Int): List<MediaItem> {
        val encoded = urlEncode(q.trim())
        val url = "$baseUrl/catalog/$catalogType/$catalogId/search=$encoded.json"
        return parseMetas(HttpHelper.getString(url))
    }

    override suspend fun details(url: String): MediaDetails {
        val raw = HttpHelper.getString(url)
        val meta = JSONObject(raw).optJSONObject("meta") ?: JSONObject()
        val imdbId = meta.optString("imdb_id").ifBlank { meta.optString("id") }
        val kind = meta.optString("type", catalogType)
        val episodes = mutableListOf<EpisodeItem>()
        val videos = meta.optJSONArray("videos")
        if (videos != null) {
            for (i in 0 until videos.length()) {
                val v = videos.optJSONObject(i) ?: continue
                val season = v.optInt("season", 1)
                val epNum = v.optInt("episode", i + 1)
                val epId = v.optString("id").ifBlank { "$imdbId:$season:$epNum" }
                episodes.add(
                    EpisodeItem(
                        id = epId,
                        season = season,
                        episode = epNum,
                        title = v.optString("name").ifBlank { v.optString("title", "Episode $epNum") },
                        url = "$baseUrl/stream/$kind/${urlEncode(epId)}.json",
                        synopsis = v.optString("overview"),
                    )
                )
            }
        }
        return MediaDetails(
            title = meta.optString("name", imdbId),
            url = url,
            synopsis = meta.optString("description"),
            posterUrl = meta.optString("poster"),
            backdropUrl = meta.optString("background"),
            year = Regex("\\d{4}").find(meta.optString("releaseInfo"))?.value?.toIntOrNull(),
            rating = meta.optString("imdbRating").toDoubleOrNull(),
            kind = kind,
            genres = jsonArrayToList(meta.optJSONArray("genre")),
            cast = jsonArrayToList(meta.optJSONArray("cast")),
            episodes = episodes,
            dataUrl = "$baseUrl/stream/$kind/${urlEncode(imdbId)}.json",
            providerId = id,
            providerName = name,
        )
    }

    override suspend fun links(url: String): List<StreamLink> {
        val streamEndpoint =
            if (url.contains("/stream/")) url
            else {
                val idVal = url.substringAfterLast("/").removeSuffix(".json")
                val kind = if (url.contains("/series/")) "series" else catalogType
                "$baseUrl/stream/$kind/${urlEncode(idVal)}.json"
            }
        val raw = HttpHelper.getString(streamEndpoint)
        val streams = JSONObject(raw).optJSONArray("streams") ?: return emptyList()
        val out = mutableListOf<StreamLink>()
        for (i in 0 until streams.length()) {
            val s = streams.optJSONObject(i) ?: continue
            val direct = s.optString("url").trim()
            val ytId = s.optString("ytId").trim()
            val label = s.optString("title").ifBlank { s.optString("name", "$name Stream") }.replace("\n", " · ")
            if (direct.startsWith("http")) {
                out.add(
                    StreamLink(
                        name = label,
                        url = direct,
                        quality = if (label.contains("1080")) "1080p" else if (label.contains("4k", true)) "4K" else "720p",
                        type = if (direct.contains(".m3u8", true)) "hls" else "mp4",
                        source = name,
                    )
                )
            } else if (ytId.isNotEmpty()) {
                out.add(
                    StreamLink(
                        name = label,
                        url = "https://www.youtube.com/watch?v=$ytId",
                        quality = "1080p",
                        type = "youtube",
                        source = name,
                    )
                )
            }
        }
        return out
    }

    private fun parseMetas(raw: String): List<MediaItem> {
        val metas = JSONObject(raw).optJSONArray("metas") ?: return emptyList()
        val out = mutableListOf<MediaItem>()
        for (i in 0 until metas.length()) {
            val m = metas.optJSONObject(i) ?: continue
            val itemId = m.optString("imdb_id").ifBlank { m.optString("id") }
            val title = m.optString("name").trim()
            if (itemId.isBlank() || title.isBlank()) continue
            val kind = m.optString("type", catalogType)
            out.add(
                MediaItem(
                    id = "$id:$itemId",
                    title = title,
                    url = "$baseUrl/meta/$kind/${urlEncode(itemId)}.json",
                    posterUrl = m.optString("poster").takeIf { it.isNotBlank() },
                    backdropUrl = m.optString("background").takeIf { it.isNotBlank() },
                    year = Regex("\\d{4}").find(m.optString("releaseInfo"))?.value?.toIntOrNull(),
                    kind = kind,
                    rating = m.optString("imdbRating").toDoubleOrNull(),
                    badge = name,
                    providerId = id,
                    providerName = name,
                )
            )
        }
        return out
    }
}

object ProviderRegistry {
    // User explicitly requested NO pre-populated streaming providers; only user-added repos/plugins appear.
    val builtInProviders: List<Provider> = emptyList()
}

private fun jsonArrayToList(arr: JSONArray?): List<String> {
    if (arr == null) return emptyList()
    return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
}
