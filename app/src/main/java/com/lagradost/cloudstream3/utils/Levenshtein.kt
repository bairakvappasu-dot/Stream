package com.lagradost.cloudstream3.utils

object Levenshtein {
    fun partialRatio(s1: String, s2: String): Int {
        val a = s1.lowercase()
        val b = s2.lowercase()
        if (a.isEmpty() || b.isEmpty()) return 0
        if (b.contains(a) || a.contains(b)) return 100
        val shorter = if (a.length <= b.length) a else b
        val longer = if (a.length <= b.length) b else a
        var best = 0
        for (i in 0..(longer.length - shorter.length)) {
            val sub = longer.substring(i, i + shorter.length)
            var matches = 0
            for (k in shorter.indices) {
                if (shorter[k] == sub[k]) matches++
            }
            val pct = (matches * 100) / shorter.length
            if (pct > best) best = pct
        }
        return best
    }
}
