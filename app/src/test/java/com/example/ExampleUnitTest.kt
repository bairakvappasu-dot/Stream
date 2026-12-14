package com.example

import com.example.provider.ExtensionRepoManager
import com.example.provider.SecurityGuard
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ExampleUnitTest {
    @Test
    fun normalizeRepoUrl_convertsGithubBlobToRaw() {
        val input = "https://github.com/NivinCNC/CNCVerse-Cloud-Stream-Extension/blob/builds/CNC.json"
        val expected = "https://raw.githubusercontent.com/NivinCNC/CNCVerse-Cloud-Stream-Extension/builds/CNC.json"
        assertEquals(expected, ExtensionRepoManager.normalizeRepoUrl(input))
    }

    @Test
    fun securityGuard_validatesSafeHttpsAndRejectsDangerousSchemes() {
        assertTrue(SecurityGuard.isSafeUrl("https://raw.githubusercontent.com/example/CNC.json", requireHttps = true))
        assertTrue(SecurityGuard.isSafeUrl("https://raw.githubusercontent.com/example/CNC Verse.cs3", requireHttps = true))
        assertFalse(SecurityGuard.isSafeUrl("http://example.com/CNC.json", requireHttps = true))
        assertFalse(SecurityGuard.isSafeUrl("javascript:alert(1)", requireHttps = false))
        assertFalse(SecurityGuard.isSafeUrl("https://example.com/payload.apk", requireHttps = true))
    }

    @Test
    fun securityGuard_allowsOpaqueCloudStreamIdentifiers() {
        assertTrue(SecurityGuard.isSafeMediaIdentifier("""{"id":12345,"type":"movie"}"""))
        assertTrue(SecurityGuard.isSafeMediaIdentifier("/movie/leo-2023"))
        assertFalse(SecurityGuard.isSafeMediaIdentifier("javascript:alert(1)"))
    }

    @Test
    fun securityGuard_rejectsMissingCs3Archive() {
        val missing = File("/tmp/non_existent_plugin_test.cs3")
        val (valid, _) = SecurityGuard.inspectCs3Archive(missing)
        assertFalse(valid)
    }

    @Test
    fun appSettings_normalizesOutOfRangeValues() {
        val normalized = com.example.provider.AppSettings.normalize(
            com.example.provider.AppSettings(
                themeMode = "neon",
                defaultPlaybackSpeed = 9.0f,
                seekIncrementSec = 42,
                defaultResizeMode = 9,
                preferredQuality = "8k",
                decoderMode = "invalid",
                audioBoostPercent = 500,
            )
        )
        assertEquals("dark", normalized.themeMode)
        assertEquals(1.0f, normalized.defaultPlaybackSpeed, 0.001f)
        assertEquals(10, normalized.seekIncrementSec)
        assertEquals(2, normalized.defaultResizeMode)
        assertEquals("auto", normalized.preferredQuality)
        assertEquals("auto", normalized.decoderMode)
        assertEquals(200, normalized.audioBoostPercent)
    }

    @Test
    fun pickPreferredLink_selectsMatchingQualityOrFallsBack() {
        val links = listOf(
            com.example.provider.StreamLink(name = "Backup", url = "https://a.example/480.mp4", quality = "480p"),
            com.example.provider.StreamLink(name = "FastHLS", url = "https://b.example/1080.m3u8", quality = "1080p", type = "hls"),
        )
        val picked = com.example.ui.SpidyViewModel.pickPreferredLink(links, "1080p")
        assertEquals("FastHLS", picked.name)
    }
}

