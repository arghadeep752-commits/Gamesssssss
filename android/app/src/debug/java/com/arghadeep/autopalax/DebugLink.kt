package com.arghadeep.autopalax

import android.app.Activity
import android.content.Intent
import android.util.Log

/** For the emulator tests: starts the helper through a debugging service that needs no pairing, and a few switches. */
internal object DebugLink {
    fun handle(activity: Activity, intent: Intent?) {
        val address = intent?.getStringExtra("adb")
        val app = activity.applicationContext
        if (intent?.hasExtra("main_only") == true) Store(app).mainOnly = intent.getBooleanExtra("main_only", false)
        if (intent?.getBooleanExtra("dark", false) == true) Thread { Log.i("AutoPalaxTest", "dark: ${Hub.live.value?.goDark()}") }.start()
        if (address == null) return
        Thread {
            while (Hub.live.value == null) Thread.sleep(100)
            try {
                Hub.live.value!!.starter.run(address.substringBefore(':'), address.substringAfter(':').toInt())
                Log.i("AutoPalaxTest", "helper started")
            } catch (e: Exception) {
                Log.e("AutoPalaxTest", "helper failed", e)
            }
        }.start()
    }
}
