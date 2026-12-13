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
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .build()

    suspend fun getString(url: String): String =
        withContext(Dispatchers.IO) {
            val req =
                Request.Builder()
                    .url(url)
                    .header("User-Agent", "SPIDY-STREAM-Android/1.0")
                    .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    throw IllegalStateException("HTTP ${res.code} for $url")
                }
                res.body?.string() ?: ""
            }
        }
}

private fun urlEncode(value: String): String = URLEncoder.encode(value, "UTF-8")

class CinemetaProvider : Provider {
    override val name: String = "SPIDY Cinema"
    override val lang: String = "ta"
    override val baseUrl: String = "https://v3-cinemeta.strem.io"

    override suspend fun home(page: Int): List<MediaItem> {
        val safePage = page.coerceAtLeast(1)
        val skip = (safePage - 1) * 20
        val movieUrl =
            if (skip == 0) "$baseUrl/catalog/movie/year/genre=2026.json"
            else "$baseUrl/catalog/movie/year/genre=2025&skip=$skip.json"
        val seriesUrl =
            if (skip == 0) "$baseUrl/catalog/series/year/genre=2026.json"
            else "$baseUrl/catalog/series/top/skip=$skip.json"

        val out = mutableListOf<MediaItem>()
        runCatching { parseCatalogJson(HttpHelper.getString(movieUrl), "movie", "New Movie") }
            .onSuccess { out.addAll(it.take(12)) }
        runCatching { parseCatalogJson(HttpHelper.getString(seriesUrl), "series", "Series") }
            .onSuccess { out.addAll(it.take(8)) }
        return out
    }

    override suspend fun search(q: String, page: Int): List<MediaItem> {
        val clean = q.trim()
        if (clean.isEmpty()) return emptyList()
        val encoded = urlEncode(clean)
        val out = mutableListOf<MediaItem>()
        runCatching {
            parseCatalogJson(
                HttpHelper.getString("$baseUrl/catalog/movie/top/search=$encoded.json"),
                "movie",
                "Cinema"
            )
        }.onSuccess { out.addAll(it.take(12)) }
        runCatching {
            parseCatalogJson(
                HttpHelper.getString("$baseUrl/catalog/series/top/search=$encoded.json"),
                "series",
                "Series"
            )
        }.onSuccess { out.addAll(it.take(8)) }

        val perPage = 16
        val start = ((page.coerceAtLeast(1) - 1) * perPage).coerceAtMost(out.size)
        return out.drop(start).take(perPage)
    }

    override suspend fun details(url: String): MediaDetails {
        val raw = HttpHelper.getString(url)
        val meta = JSONObject(raw).optJSONObject("meta") ?: JSONObject()
        val imdbId = meta.optString("imdb_id").ifBlank { meta.optString("id") }
        val kind = meta.optString("type", "movie")
        val title = meta.optString("name", imdbId)
        val genres = jsonArrayToList(meta.optJSONArray("genre"))
        val cast = jsonArrayToList(meta.optJSONArray("cast")).take(8)
        val director = meta.optJSONArray("director")?.optString(0)?.takeIf { it.isNotBlank() }
        val episodes = mutableListOf<EpisodeItem>()
        val videos = meta.optJSONArray("videos")
        if (videos != null) {
            for (i in 0 until videos.length().coerceAtMost(100)) {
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
                        url = "$baseUrl/meta/series/$imdbId.json#$epId",
                        synopsis = v.optString("overview"),
                    )
                )
            }
        }
        return MediaDetails(
            title = title,
            url = url,
            synopsis = meta.optString("description"),
            posterUrl = meta.optString("poster").ifBlank { "https://images.metahub.space/poster/medium/$imdbId/img" },
            backdropUrl = meta.optString("background").ifBlank { "https://images.metahub.space/background/medium/$imdbId/img" },
            year = Regex("\\d{4}").find(meta.optString("releaseInfo"))?.value?.toIntOrNull(),
            rating = meta.optString("imdbRating").toDoubleOrNull(),
            kind = kind,
            genres = genres,
            cast = cast,
            director = director,
            episodes = episodes,
        )
    }

    override suspend fun links(url: String): List<StreamLink> {
        val cleanUrl = url.substringBefore("#")
        val raw = HttpHelper.getString(cleanUrl)
        val meta = JSONObject(raw).optJSONObject("meta") ?: return emptyList()
        val out = mutableListOf<StreamLink>()

        val title = meta.optString("name").trim()
        if (title.isNotEmpty()) {
            runCatching {
                val archive = ArchiveCinemaProvider()
                val hits = archive.search(title, 1)
                val normalized = title.lowercase().replace(Regex("[^a-z0-9]"), "")
                val exact = hits.firstOrNull {
                    it.title.lowercase().replace(Regex("[^a-z0-9]"), "") == normalized
                }
                if (exact != null) {
                    out.addAll(archive.links(exact.url))
                }
            }
        }

        val trailers = meta.optJSONArray("trailers")
        if (trailers != null) {
            for (i in 0 until trailers.length()) {
                val ytId = trailers.optJSONObject(i)?.optString("source")?.trim().orEmpty()
                if (ytId.isNotEmpty()) {
                    out.add(
                        StreamLink(
                            name = "Official Trailer (YouTube)",
                            url = "https://www.youtube.com/watch?v=$ytId",
                            quality = "1080p",
                            type = "youtube",
                        )
                    )
                }
            }
        }
        return out
    }

    private fun parseCatalogJson(raw: String, defaultKind: String, badge: String): List<MediaItem> {
        val metas = JSONObject(raw).optJSONArray("metas") ?: return emptyList()
        val list = mutableListOf<MediaItem>()
        for (i in 0 until metas.length()) {
            val m = metas.optJSONObject(i) ?: continue
            val imdbId = m.optString("imdb_id").ifBlank { m.optString("id") }
            val title = m.optString("name").trim()
            if (imdbId.isBlank() || title.isBlank()) continue
            val kind = m.optString("type", defaultKind)
            list.add(
                MediaItem(
                    id = imdbId,
                    title = title,
                    url = "$baseUrl/meta/$kind/$imdbId.json",
                    posterUrl = m.optString("poster").ifBlank { "https://images.metahub.space/poster/medium/$imdbId/img" },
                    backdropUrl = m.optString("background").ifBlank { "https://images.metahub.space/background/medium/$imdbId/img" },
                    year = Regex("\\d{4}").find(m.optString("releaseInfo"))?.value?.toIntOrNull(),
                    kind = kind,
                    rating = m.optString("imdbRating").toDoubleOrNull(),
                    badge = badge,
                )
            )
        }
        return list
    }
}

class ArchiveCinemaProvider : Provider {
    override val name: String = "Archive.org Cinema"
    override val lang: String = "ta"
    override val baseUrl: String = "https://archive.org"

    override suspend fun home(page: Int): List<MediaItem> {
        val q = urlEncode("collection:feature_films AND mediatype:movies AND format:\"MPEG4\" AND -sex AND -porn AND -adult")
        val url = "$baseUrl/advancedsearch.php?q=$q&fl[]=identifier,title,year&sort[]=downloads+desc&rows=20&page=${page.coerceAtLeast(1)}&output=json"
        return parseArchiveSearch(HttpHelper.getString(url))
    }

    override suspend fun search(q: String, page: Int): List<MediaItem> {
        val clean = q.trim()
        if (clean.isEmpty()) return emptyList()
        val expr = urlEncode("($clean) AND mediatype:movies AND format:\"MPEG4\" AND -sex AND -porn AND -adult")
        val url = "$baseUrl/advancedsearch.php?q=$expr&fl[]=identifier,title,year&sort[]=downloads+desc&rows=18&page=${page.coerceAtLeast(1)}&output=json"
        return parseArchiveSearch(HttpHelper.getString(url))
    }

    override suspend fun details(url: String): MediaDetails {
        val identifier = url.substringAfterLast("/").trim()
        val raw = HttpHelper.getString("$baseUrl/metadata/${urlEncode(identifier)}")
        val meta = JSONObject(raw).optJSONObject("metadata") ?: JSONObject()
        val title = meta.optString("title", identifier)
        return MediaDetails(
            title = title,
            url = url,
            synopsis = meta.optString("description").replace(Regex("<[^>]+>"), "").take(450),
            posterUrl = "$baseUrl/services/img/${urlEncode(identifier)}",
            backdropUrl = "$baseUrl/services/img/${urlEncode(identifier)}",
            year = Regex("\\d{4}").find(meta.optString("year"))?.value?.toIntOrNull(),
            kind = "movie",
            genres = listOf("Full Movie", "MP4"),
            director = meta.optString("creator").ifBlank { "Internet Archive" },
        )
    }

    override suspend fun links(url: String): List<StreamLink> {
        val identifier = url.substringAfterLast("/").trim()
        val raw = HttpHelper.getString("$baseUrl/metadata/${urlEncode(identifier)}")
        val files = JSONObject(raw).optJSONArray("files") ?: return emptyList()
        val out = mutableListOf<StreamLink>()
        for (i in 0 until files.length()) {
            val f = files.optJSONObject(i) ?: continue
            val fname = f.optString("name")
            if (!fname.endsWith(".mp4", ignoreCase = true) && !fname.endsWith(".m3u8", ignoreCase = true)) {
                continue
            }
            if (fname.startsWith("__")) continue
            val size = f.optString("size").toLongOrNull() ?: 0L
            if (size < 100_000L) continue
            val height = f.optString("height").toIntOrNull() ?: 0
            val quality = if (height >= 1000) "1080p" else if (height >= 600) "720p" else "480p"
            out.add(
                StreamLink(
                    name = "$identifier · ${f.optString("format", "MP4")}",
                    url = "$baseUrl/download/${urlEncode(identifier)}/${urlEncode(fname)}",
                    quality = quality,
                    type = if (fname.endsWith(".m3u8", ignoreCase = true)) "hls" else "mp4",
                )
            )
            if (out.size >= 4) break
        }
        return out
    }

    private fun parseArchiveSearch(raw: String): List<MediaItem> {
        val docs = JSONObject(raw).optJSONObject("response")?.optJSONArray("docs") ?: return emptyList()
        val out = mutableListOf<MediaItem>()
        for (i in 0 until docs.length()) {
            val d = docs.optJSONObject(i) ?: continue
            val id = d.optString("identifier")
            if (id.isBlank()) continue
            val title = d.optString("title", id)
            out.add(
                MediaItem(
                    id = "ia-$id",
                    title = title,
                    url = "$baseUrl/details/$id",
                    posterUrl = "$baseUrl/services/img/${urlEncode(id)}",
                    backdropUrl = "$baseUrl/services/img/${urlEncode(id)}",
                    year = Regex("\\d{4}").find(d.optString("year"))?.value?.toIntOrNull(),
                    kind = "movie",
                    badge = "Full MP4",
                )
            )
        }
        return out
    }
}

class TamilLiveTvProvider : Provider {
    override val name: String = "Tamil Live TV"
    override val lang: String = "ta"
    override val baseUrl: String = "https://iptv-org.github.io"

    private suspend fun fetchChannels(): List<MediaItem> {
        val txt = HttpHelper.getString("$baseUrl/iptv/languages/tam.m3u")
        val lines = txt.lines()
        val out = mutableListOf<MediaItem>()
        var i = 0
        while (i < lines.size - 1) {
            val line = lines[i].trim()
            if (line.startsWith("#EXTINF:")) {
                val streamUrl = lines[i + 1].trim()
                if (streamUrl.startsWith("http")) {
                    val logo = Regex("tvg-logo=\"([^\"]+)\"").find(line)?.groupValues?.getOrNull(1)
                    val title = line.substringAfterLast(",", "Live TV").replace(Regex("\\[[^\\]]+]"), "").trim()
                    out.add(
                        MediaItem(
                            id = "tv-${out.size}",
                            title = title.ifBlank { "Tamil Live TV" },
                            url = streamUrl,
                            posterUrl = logo,
                            backdropUrl = logo,
                            year = 2026,
                            kind = "movie",
                            badge = "LIVE HLS",
                        )
                    )
                }
            }
            i++
        }
        return out
    }

    override suspend fun home(page: Int): List<MediaItem> {
        val all = fetchChannels()
        val perPage = 20
        val start = ((page.coerceAtLeast(1) - 1) * perPage).coerceAtMost(all.size)
        return all.drop(start).take(perPage)
    }

    override suspend fun search(q: String, page: Int): List<MediaItem> {
        val low = q.trim().lowercase()
        val filtered = fetchChannels().filter { it.title.lowercase().contains(low) }
        val perPage = 20
        val start = ((page.coerceAtLeast(1) - 1) * perPage).coerceAtMost(filtered.size)
        return filtered.drop(start).take(perPage)
    }

    override suspend fun details(url: String): MediaDetails =
        MediaDetails(
            title = "Tamil Live TV Channel",
            url = url,
            synopsis = "Live HLS broadcast channel.",
            kind = "movie",
            genres = listOf("Live TV", "HLS"),
        )

    override suspend fun links(url: String): List<StreamLink> =
        listOf(
            StreamLink(
                name = "Live HLS Stream",
                url = url,
                quality = "HLS",
                type = if (url.contains(".m3u8", ignoreCase = true)) "hls" else "mp4",
            )
        )
}

class StremioAddonProvider(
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
        return MediaDetails(
            title = meta.optString("name", imdbId),
            url = url,
            synopsis = meta.optString("description"),
            posterUrl = meta.optString("poster"),
            backdropUrl = meta.optString("background"),
            kind = kind,
            genres = jsonArrayToList(meta.optJSONArray("genre")),
            cast = jsonArrayToList(meta.optJSONArray("cast")),
        )
    }

    override suspend fun links(url: String): List<StreamLink> {
        val id = url.substringAfterLast("/").removeSuffix(".json")
        val kind = if (url.contains("/series/")) "series" else catalogType
        val streamEndpoint = "$baseUrl/stream/$kind/${urlEncode(id)}.json"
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
                        quality = if (label.contains("1080")) "1080p" else "720p",
                        type = if (direct.contains(".m3u8")) "hls" else "mp4",
                    )
                )
            } else if (ytId.isNotEmpty()) {
                out.add(
                    StreamLink(
                        name = label,
                        url = "https://www.youtube.com/watch?v=$ytId",
                        quality = "1080p",
                        type = "youtube",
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
            val id = m.optString("imdb_id").ifBlank { m.optString("id") }
            val title = m.optString("name").trim()
            if (id.isBlank() || title.isBlank()) continue
            val kind = m.optString("type", catalogType)
            out.add(
                MediaItem(
                    id = id,
                    title = title,
                    url = "$baseUrl/meta/$kind/${urlEncode(id)}.json",
                    posterUrl = m.optString("poster"),
                    backdropUrl = m.optString("background"),
                    kind = kind,
                    badge = name,
                )
            )
        }
        return out
    }
}

suspend fun loadStremioAddonProvider(manifestUrl: String): StremioAddonProvider {
    var cleanManifestUrl = manifestUrl.trim().replace("stremio://", "https://")
    if (!cleanManifestUrl.endsWith(".json", ignoreCase = true)) {
        cleanManifestUrl = cleanManifestUrl.trimEnd('/') + "/manifest.json"
    }
    val raw = HttpHelper.getString(cleanManifestUrl)
    val obj = JSONObject(raw)
    val base = cleanManifestUrl.removeSuffix("/manifest.json").trimEnd('/')
    val catalogs = obj.optJSONArray("catalogs")
    val firstCat = catalogs?.optJSONObject(0)
    return StremioAddonProvider(
        name = obj.optString("name", "Stremio Addon"),
        lang = "multi",
        baseUrl = base,
        catalogType = firstCat?.optString("type", "movie") ?: "movie",
        catalogId = firstCat?.optString("id", "top") ?: "top",
    )
}

object ProviderRegistry {
    val builtInProviders: List<Provider> =
        listOf(
            ArchiveCinemaProvider(),
            TamilLiveTvProvider(),
            CinemetaProvider(),
        )
}

private fun jsonArrayToList(arr: JSONArray?): List<String> {
    if (arr == null) return emptyList()
    return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
}
