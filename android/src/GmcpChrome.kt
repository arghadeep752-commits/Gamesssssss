package org.godotengine.editor.gmcp

import android.app.Activity
import android.content.ComponentName
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.util.Log
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsCallback
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.customtabs.CustomTabsSession

/**
 * Claude in the real Chrome, as a sheet over the left side of the window. Here Google's own login
 * works, with all accounts of the phone. Needs Chrome 120.
 */
internal class GmcpChrome(private val activity: Activity, private val onEdge: (Int) -> Unit) {
	companion object {
		private const val TAG = "GmcpChrome"
		private const val CHROME = "com.android.chrome"
	}

	private var connection: CustomTabsServiceConnection? = null
	private var session: CustomTabsSession? = null

	private val callback = object : CustomTabsCallback() {
		override fun onActivityLayout(left: Int, top: Int, right: Int, bottom: Int, state: Int, extras: Bundle) {
			if (state == ACTIVITY_LAYOUT_STATE_SIDE_SHEET) activity.runOnUiThread { onEdge(right) }
		}
	}

	/** 0 when Chrome is missing. */
	val version: Int
		get() = try {
			activity.packageManager.getPackageInfo(CHROME, 0).versionName?.substringBefore('.')?.toIntOrNull() ?: 0
		} catch (_: android.content.pm.PackageManager.NameNotFoundException) {
			0
		}

	fun open(url: String, width: Int) {
		if (session != null) {
			launch(url, width)
			return
		}
		val link = object : CustomTabsServiceConnection() {
			override fun onCustomTabsServiceConnected(name: ComponentName, client: CustomTabsClient) {
				client.warmup(0)
				session = client.newSession(callback)
				launch(url, width)
			}

			override fun onServiceDisconnected(name: ComponentName) {
				session = null
			}
		}
		connection = link
		if (!CustomTabsClient.bindCustomTabsService(activity, CHROME, link)) {
			connection = null
			launch(url, width)
		}
	}

	@Suppress("DEPRECATION")
	private fun launch(url: String, width: Int) {
		val dark = CustomTabColorSchemeParams.Builder().setToolbarColor(Color.rgb(32, 34, 41)).build()
		val tab = CustomTabsIntent.Builder(session)
			.setInitialActivityWidthPx(width)
			.setInitialActivityHeightPx(activity.window.decorView.height)
			.setActivitySideSheetBreakpointDp(600)
			.setActivitySideSheetPosition(CustomTabsIntent.ACTIVITY_SIDE_SHEET_POSITION_START)
			.setActivitySideSheetDecorationType(CustomTabsIntent.ACTIVITY_SIDE_SHEET_DECORATION_TYPE_DIVIDER)
			.setActivitySideSheetMaximizationEnabled(true)
			.setBackgroundInteractionEnabled(true)
			.setColorScheme(CustomTabsIntent.COLOR_SCHEME_DARK)
			.setDefaultColorSchemeParams(dark)
			.setShareState(CustomTabsIntent.SHARE_STATE_OFF)
			.setUrlBarHidingEnabled(true)
			.build()
		tab.intent.setPackage(CHROME)
		tab.intent.data = Uri.parse(url)
		try {
			// Chrome only makes a sheet for a window that waits for a result.
			activity.startActivityForResult(tab.intent, 4713)
		} catch (e: Exception) {
			Log.e(TAG, "Could not open Chrome", e)
		}
	}

	fun destroy() {
		connection?.let { runCatching { activity.unbindService(it) } }
		connection = null
		session = null
	}
}
