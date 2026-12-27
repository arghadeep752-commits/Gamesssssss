package com.arghadeep.taar

import android.content.Intent

/** Does nothing. The test build has a version that can connect without a cable. */
object DebugLink {
    fun handle(@Suppress("UNUSED_PARAMETER") intent: Intent?) = Unit
}
