package app.verdland.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class QmpTest {
    private val events = LinkedBlockingQueue<String>()

    private fun connect(answer: (JSONObject) -> List<String>?): Qmp {
        val toApp = PipedOutputStream()
        val fromApp = PipedInputStream()
        val line = Connection(PipedInputStream(toApp, 1 shl 16), PipedOutputStream(fromApp)) { toApp.close() }
        thread(isDaemon = true) {
            fun say(s: String) { toApp.write("$s\r\n".toByteArray()); toApp.flush() }
            say("""{"QMP": {"version": {}, "capabilities": ["oob"]}}""")
            fromApp.bufferedReader().forEachLine { l -> answer(JSONObject(l))?.forEach(::say) ?: toApp.close() }
        }
        return Qmp(line) { name, data -> events += "$name ${data.optString("reason")}" }
    }

    @Test fun commandsEventsAndErrors() {
        val q = connect {
            when (it.getString("execute")) {
                "qmp_capabilities" -> listOf("""{"return": {}}""")
                // an event may arrive before the answer
                "query-status" -> listOf("""{"event": "SHUTDOWN", "data": {"reason": "guest-shutdown"}}""", """{"return": {"status": "running"}}""")
                "query-blockstats" -> listOf("""{"return": [{"stats": {"rd_bytes": 5, "wr_bytes": 7}}, {"stats": {"rd_bytes": 1, "wr_bytes": 0}}]}""")
                "screendump" -> listOf("""{"error": {"class": "GenericError", "desc": "no ${it.getJSONObject("arguments").getString("format")}"}}""")
                else -> null
            }
        }
        assertEquals("running", q.status())
        assertEquals("SHUTDOWN guest-shutdown", events.poll(5, TimeUnit.SECONDS))
        assertEquals(13, q.diskBytes())
        assertEquals("screendump: no png", assertThrows(IOException::class.java) { q.screenshot("/x") }.message)
        assertEquals("running", q.status())
        // the PC stops while a command waits for its answer
        assertThrows(IOException::class.java) { q.command("quit") }
        assertThrows(IOException::class.java) { q.status() }
    }
}
