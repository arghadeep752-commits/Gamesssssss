package com.arghadeep.autopalax

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

class SoundAndProjectTest {
    private val rate = 11025

    /** Drums on each beat, a hi-hat between them, a soft chord and some noise. */
    private fun song(bpm: Double, seconds: Int, offset: Double): FloatArray {
        val random = Random(4)
        val beat = 60 / bpm
        return FloatArray(rate * seconds) { i ->
            val t = i / rate.toDouble()
            val since = ((t - offset) % beat + beat) % beat
            val half = ((t - offset + beat / 2) % beat + beat) % beat
            val kick = if (t < offset) 0.0 else sin(2 * PI * 60 * since) * exp(-since * 18) * 0.8
            val hat = if (t < offset) 0.0 else random.nextDouble(-1.0, 1.0) * exp(-half * 60) * 0.15
            (kick + hat + sin(2 * PI * 220 * t) * 0.08 + random.nextDouble(-0.005, 0.005)).toFloat()
        }
    }

    @Test fun findsTempoAndBeats() {
        for (bpm in listOf(84.0, 100.0, 128.0, 150.0)) {
            val samples = song(bpm, 20, 0.37)
            val finder = Beats(rate)
            samples.toList().chunked(4000).forEach { finder.add(it.toFloatArray(), it.size) }
            val r = finder.finish()
            println("$bpm: found ${r.bpm}, first ${r.beats.take(4)}, hits ${r.hits.take(4)}, loudness ${r.loudness.take(3)}")
            assertTrue("$bpm was heard as ${r.bpm}", abs(r.bpm - bpm) < 1.5)
            val step = 60_000 / bpm
            val off = r.beats.drop(2).dropLast(2).map { ms -> val x = ((ms - 370) % step + step) % step; minOf(x, step - x) }
            assertTrue("$bpm: beats are off by ${off.max()} ms", off.max() < 35)
        }
    }

    @Test fun silenceHasNoBeat() {
        val finder = Beats(rate)
        finder.add(FloatArray(rate * 5), rate * 5)
        assertTrue(finder.finish().beats.isEmpty())
    }

    private val good = """<?xml version='1.0' encoding='UTF-8' ?>
        <!-- Created by hand -->
        <scene title="Test" width="1080" height="1920" totalTime="4000" fps="30">
          <text id="2" label="Title" startTime="0" endTime="2000"><transform><opacity><kf t="0.0" v="0"/><kf t="0.2" v="1" e="cubicBezier 0 0 0.2 1"/></opacity></transform><content>হ্যালো</content></text>
          <embedScene id="3" label="Group" startTime="0" endTime="4000"><scene title="" width="10" height="10"><shape id="2" label="in" startTime="0" endTime="9000"/></scene></embedScene>
          <shape id="1" label="Clip" startTime="0" endTime="4000" fillVideo="content://media/external/video/media/7"/>
        </scene>"""

    @Test fun acceptsGoodProjects() {
        val r = ProjectCheck.check(good)
        assertEquals(emptyList<String>(), r.problems)
        assertEquals("\"Test\", 1080 x 1920, 30 fps, 4.0 s, 1 text, 1 embedScene, 2 shape", r.summary)
        assertEquals(listOf("content://media/external/video/media/7"), r.media)
    }

    @Test fun findsMistakes() {
        fun has(xml: String, part: String, exists: Boolean = true) = ProjectCheck.check(xml) { exists }.problems.let { assertTrue("$it", it.any { p -> p.contains(part) }) }
        has(good.replace("</text>", ""), "cannot be read")
        has(good.replace("t=\"0.2\"", "t=\"400\""), "fraction")
        has(good.replace("id=\"1\"", "id=\"3\""), "used twice")
        has(good.replace("endTime=\"2000\"", "endTime=\"0\""), "ends at")
        has(good.replace("totalTime=\"4000\"", "totalTime=\"3000\""), "totalTime")
        has(good, "no media", exists = false)
    }
}
