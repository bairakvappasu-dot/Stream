@file:Suppress("unused")

package com.lagradost.cloudstream3.extractors

import com.fasterxml.jackson.annotation.JsonProperty
import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.USER_AGENT
import com.lagradost.cloudstream3.app
import com.lagradost.cloudstream3.base64DecodeArray
import com.lagradost.cloudstream3.newSubtitleFile
import com.lagradost.cloudstream3.utils.AppUtils.tryParseJson
import com.lagradost.cloudstream3.utils.ExtractorApi
import com.lagradost.cloudstream3.utils.ExtractorLink
import com.lagradost.cloudstream3.utils.M3u8Helper
import com.lagradost.cloudstream3.utils.Qualities
import com.lagradost.cloudstream3.utils.getAndUnpack
import com.lagradost.cloudstream3.utils.getPacked
import com.lagradost.cloudstream3.utils.getQualityFromName
import com.lagradost.cloudstream3.utils.newExtractorLink
import java.net.URI
import java.net.URLDecoder
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

object JwPlayerHelper {
    private val sourcesRegex = Regex("""sources\s*:\s*\[([^\]]+)\]""", RegexOption.DOT_MATCHES_ALL)
    private val fileLabelRegex = Regex("""["']?file["']?\s*:\s*["']([^"']+)["'](?:[^}]*["']?label["']?\s*:\s*["']([^"']+)["'])?""")
    private val anyStreamRegex = Regex("""["'](https?://[^"'\s\\]+\.(?:m3u8|mp4|mpd)[^"'\s\\]*)["']""", RegexOption.IGNORE_CASE)
    private val trackRegex = Regex("""["']?file["']?\s*:\s*["'](https?://[^"']+\.(?:vtt|srt)[^"']*)["'](?:[^}]*["']?label["']?\s*:\s*["']([^"']+)["'])?""", RegexOption.IGNORE_CASE)

    suspend fun extractStreamLinks(
        script: String,
        name: String,
        mainUrl: String,
        callback: (ExtractorLink) -> Unit,
        subtitleCallback: (SubtitleFile) -> Unit,
        headers: Map<String, String> = emptyMap(),
    ) {
        val cleanScript = script.replace("\\/", "/")
        val referer = headers["Referer"] ?: headers["referer"] ?: mainUrl

        for (m in trackRegex.findAll(cleanScript)) {
            val subUrl = m.groupValues[1]
            val subLang = m.groupValues.getOrNull(2)?.ifBlank { "English" } ?: "English"
            subtitleCallback(newSubtitleFile(subLang, subUrl))
        }

        val emittedUrls = linkedSetOf<String>()
        val sourceBlock = sourcesRegex.find(cleanScript)?.groupValues?.getOrNull(1) ?: cleanScript
        for (m in fileLabelRegex.findAll(sourceBlock)) {
            val rawUrl = m.groupValues[1].trim()
            if (!rawUrl.startsWith("http") || rawUrl.endsWith(".vtt", true) || rawUrl.endsWith(".srt", true)) continue
            if (!emittedUrls.add(rawUrl)) continue
            val label = m.groupValues.getOrNull(2)?.trim()
            emitStream(name, rawUrl, referer, getQualityFromName(label), headers, callback)
        }

        if (emittedUrls.isEmpty()) {
            for (m in anyStreamRegex.findAll(cleanScript)) {
                val rawUrl = m.groupValues[1].trim()
                if (!emittedUrls.add(rawUrl)) continue
                emitStream(name, rawUrl, referer, Qualities.Unknown.value, headers, callback)
            }
        }
    }

    private suspend fun emitStream(
        name: String,
        streamUrl: String,
        referer: String,
        quality: Int,
        headers: Map<String, String>,
        callback: (ExtractorLink) -> Unit,
    ) {
        if (streamUrl.contains(".m3u8", ignoreCase = true)) {
            val generated = runCatching {
                M3u8Helper.generateM3u8(
                    source = name,
                    streamUrl = streamUrl,
                    referer = referer,
                    quality = quality,
                    headers = headers,
                )
            }.getOrDefault(emptyList())
            if (generated.isNotEmpty()) {
                generated.forEach(callback)
                return
            }
        }
        callback(
            newExtractorLink(name, name, streamUrl) {
                this.referer = referer
                this.quality = quality
                this.headers = headers
            }
        )
    }
}

class Ryderjet : VidHidePro() {
    override val mainUrl = "https://ryderjet.com"
}

class VidHideHub : VidHidePro() {
    override val mainUrl = "https://vidhidehub.com"
}

class VidHidePro1 : VidHidePro() {
    override val mainUrl = "https://filelions.live"
}

class VidHidePro2 : VidHidePro() {
    override val mainUrl = "https://filelions.online"
}

class VidHidePro3 : VidHidePro() {
    override val mainUrl = "https://filelions.to"
}

class VidHidePro4 : VidHidePro() {
    override val mainUrl = "https://kinoger.be"
}

class VidHidePro5 : VidHidePro() {
    override val mainUrl = "https://vidhidevip.com"
}

class VidHidePro6 : VidHidePro() {
    override val mainUrl = "https://vidhidepre.com"
}

class Smoothpre : VidHidePro() {
    override val name = "EarnVids"
    override val mainUrl = "https://smoothpre.com"
}

class Dhtpre : VidHidePro() {
    override val name = "EarnVids"
    override val mainUrl = "https://dhtpre.com"
}

class Peytonepre : VidHidePro() {
    override val name = "EarnVids"
    override val mainUrl = "https://peytonepre.com"
}

open class VidHidePro : ExtractorApi() {
    override val name = "VidHidePro"
    override val mainUrl = "https://vidhidepro.com"
    override val requiresReferer = true

    override suspend fun getUrl(
        url: String,
        referer: String?,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        val headers = mapOf(
            "Sec-Fetch-Dest" to "empty",
            "Sec-Fetch-Mode" to "cors",
            "Sec-Fetch-Site" to "cross-site",
            "Origin" to mainUrl,
            "User-Agent" to USER_AGENT,
        )
        val target = getEmbedUrl(url)
        val response = app.get(target, referer = referer)
        val script = if (!getPacked(response.text).isNullOrEmpty()) {
            getAndUnpack(response.text)
        } else {
            response.document.selectFirst("script:containsData(sources:)")?.data() ?: response.text
        }
        JwPlayerHelper.extractStreamLinks(script, name, mainUrl, callback, subtitleCallback, headers)
    }

    private fun getEmbedUrl(url: String): String = when {
        url.contains("/d/") -> url.replace("/d/", "/v/")
        url.contains("/download/") -> url.replace("/download/", "/v/")
        url.contains("/file/") -> url.replace("/file/", "/v/")
        else -> url.replace("/f/", "/v/")
    }
}

class Bysezejataos : ByseSX() {
    override val name = "Bysezejataos"
    override val mainUrl = "https://bysezejataos.com"
}

class ByseBuho : ByseSX() {
    override val name = "ByseBuho"
    override val mainUrl = "https://bysebuho.com"
}

class ByseVepoin : ByseSX() {
    override val name = "ByseVepoin"
    override val mainUrl = "https://bysevepoin.com"
}

class ByseQekaho : ByseSX() {
    override val name = "ByseQekaho"
    override val mainUrl = "https://byseqekaho.com"
}

open class ByseSX : ExtractorApi() {
    override val name = "Byse"
    override val mainUrl = "https://byse.sx"
    override val requiresReferer = true

    data class DetailsRoot(
        @JsonProperty("id") val id: Long = 0,
        @JsonProperty("code") val code: String = "",
        @JsonProperty("embed_frame_url") val embedFrameUrl: String = "",
    )

    data class PlaybackRoot(
        @JsonProperty("playback") val playback: Playback? = null,
    )

    data class Playback(
        @JsonProperty("iv") val iv: String = "",
        @JsonProperty("payload") val payload: String = "",
        @JsonProperty("key_parts") val keyParts: List<String> = emptyList(),
    )

    data class PlaybackDecrypt(
        @JsonProperty("sources") val sources: List<PlaybackDecryptSource> = emptyList(),
    )

    data class PlaybackDecryptSource(
        @JsonProperty("quality") val quality: String = "",
        @JsonProperty("label") val label: String = "",
        @JsonProperty("url") val url: String = "",
    )

    private fun b64UrlDecode(s: String): ByteArray {
        val fixed = s.replace('-', '+').replace('_', '/')
        val pad = (4 - fixed.length % 4) % 4
        return base64DecodeArray(fixed + "=".repeat(pad))
    }

    private fun getBaseUrl(url: String): String {
        val u = URI(url)
        return "${u.scheme ?: "https"}://${u.host}"
    }

    private fun getCodeFromUrl(url: String): String {
        val path = runCatching { URLDecoder.decode(URI(url).rawPath ?: "", "UTF-8") }.getOrDefault(url)
        return path.trimEnd('/').substringAfterLast('/')
    }

    private suspend fun getDetails(targetUrl: String): DetailsRoot? {
        val base = getBaseUrl(targetUrl)
        val code = getCodeFromUrl(targetUrl)
        return app.get("$base/api/videos/$code/embed/details").parsedSafe<DetailsRoot>()
    }

    private suspend fun getPlayback(targetUrl: String): PlaybackRoot? {
        val details = getDetails(targetUrl) ?: return null
        val embedFrameUrl = details.embedFrameUrl.ifBlank { return null }
        val embedBase = getBaseUrl(embedFrameUrl)
        val code = getCodeFromUrl(embedFrameUrl)
        val playbackUrl = "$embedBase/api/videos/$code/embed/playback"
        val headers = mapOf(
            "accept" to "*/*",
            "accept-language" to "en-US,en;q=0.5",
            "referer" to embedFrameUrl,
            "x-embed-parent" to targetUrl,
        )
        return app.get(playbackUrl, headers = headers).parsedSafe<PlaybackRoot>()
    }

    private fun decryptPlayback(playback: Playback): List<PlaybackDecryptSource> {
        if (playback.keyParts.size < 2) return emptyList()
        val keyBytes = b64UrlDecode(playback.keyParts[0]) + b64UrlDecode(playback.keyParts[1])
        val ivBytes = b64UrlDecode(playback.iv)
        val cipherBytes = b64UrlDecode(playback.payload)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(128, ivBytes))
        val plainStr = String(cipher.doFinal(cipherBytes), Charsets.UTF_8)
        return tryParseJson<PlaybackDecrypt>(plainStr)?.sources.orEmpty()
    }

    override suspend fun getUrl(
        url: String,
        referer: String?,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        val refererUrl = getBaseUrl(url)
        val playback = getPlayback(url)?.playback ?: return
        val sources = runCatching { decryptPlayback(playback) }.getOrDefault(emptyList())
        val headers = mapOf("Referer" to refererUrl)
        for (src in sources) {
            if (src.url.isBlank()) continue
            val q = getQualityFromName(src.quality.ifBlank { src.label })
            val generated = runCatching {
                M3u8Helper.generateM3u8(name, src.url, mainUrl, quality = q, headers = headers)
            }.getOrDefault(emptyList())
            if (generated.isNotEmpty()) {
                generated.forEach(callback)
            } else {
                callback(
                    newExtractorLink(name, name, src.url) {
                        this.referer = refererUrl
                        this.quality = q
                        this.headers = headers
                    }
                )
            }
        }
    }
}

open class YoutubeExtractor : ExtractorApi() {
    override val name = "YouTube"
    override val mainUrl = "https://www.youtube.com"
    override val requiresReferer = false

    override suspend fun getUrl(
        url: String,
        referer: String?,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit,
    ) {
        callback(
            newExtractorLink(name, "YouTube Trailer", url) {
                this.quality = Qualities.P1080.value
            }
        )
    }
}

class YoutubeShortLinkExtractor : YoutubeExtractor() {
    override val mainUrl = "https://youtu.be"
}

class YoutubeMobileExtractor : YoutubeExtractor() {
    override val mainUrl = "https://m.youtube.com"
}

class YoutubeNoCookieExtractor : YoutubeExtractor() {
    override val mainUrl = "https://www.youtube-nocookie.com"
}
