@file:Suppress("unused", "DEPRECATION")

package com.lagradost.cloudstream3.utils

import com.fasterxml.jackson.annotation.JsonIgnore
import com.lagradost.cloudstream3.AudioFile
import com.lagradost.cloudstream3.IDownloadableMinimum
import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.USER_AGENT
import com.lagradost.cloudstream3.app
import com.lagradost.cloudstream3.mvvm.logError
import com.lagradost.cloudstream3.utils.Coroutines.atomicListOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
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
        TORRENT, MAGNET -> "application/x-bittorrent"
    }
}

private fun inferTypeFromUrl(url: String): ExtractorLinkType {
    val path = runCatching { URI(url).path?.lowercase() }
        .getOrNull() ?: url.lowercase()

    return when {
        path.contains(".m3u8") -> ExtractorLinkType.M3U8
        path.contains(".mpd") -> ExtractorLinkType.DASH
        path.endsWith(".torrent") -> ExtractorLinkType.TORRENT
        url.startsWith("magnet:", ignoreCase = true) -> ExtractorLinkType.MAGNET
        else -> ExtractorLinkType.VIDEO
    }
}

val INFER_TYPE: ExtractorLinkType? = null

val CLEARKEY_UUID: UUID =
    UUID(-0x1d8e62a7567a4c37L, 0x781AB030AF78D30EL)

val WIDEVINE_UUID: UUID =
    UUID(-0x121074568629b532L, -0x5c37d8232ae2de13L)

val PLAYREADY_UUID: UUID =
    UUID(-0x65fb0f8667bfbd7aL, -0x546d19a41f77a06bL)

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

    /**
     * Legacy plugin constructor. Keep this overload for existing plugins
     * that pass isM3u8 as a Boolean.
     */
    constructor(
        source: String,
        name: String,
        url: String,
        referer: String,
        quality: Int,
        isM3u8: Boolean = false,
        headers: Map<String, String> = mapOf(),
        extractorData: String? = null,
    ) : this(
        source = source,
        name = name,
        url = url,
        referer = referer,
        quality = quality,
        headers = headers,
        extractorData = extractorData,
        type = if (isM3u8) ExtractorLinkType.M3U8 else inferTypeFromUrl(url),
    )

    /**
     * Legacy constructor supporting both HLS and DASH flags.
     */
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
        type = when {
            isDash -> ExtractorLinkType.DASH
            isM3u8 -> ExtractorLinkType.M3U8
            else -> ExtractorLinkType.VIDEO
        },
    )

    @JsonIgnore
    fun getAllHeaders(): Map<String, String> {
        if (referer.isBlank()) return headers

        if (headers.keys.none { it.equals("referer", ignoreCase = true) }) {
            return headers + ("Referer" to referer)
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
) : ExtractorLink(
    source = source,
    name = name,
    url = url,
    referer = referer,
    quality = quality,
    headers = headers,
    extractorData = extractorData,
    type = type,
    audioTracks = audioTracks,
)

suspend fun newExtractorLink(
    source: String,
    name: String,
    url: String,
    type: ExtractorLinkType? = null,
    initializer: suspend ExtractorLink.() -> Unit = {},
): ExtractorLink {
    val link = ExtractorLink(
        source = source,
        name = name,
        url = url,
        referer = "",
        quality = Qualities.Unknown.value,
        type = type ?: inferTypeFromUrl(url),
    )

    link.initializer()
    return link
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

val schemaStripRegex = Regex(
    """^(https?:)?//(www\.)?""",
    RegexOption.IGNORE_CASE,
)

fun getQualityFromName(qualityName: String?): Int {
    if (qualityName == null) return Qualities.Unknown.value

    val normalized = qualityName.lowercase()
        .replace("p", "")
        .trim()

    return when (normalized) {
        "4k", "uhd" -> Qualities.P2160.value
        else -> normalized.toIntOrNull() ?: Qualities.Unknown.value
    }
}

private val packedRegex = Regex(
    """eval\(function\(p,a,c,k,e,.*\)\)""",
    RegexOption.DOT_MATCHES_ALL,
)

fun getPacked(string: String): String? =
    packedRegex.find(string)?.value

fun getAndUnpack(string: String): String {
    val packedText = getPacked(string) ?: return string
    return JsUnpacker(packedText).unpack() ?: string
}

fun httpsify(url: String): String =
    if (url.startsWith("//")) "https:$url" else url

fun ExtractorApi.fixUrl(url: String): String {
    if (url.startsWith("http", ignoreCase = true) || url.startsWith("{\"")) {
        return url
    }

    if (url.isEmpty()) return ""
    if (url.startsWith("//")) return "https:$url"
    if (url.startsWith("/")) return mainUrl.trimEnd('/') + url

    return "${mainUrl.trimEnd('/')}/$url"
}

suspend fun unshortenLinkSafe(url: String): String {
    return try {
        val request = Request.Builder()
            .url(url)
            .head()
            .build()

        app.baseClient.newCall(request).execute().use { response ->
            response.request.url.toString()
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        url
    }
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

    if (op == null || id == null || mode == null || hash == null) {
        return null
    }

    delay(1500)

    return app.post(
        requestUrl,
        headers = mapOf(
            "content-type" to "application/x-www-form-urlencoded",
            "referer" to requestUrl,
            "user-agent" to USER_AGENT,
        ),
        data = mapOf(
            "op" to op,
            "id" to id,
            "mode" to mode,
            "hash" to hash,
        ),
    ).text
}

abstract class ExtractorApi {
    abstract val name: String
    abstract val mainUrl: String
    abstract val requiresReferer: Boolean

    var sourcePlugin: String? = null

    @Throws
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
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError(e)
        }
    }

    @Throws
    open suspend fun getUrl(
        url: String,
        referer: String? = null,
    ): List<ExtractorLink>? = emptyList()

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
        val trimmedUrl = url.trim()

        if (isDirectStreamUrl(trimmedUrl)) {
            callback(
                newExtractorLink(name, name, trimmedUrl) {
                    this.referer = referer ?: url
                }
            )
            return
        }

        val response = app.get(
            trimmedUrl,
            referer = referer ?: mainUrl,
        ).text

        val unpacked = buildString {
            append(response)
            append('\n')
            append(getAndUnpack(response))
        }

        val streams = streamRegex.findAll(unpacked)
            .map { it.groupValues[1].replace("\\/", "/") }
            .distinct()
            .take(8)

        for (streamUrl in streams) {
            callback(
                newExtractorLink(name, name, streamUrl) {
                    this.referer = trimmedUrl
                    this.quality = Qualities.P720.value
                }
            )
        }
    }
}

private fun isDirectStreamUrl(url: String): Boolean =
    Regex(
        """\.(m3u8|mp4|mpd)(?:$|[?#])""",
        RegexOption.IGNORE_CASE,
    ).containsMatchIn(url)

val extractorApis: AtomicMutableList<ExtractorApi> = atomicListOf(
    GenericEmbedExtractor("StreamWish", "https://streamwish.to"),
    GenericEmbedExtractor("HlsWish", "https://hlswish.com"),
    GenericEmbedExtractor("FileMoon", "https://filemoon.sx"),
    GenericEmbedExtractor("VidHide", "https://vidhidepro.com"),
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

fun requireReferer(name: String): Boolean =
    getExtractorApiFromName(name).requiresReferer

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
    currentCoroutineContext().ensureActive()

    val currentUrl = httpsify(url.trim())
    if (currentUrl.isBlank()) return false

    if (isDirectStreamUrl(currentUrl)) {
        callback(
            newExtractorLink("Direct", "Direct Stream", currentUrl) {
                this.referer = referer ?: ""
            }
        )
        return true
    }

    val compareUrl = currentUrl.lowercase().replace(schemaStripRegex, "")
    val snapshot = extractorApis.withLock { it.toList() }

    // Try exact host matches first. Reverse order preserves the existing
    // behavior for plugins appended later.
    for (index in snapshot.lastIndex downTo 0) {
        val extractor = snapshot[index]
        val base = extractor.mainUrl.lowercase().replace(schemaStripRegex, "")

        if (base.isBlank() || !compareUrl.startsWith(base)) continue

        var emitted = false

        try {
            extractor.getUrl(currentUrl, referer, subtitleCallback) { link ->
                if (link.url.isNotBlank()) {
                    emitted = true
                    callback(link)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError(e)
        }

        if (emitted) return true
    }

    // Fuzzy matching for extractor hosts that do not exactly match.
    for (index in snapshot.lastIndex downTo 0) {
        val extractor = snapshot[index]

        if (
            extractor.mainUrl.length <= 8 ||
            Levenshtein.partialRatio(extractor.mainUrl, currentUrl) <= 80
        ) {
            continue
        }

        var emitted = false

        try {
            extractor.getUrl(currentUrl, referer, subtitleCallback) { link ->
                if (link.url.isNotBlank()) {
                    emitted = true
                    callback(link)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError(e)
        }

        if (emitted) return true
    }

    // Last-resort resolver for generic iframe/embed pages.
    var fallbackEmitted = false

    try {
        GenericEmbedExtractor(
            name = "Stream",
            mainUrl = currentUrl,
        ).getUrl(currentUrl, referer, subtitleCallback) { link ->
            if (link.url.isNotBlank()) {
                fallbackEmitted = true
                callback(link)
            }
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        logError(e)
    }

    return fallbackEmitted
}
