package com.lagradost.cloudstream3.utils

import com.lagradost.cloudstream3.app
import java.net.URI

class M3u8Helper {
    companion object {
        suspend fun generateM3u8(
            source: String,
            streamUrl: String,
            referer: String,
            quality: Int? = null,
            headers: Map<String, String> = mapOf(),
            name: String = source,
        ): List<ExtractorLink> {
            return M3u8Helper2.generateM3u8(source, streamUrl, referer, quality, headers, name)
        }
    }

    data class M3u8Stream(
        val streamUrl: String,
        val quality: Int? = null,
        val headers: Map<String, String> = mapOf(),
    )

    suspend fun m3u8Generation(m3u8: M3u8Stream, returnThis: Boolean? = true): List<M3u8Stream> {
        return M3u8Helper2.m3u8Generation(m3u8, returnThis ?: true)
    }
}

object M3u8Helper2 {
    private val qualityRegex =
        Regex("""#EXT-X-STREAM-INF:[^\n]*RESOLUTION=\d+x(\d+)[^\n]*\r?\n([^\r\n#]+)""")

    suspend fun generateM3u8(
        source: String,
        streamUrl: String,
        referer: String,
        quality: Int? = null,
        headers: Map<String, String> = mapOf(),
        name: String = source,
    ): List<ExtractorLink> {
        return m3u8Generation(
            M3u8Helper.M3u8Stream(
                streamUrl = streamUrl,
                quality = quality,
                headers = headers,
            ),
            returnThis = true,
        ).map { stream ->
            newExtractorLink(
                source = source,
                name = name,
                url = stream.streamUrl,
                type = ExtractorLinkType.M3U8,
            ) {
                this.referer = referer
                this.quality = stream.quality ?: Qualities.Unknown.value
                this.headers = stream.headers
            }
        }
    }

    suspend fun m3u8Generation(
        m3u8: M3u8Helper.M3u8Stream,
        returnThis: Boolean = true,
    ): List<M3u8Helper.M3u8Stream> {
        val out = mutableListOf<M3u8Helper.M3u8Stream>()
        val body = runCatching {
            app.get(m3u8.streamUrl, headers = m3u8.headers).text
        }.getOrNull().orEmpty()

        if (body.contains("#EXT-X-STREAM-INF")) {
            val baseUri = runCatching { URI(m3u8.streamUrl) }.getOrNull()
            for (match in qualityRegex.findAll(body)) {
                val res = match.groupValues[1].toIntOrNull()
                val rel = match.groupValues[2].trim()
                if (rel.isBlank()) continue
                val resolved = runCatching {
                    if (rel.startsWith("http")) rel else baseUri?.resolve(rel)?.toString() ?: rel
                }.getOrDefault(rel)
                out.add(
                    M3u8Helper.M3u8Stream(
                        streamUrl = resolved,
                        quality = res ?: m3u8.quality,
                        headers = m3u8.headers,
                    )
                )
            }
        }
        if (returnThis || out.isEmpty()) {
            out.add(m3u8)
        }
        return out.distinctBy { it.streamUrl }
    }
}
