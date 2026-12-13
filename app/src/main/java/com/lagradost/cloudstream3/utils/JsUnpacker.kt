package com.lagradost.cloudstream3.utils

import java.util.regex.Pattern

class JsUnpacker(private val packedJS: String?) {
    fun detect(): Boolean {
        val js = packedJS ?: return false
        val p = Pattern.compile("""eval\(function\(p,a,c,k,e,[rd]\)""")
        return p.matcher(js.replace(" ", "")).find()
    }

    fun unpack(): String? {
        val js = packedJS ?: return null
        return runCatching {
            val p = Pattern.compile(
                """\}\('(.*)',\s*(\d+),\s*(\d+),\s*'(.*?)'\.split\('\|'\)""",
                Pattern.DOTALL
            )
            val m = p.matcher(js)
            if (!m.find()) return null
            val payload = m.group(1) ?: return null
            val radix = m.group(2)?.toIntOrNull() ?: 36
            val count = m.group(3)?.toIntOrNull() ?: 0
            val symtab = (m.group(4) ?: "").split("|")
            if (symtab.size < count) return null

            val unbaser = Unbaser(radix)
            val wordPattern = Pattern.compile("""\b\w+\b""")
            val wm = wordPattern.matcher(payload)
            val sb = StringBuffer()
            while (wm.find()) {
                val word = wm.group()
                val idx = unbaser.unbase(word)
                val replacement = if (idx in 0 until symtab.size && symtab[idx].isNotEmpty()) {
                    symtab[idx]
                } else {
                    word
                }
                wm.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(replacement))
            }
            wm.appendTail(sb)
            sb.toString()
        }.getOrNull()
    }

    private class Unbaser(private val base: Int) {
        private val alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
        private val selector: Int = when {
            base > 62 -> 95
            base > 54 -> 62
            base > 52 -> 54
            else -> 52
        }

        fun unbase(str: String): Int {
            if (base <= 36) {
                return str.toIntOrNull(base) ?: -1
            }
            var result = 0
            val dict = if (selector == 62) alphabet else alphabet
            for (ch in str) {
                val pos = dict.indexOf(ch)
                if (pos < 0 || pos >= base) return -1
                result = result * base + pos
            }
            return result
        }
    }
}
