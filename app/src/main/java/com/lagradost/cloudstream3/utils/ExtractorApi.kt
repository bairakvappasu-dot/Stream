@file:Suppress("unused", "DEPRECATION")

package com.lagradost.cloudstream3.utils

import com.fasterxml.jackson.annotation.JsonIgnore
import com.lagradost.cloudstream3.AudioFile
import com.lagradost.cloudstream3.IDownloadableMinimum
import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.USER_AGENT
import com.lagradost.cloudstream3.app
import com.lagradost.cloudstream3.extractors.ByseBuho
import com.lagradost.cloudstream3.extractors.ByseQekaho
import com.lagradost.cloudstream3.extractors.ByseSX
import com.lagradost.cloudstream3.extractors.ByseVepoin
import com.lagradost.cloudstream3.extractors.Bysezejataos
import com.lagradost.cloudstream3.extractors.Dhtpre
import com.lagradost.cloudstream3.extractors.JwPlayerHelper
import com.lagradost.cloudstream3.extractors.Peytonepre
import com.lagradost.cloudstream3.extractors.Ryderjet
import com.lagradost.cloudstream3.extractors.Smoothpre
import com.lagradost.cloudstream3.extractors.VidHideHub
import com.lagradost.cloudstream3.extractors.VidHidePro
import com.lagradost.cloudstream3.extractors.VidHidePro1
import com.lagradost.cloudstream3.extractors.VidHidePro2
import com.lagradost.cloudstream3.extractors.VidHidePro3
import com.lagradost.cloudstream3.extractors.VidHidePro4
import com.lagradost.cloudstream3.extractors.VidHidePro5
import com.lagradost.cloudstream3.extractors.VidHidePro6
import com.lagradost.cloudstream3.extractors.YoutubeExtractor
import com.lagradost.cloudstream3.extractors.YoutubeMobileExtractor
import com.lagradost.cloudstream3.extractors.YoutubeNoCookieExtractor
import com.lagradost.cloudstream3.extractors.YoutubeShortLinkExtractor
import com.lagradost.cloudstream3.mvvm.logError
import com.lagradost.cloudstream3.utils.Coroutines.atomicListOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import okhttp3.Request
import org.jsoup.Jsoup
import java.net.URI
import java.util.UUID

data class PlayListItem(
    val url: String,
    val durationUs: Long,
)

fun Long.toUs(): Long = this * 1_000_000L

enum class ExtractorLinkType {
    VIDEO,
    M3U8,
    DASH,
    TORRENT,
    MAGNET;

    @JsonIgnore
    fun getMimeType(): String = when (this) {
        VIDEO -> "video/mp4"
        M3U8 -> "application/x-mpegURL"
        DASH -> "application/dash+xml"
        TORRENT -> "application/x-bittorrent"
        MAGNET -> "application/x-bittorrent"
    }
}

private fun inferTypeFromUrl(url: String): ExtractorLinkType {
    val path = runCatching { URI(url).path?.lowercase() }.getOrNull() ?: url.lowercase()
    return when {
        path.contains(".m3u8") -> ExtractorLinkType.M3U8
        path.contains(".mpd") -> ExtractorLinkType.DASH
        path.endsWith(".torrent") -> ExtractorLinkType.TORRENT
        url.startsWith("magnet:") -> ExtractorLinkType.MAGNET
        else -> ExtractorLinkType.VIDEO
    }
}

val INFER_TYPE: ExtractorLinkType? = null

val CLEARKEY_UUID: UUID = UUID(-0x1d8e62a7567a4c37L, 0x781AB030AF78D30EL)
val WIDEVINE_UUID: UUID = UUID(-0x121074568629b532L, -0x5c37d8232ae2de13L)
val PLAYREADY_UUID: UUID = UUID(-0x65fb0f8667bfbd7aL, -0x546d19a41f77a06bL)

open class ExtractorLink(
    open val source: String,
    open val name: String,
    override val url: String,
    override var referer: String = "",
    open var quality: Int = Qualities.Unknown.value,
    override var headers: Map<String, String> = mapOf(),
    open var extractorData: String? = null,
    open var type: ExtractorLinkType = inferTypeFromUrl(url),
    open var audioTracks: List<AudioFile> = emptyList(),
) : IDownloadableMinimum {
    @get:JsonIgnore
    val isM3u8: Boolean
        get() = type == ExtractorLinkType.M3U8

    @get:JsonIgnore
    val isDash: Boolean
        get() = type == ExtractorLinkType.DASH

    constructor(
        source: String,
        name: String,
        url: String,
        referer: String? = null,
        quality: Int? = null,
        type: ExtractorLinkType? = INFER_TYPE,
        headers: Map<String, String> = mapOf(),
        extractorData: String? = null,
    ) : this(
        source = source,
        name = name,
        url = url,
        referer = referer ?: "",
        quality = quality ?: Qualities.Unknown.value,
        headers = headers,
        extractorData = extractorData,
        type = type ?: inferTypeFromUrl(url),
    )

    constructor(
        source: String,
        name: String,
        url: String,
        referer: String,
        quality: Int,
        isM3u8: Boolean = false,
        headers: Map<String, String> = mapOf(),
        extractorData: String? = null,
    ) : this(source, name, url, referer, quality, isM3u8, headers, extractorData, false)

    constructor(
        source: String,
        name: String,
        url: String,
        referer: String,
        quality: Int,
        isM3u8: Boolean = false,
        headers: Map<String, String> = mapOf(),
        extractorData: String? = null,
        isDash: Boolean,
    ) : this(
        source = source,
        name = name,
        url = url,
        referer = referer,
        quality = quality,
        headers = headers,
        extractorData = extractorData,
        type = if (isDash) ExtractorLinkType.DASH else if (isM3u8) ExtractorLinkType.M3U8 else ExtractorLinkType.VIDEO,
    )

    @JsonIgnore
    fun getAllHeaders(): Map<String, String> {
        if (referer.isBlank()) return headers
        if (headers.keys.none { it.equals("referer", ignoreCase = true) }) {
            return headers + mapOf("Referer" to referer)
        }
        return headers
    }

    override fun toString(): String =
        "ExtractorLink(name=$name, url=$url, referer=$referer, type=$type)"
}

data class ExtractorLinkPlayList(
    override val source: String,
    override val name: String,
    val playlist: List<PlayListItem>,
    override var referer: String,
    override var quality: Int,
    override var headers: Map<String, String> = mapOf(),
    override var extractorData: String? = null,
    override var type: ExtractorLinkType,
    override var audioTracks: List<AudioFile> = emptyList(),
) : ExtractorLink(
    source = source,
    name = name,
    url = playlist.firstOrNull()?.url ?: "",
    referer = referer,
    quality = quality,
    headers = headers,
    extractorData = extractorData,
    type = type,
    audioTracks = audioTracks,
)

open class DrmExtractorLink(
    override val source: String,
    override val name: String,
    override val url: String,
    override var referer: String = "",
    override var quality: Int = Qualities.Unknown.value,
    override var headers: Map<String, String> = mapOf(),
    override var extractorData: String? = null,
    override var type: ExtractorLinkType = inferTypeFromUrl(url),
    open var kid: String? = null,
    open var key: String? = null,
    open var uuid: UUID = CLEARKEY_UUID,
    open var kty: String? = "oct",
    open var keyRequestParameters: HashMap<String, String> = hashMapOf(),
    open var licenseUrl: String? = null,
    override var audioTracks: List<AudioFile> = emptyList(),
) : ExtractorLink(source, name, url, referer, quality, headers, extractorData, type, audioTracks)

suspend fun newExtractorLink(
    source: String,
    name: String,
    url: String,
    type: ExtractorLinkType? = null,
    initializer: suspend ExtractorLink.() -> Unit = {},
): ExtractorLink {
    val builder = ExtractorLink(
        source = source,
        name = name,
        url = url,
        referer = "",
        quality = Qualities.Unknown.value,
        type = type ?: inferTypeFromUrl(url),
    )
    builder.initializer()
    return builder
}

suspend fun newDrmExtractorLink(
    source: String,
    name: String,
    url: String,
    type: ExtractorLinkType? = null,
    uuid: UUID = CLEARKEY_UUID,
    initializer: suspend DrmExtractorLink.() -> Unit = {},
): DrmExtractorLink {
    val builder = DrmExtractorLink(
        source = source,
        name = name,
        url = url,
        referer = "",
        quality = Qualities.Unknown.value,
        type = type ?: inferTypeFromUrl(url),
        uuid = uuid,
    )
    builder.initializer()
    return builder
}

enum class Qualities(var value: Int, val defaultPriority: Int) {
    Unknown(400, 4),
    P144(144, 0),
    P240(240, 2),
    P360(360, 3),
    P480(480, 4),
    P720(720, 5),
    P1080(1080, 6),
    P1440(1440, 7),
    P2160(2160, 8);

    companion object {
        fun getStringByInt(qual: Int?): String = when (qual) {
            0 -> "Auto"
            Unknown.value -> ""
            P2160.value -> "4K"
            null -> ""
            else -> "${qual}p"
        }

        fun getStringByIntFull(quality: Int): String = when (quality) {
            0 -> "Auto"
            Unknown.value -> "Unknown"
            P2160.value -> "4K"
            else -> "${quality}p"
        }
    }
}

val schemaStripRegex = Regex("""^(https?:)?//(www\.)?""", RegexOption.IGNORE_CASE)

fun getQualityFromName(qualityName: String?): Int {
    if (qualityName == null) return Qualities.Unknown.value
    val match = qualityName.lowercase().replace("p", "").trim()
    return when (match) {
        "4k", "uhd" -> Qualities.P2160.value
        else -> match.toIntOrNull() ?: Qualities.Unknown.value
    }
}

private val packedRegex = Regex("""eval\(function\(p,a,c,k,e,.*\)\)""", RegexOption.DOT_MATCHES_ALL)

fun getPacked(string: String): String? = packedRegex.find(string)?.value

fun getAndUnpack(string: String): String {
    val packedText = getPacked(string)
    return JsUnpacker(packedText).unpack() ?: string
}

fun httpsify(url: String): String = if (url.startsWith("//")) "https:$url" else url

fun ExtractorApi.fixUrl(url: String): String {
    if (url.startsWith("http") || url.startsWith("{\"")) return url
    if (url.isEmpty()) return ""
    if (url.startsWith("//")) return "https:$url"
    if (url.startsWith("/")) return mainUrl.trimEnd('/') + url
    return "${mainUrl.trimEnd('/')}/$url"
}

suspend fun unshortenLinkSafe(url: String): String {
    return runCatching {
        val req = Request.Builder().url(url).head().build()
        app.baseClient.newCall(req).execute().use { res ->
            res.request.url.toString()
        }
    }.getOrDefault(url)
}

suspend fun getPostForm(requestUrl: String, html: String): String? {
    val document = Jsoup.parse(html)
    val inputs = document.select("form > input, Form > input")
    if (inputs.size < 4) return null
    var op: String? = null
    var id: String? = null
    var mode: String? = null
    var hash: String? = null
    for (input in inputs) {
        val value = input.attr("value")
        when (input.attr("name")) {
            "op" -> op = value
            "id" -> id = value
            "mode" -> mode = value
            "hash" -> hash = value
        }
    }
    if (op == null || id == null || mode == null || hash == null) return null
    delay(1500)
    return app.post(
        requestUrl,
        headers = mapOf(
            "content-type" to "application/x-www-form-urlencoded",
            "referer" to requestUrl,
            "user-agent" to USER_AGENT,
        ),
        data = mapOf("op" to op, "id" to id, "mode" to mode, "hash" to hash),
    ).text
}

abstract class ExtractorApi {
    abstract val name: String
    abstract val mainUrl: String
    abstract val requiresReferer: Boolean
    var sourcePlugin: String? = null

    @Throws(Exception::class)
    open suspend fun getUrl(
        url: String,
        referer: String? = null,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        getUrl(url, referer)?.forEach(callback)
    }

    suspend fun getSafeUrl(
        url: String,
        referer: String? = null,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        try {
            getUrl(url, referer, subtitleCallback, callback)
        } catch (e: Exception) {
            logError(e)
        }
    }

    @Throws(Exception::class)
    open suspend fun getUrl(url: String, referer: String? = null): List<ExtractorLink>? = emptyList()

    open fun getExtractorUrl(id: String): String = id
}

open class GenericEmbedExtractor(
    override val name: String = "EmbedResolver",
    override val mainUrl: String = "https://",
    override val requiresReferer: Boolean = true,
) : ExtractorApi() {
    private val streamRegex = Regex(
        """(https?://[^\s"'<>\\]+\.(?:m3u8|mp4|mpd)(?:[^\s"'<>\\]*)?)""",
        RegexOption.IGNORE_CASE,
    )

    override suspend fun getUrl(
        url: String,
        referer: String?,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        if (url.contains(".m3u8", ignoreCase = true) || url.contains(".mp4", ignoreCase = true)) {
            callback(
                newExtractorLink(name, name, url) {
                    this.referer = referer ?: url
                }
            )
            return
        }
        val resText = app.get(url, referer = referer ?: mainUrl).text
        val unpacked = buildString {
            append(resText)
            append('\n')
            append(getAndUnpack(resText))
        }
        val headers = mapOf(
            "Referer" to url,
            "Origin" to (runCatching { val u = URI(url); "${u.scheme}://${u.host}" }.getOrDefault(mainUrl)),
            "User-Agent" to USER_AGENT,
        )
        var emitted = false
        JwPlayerHelper.extractStreamLinks(
            script = unpacked,
            name = name,
            mainUrl = mainUrl,
            callback = { link ->
                emitted = true
                callback(link)
            },
            subtitleCallback = subtitleCallback,
            headers = headers,
        )
        if (!emitted) {
            val foundUrls = streamRegex.findAll(unpacked)
                .map { it.groupValues[1].replace("\\/", "/") }
                .distinct()
                .take(8)
                .toList()
            for (streamUrl in foundUrls) {
                callback(
                    newExtractorLink(name, name, streamUrl) {
                        this.referer = url
                        this.quality = Qualities.P720.value
                        this.headers = headers
                    }
                )
            }
        }
    }
}

val extractorApis: AtomicMutableList<ExtractorApi> = atomicListOf(
    VidHidePro(),
    Ryderjet(),
    VidHideHub(),
    VidHidePro1(),
    VidHidePro2(),
    VidHidePro3(),
    VidHidePro4(),
    VidHidePro5(),
    VidHidePro6(),
    Smoothpre(),
    Dhtpre(),
    Peytonepre(),
    ByseSX(),
    Bysezejataos(),
    ByseBuho(),
    ByseVepoin(),
    ByseQekaho(),
    YoutubeExtractor(),
    YoutubeShortLinkExtractor(),
    YoutubeMobileExtractor(),
    YoutubeNoCookieExtractor(),
    GenericEmbedExtractor("StreamWish", "https://streamwish.to"),
    GenericEmbedExtractor("HlsWish", "https://hlswish.com"),
    GenericEmbedExtractor("FileMoon", "https://filemoon.sx"),
    GenericEmbedExtractor("MixDrop", "https://mixdrop.ag"),
    GenericEmbedExtractor("DoodStream", "https://dood.li"),
    GenericEmbedExtractor("LuluStream", "https://lulustream.com"),
    GenericEmbedExtractor("Voe", "https://voe.sx"),
    GenericEmbedExtractor("OkRu", "https://ok.ru"),
    GenericEmbedExtractor("HubCloud", "https://hubcloud.one"),
    GenericEmbedExtractor("Mp4Upload", "https://www.mp4upload.com"),
)

fun getExtractorApiFromName(name: String): ExtractorApi {
    return extractorApis.withLock { list ->
        list.firstOrNull { it.name == name } ?: list.first()
    }
}

fun requireReferer(name: String): Boolean = getExtractorApiFromName(name).requiresReferer

suspend fun loadExtractor(
    url: String,
    subtitleCallback: (SubtitleFile) -> Unit,
    callback: (ExtractorLink) -> Unit,
): Boolean = loadExtractor(
    url = url,
    referer = null,
    subtitleCallback = subtitleCallback,
    callback = callback,
)

@Throws(CancellationException::class)
suspend fun loadExtractor(
    url: String,
    referer: String? = null,
    subtitleCallback: (SubtitleFile) -> Unit,
    callback: (ExtractorLink) -> Unit,
): Boolean {
    coroutineScope { ensureActive() }
    val currentUrl = httpsify(url.trim())
    if (currentUrl.contains(".m3u8", ignoreCase = true) || currentUrl.contains(".mp4", ignoreCase = true)) {
        callback(
            newExtractorLink("Direct", "Direct Stream", currentUrl) {
                this.referer = referer ?: ""
            }
        )
        return true
    }

    val compareUrl = currentUrl.lowercase().replace(schemaStripRegex, "")
    val snapshot = extractorApis.withLock { it.toList() }

    for (index in snapshot.lastIndex downTo 0) {
        val extractor = snapshot[index]
        val base = extractor.mainUrl.lowercase().replace(schemaStripRegex, "")
        if (base.isNotBlank() && compareUrl.startsWith(base)) {
            var emitted = false
            runCatching {
                extractor.getUrl(currentUrl, referer, subtitleCallback) { link ->
                    emitted = true
                    callback(link)
                }
            }.onFailure { e ->
                if (e is CancellationException) throw e
                logError(e)
            }
            if (emitted) return true
        }
    }

    for (index in snapshot.lastIndex downTo 0) {
        val extractor = snapshot[index]
        if (extractor.mainUrl.length > 8 && Levenshtein.partialRatio(extractor.mainUrl, currentUrl) > 80) {
            var emitted = false
            runCatching {
                extractor.getUrl(currentUrl, referer, subtitleCallback) { link ->
                    emitted = true
                    callback(link)
                }
            }.onFailure { e ->
                if (e is CancellationException) throw e
                logError(e)
            }
            if (emitted) return true
        }
    }

    // Generic embed fallback so arbitrary iframe hosts with packed/direct m3u8/mp4 still play
    var fallbackEmitted = false
    runCatching {
        GenericEmbedExtractor("Stream", currentUrl).getUrl(currentUrl, referer, subtitleCallback) { link ->
            fallbackEmitted = true
            callback(link)
        }
    }
    return fallbackEmitted
}
