package com.arghadeep.taar

import org.junit.Assert.*
import org.junit.Test

class ScreenTest {
    @Test fun describesAScreen() {
        val xml = """<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0"><node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.android.settings" content-desc="" checkable="false" checked="false" clickable="false" enabled="true" focused="false" scrollable="false" password="false" selected="false" bounds="[0,0][1080,2400]"><node text="Wi-Fi &amp; internet" resource-id="android:id/title" class="android.widget.TextView" content-desc="" clickable="true" enabled="true" bounds="[100,300][500,400]"/><node text="" resource-id="android:id/switch_widget" class="android.widget.Switch" content-desc="Bluetooth" checkable="true" checked="true" clickable="true" enabled="true" bounds="[900,600][1000,700]"/><node text="Search" class="android.widget.EditText" content-desc="" focused="true" enabled="true" bounds="[0,0][1080,200]"/><node text="gone" class="android.widget.TextView" content-desc="" bounds="[0,0][0,0]"/></node></hierarchy>"""
        val s = Screen.scale(1080, 2400)
        assertEquals(1.875f, s, 0.001f)
        val text = Screen.describe(xml, s)
        println(text)
        assertTrue(text.startsWith("App: com.android.settings. A text field has the cursor."))
        assertTrue(text.contains("(160, 187) \"Wi-Fi & internet\"  [button]"))
        assertTrue(text.contains("(507, 347) \"Bluetooth\"  [switched on]"))
        assertFalse(text.contains("gone"))
        assertEquals(1f, Screen.scale(480, 800), 0f)
    }

    @Test fun fileNamesStayInTheFolder() {
        assertEquals("passwd", Store.safeName("../../etc/passwd"))
        assertEquals("boot.img", Store.safeName("a\\b/boot.img"))
        assertEquals("file", Store.safeName("..")); assertEquals("file", Store.safeName("")); assertEquals("x_y.zip", Store.safeName("x?y.zip"))
    }

    @Test fun readsProperties() {
        val p = PhoneInfo.parse("[ro.product.model]: [Redmi 5A]\n[ro.empty]: []\n[a.b]: [x [y]]\n")
        assertEquals("Redmi 5A", p["ro.product.model"]); assertEquals("", p["ro.empty"])
    }
}
