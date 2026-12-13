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
    if (url.startsWith("magnet:", ignoreCase = true)) return ExtractorLinkType.MAGNET
    val path = runCatching { URI(url).path?.lowercase() }.getOrNull() ?: url.lowercase()
    return when {
        path.contains(".m3u8") -> ExtractorLinkType.M3U8
        path.contains(".mpd") -> ExtractorLinkType.DASH
        path.endsWith(".torrent") -> ExtractorLinkType.TORRENT
        url.contains("format=m3u8", ignoreCase = true) -> ExtractorLinkType.M3U8
        url.contains("format=mpd", ignoreCase = true) -> ExtractorLinkType.DASH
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
        type = if (isM3u8) ExtractorLinkType.M3U8 else if (isDash) ExtractorLinkType.DASH else inferTypeFromUrl(url),
        headers = headers,
        extractorData = extractorData,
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
        isDash: Boolean = false,
        audioTracks: List<AudioFile> = emptyList(),
    ) : this(
        source = source,
        name = name,
        url = url,
        referer = referer,
        quality = quality,
        type = if (isM3u8) ExtractorLinkType.M3U8 else if (isDash) ExtractorLinkType.DASH else inferTypeFromUrl(url),
        headers = headers,
        extractorData = extractorData,
        audioTracks = audioTracks,
    )

    // Helper for subtitle support
    constructor(
        source: String,
        name: String,
        url: String,
        referer: String,
        quality: Int,
        sub: SubtitleFile?,
        extractorData: String? = null,
    ) : this(
        source = source,
        name = name,
        url = url,
        referer = referer,
        quality = quality,
        headers = mapOf("Subtitles" to "$sub"),
        extractorData = extractorData,
    )

    companion object {
        const val PREFIX = "CloudStream_"
    }
}
