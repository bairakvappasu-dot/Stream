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
}
