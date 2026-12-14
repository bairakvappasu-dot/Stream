package com.lagradost.cloudstream3.network

import com.lagradost.cloudstream3.USER_AGENT
import okhttp3.Interceptor
import okhttp3.Response
import java.util.concurrent.ConcurrentHashMap

class CloudflareKiller : Interceptor {
    companion object {
        val savedCookies: ConcurrentHashMap<String, MutableMap<String, String>> = ConcurrentHashMap()

        fun parseCookieMap(headers: List<String>): Map<String, String> {
            val map = linkedMapOf<String, String>()
            for (header in headers) {
                val firstPart = header.substringBefore(";").trim()
                val eqIdx = firstPart.indexOf('=')
                if (eqIdx > 0) {
                    val name = firstPart.substring(0, eqIdx).trim()
                    val value = firstPart.substring(eqIdx + 1).trim()
                    if (name.isNotEmpty()) map[name] = value
                }
            }
            return map
        }
    }

    fun getCookieHeaders(url: String): Map<String, String> {
        val host = runCatching { java.net.URI(url).host }.getOrNull() ?: return emptyMap()
        val cookies = savedCookies[host].orEmpty()
        if (cookies.isEmpty()) return emptyMap()
        val cookieStr = cookies.entries.joinToString("; ") { "${it.key}=${it.value}" }
        return mapOf("Cookie" to cookieStr)
    }

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val host = original.url.host
        val builder = original.newBuilder()

        if (original.header("User-Agent").isNullOrBlank()) {
            builder.header("User-Agent", USER_AGENT)
        }
        if (original.header("Accept").isNullOrBlank()) {
            builder.header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
        }
        if (original.header("Accept-Language").isNullOrBlank()) {
            builder.header("Accept-Language", "en-US,en;q=0.9")
        }

        val stored = savedCookies[host]
        if (!stored.isNullOrEmpty() && original.header("Cookie").isNullOrBlank()) {
            builder.header("Cookie", stored.entries.joinToString("; ") { "${it.key}=${it.value}" })
        }

        val response = chain.proceed(builder.build())
        val setCookies = response.headers("Set-Cookie")
        if (setCookies.isNotEmpty()) {
            val parsed = parseCookieMap(setCookies)
            if (parsed.isNotEmpty()) {
                savedCookies.getOrPut(host) { ConcurrentHashMap() }.putAll(parsed)
            }
        }
        return response
    }
}
