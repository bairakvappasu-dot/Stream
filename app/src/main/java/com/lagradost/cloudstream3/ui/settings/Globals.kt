package com.lagradost.cloudstream3.ui.settings

object Globals {
    const val PHONE = 1
    const val TV = 2
    const val EMULATOR = 4

    fun isLayout(layout: Int): Boolean = layout == PHONE

    fun isLayout(vararg layouts: Int): Boolean = layouts.any { it == PHONE }
}
