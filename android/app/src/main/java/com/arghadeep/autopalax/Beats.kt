package com.arghadeep.autopalax

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** Finds tempo, beats and hits in a piece of sound. Takes mono samples between -1 and 1. */
class Beats(private val rate: Int) {
    class Result(val bpm: Double, val beats: List<Int>, val hits: List<Int>, val loudness: List<Double>, val loudnessStepMs: Int)

    private val hop = rate / 100
    private val low = Band(150f)
    private val mid = Band(2000f)
    private var held = 0
    private val sums = DoubleArray(3)
    private val energy = ArrayList<FloatArray>()
    private val power = ArrayList<Float>()

    /** A simple low-pass filter. What it takes away is the band above it. */
    private inner class Band(hz: Float) {
        private val a = 1f - exp(-2.0 * Math.PI * hz / rate).toFloat()
        private var y1 = 0f
        private var y2 = 0f
        fun pass(x: Float): Float {
            y1 += a * (x - y1)
            y2 += a * (y1 - y2)
            return y2
        }
    }

    fun add(samples: FloatArray, count: Int) {
        for (i in 0 until count) {
            val x = samples[i]
            val bass = low.pass(x)
            val below = mid.pass(x)
            val middle = below - bass
            val high = x - below
            sums[0] += (bass * bass).toDouble()
            sums[1] += (middle * middle).toDouble()
            sums[2] += (high * high).toDouble()
            if (++held == hop) {
                energy += FloatArray(3) { b -> ln(1e-7 + sums[b] / hop).toFloat() }
                power += (sums.sum() / hop).toFloat()
                sums.fill(0.0)
                held = 0
            }
        }
    }

    fun finish(): Result {
        val n = energy.size
        if (n < 100) return Result(0.0, emptyList(), emptyList(), loudness(), STEP)
        // How much louder each band gets, compared with two steps before.
        val rise = FloatArray(n)
        for (i in 2 until n) for (b in 0..2) rise[i] += max(0f, energy[i][b] - energy[i - 2][b]).coerceAtMost(6f) * WEIGHT[b]
        // Quiet parts make large jumps out of nothing.
        val loudest = power.max().coerceAtLeast(1e-9f)
        for (i in 0 until n) if (power[min(i + 2, n - 1)] < loudest * 1e-4f) rise[i] = 0f
        val onset = FloatArray(n)
        for (i in 0 until n) {
            var sum = 0f
            val from = max(0, i - 40)
            val to = min(n - 1, i + 40)
            for (k in from..to) sum += rise[k]
            onset[i] = max(0f, rise[i] - sum / (to - from + 1))
        }
        val spread = sqrt(onset.sumOf { (it * it).toDouble() } / n).toFloat()
        if (spread < 1e-4f) return Result(0.0, emptyList(), emptyList(), loudness(), STEP)
        for (i in 0 until n) onset[i] /= spread

        val period = period(onset)
        val beats = follow(onset, period)
        val hits = (3 until n - 3)
            .filter { i -> onset[i] > 2.5f && (i - 3..i + 3).all { onset[it] <= onset[i] } }
            .sortedByDescending { onset[it] }.fold(ArrayList<Int>()) { kept, i -> if (kept.size < 40 && kept.none { abs(it - i) < 15 }) kept += i; kept }.sorted()
        val bpm = if (beats.size > 2) 6000.0 * (beats.size - 1) / (beats.last() - beats.first()) else 6000.0 / period
        return Result((bpm * 10).roundToInt() / 10.0, beats.map { it * 10 }, hits.map { it * 10 }, loudness(), STEP)
    }

    /** The distance between two beats, in steps of 10 ms. */
    private fun period(onset: FloatArray): Double {
        val n = onset.size
        var best = 50
        var bestScore = -1.0
        val scores = DoubleArray(202)
        for (lag in 28..200) {
            var sum = 0.0
            for (i in lag until n) sum += onset[i] * onset[i - lag]
            // People feel tempos near 120 as the beat.
            val away = ln(lag / 50.0) / ln(2.0)
            scores[lag] = sum / (n - lag) * exp(-0.5 * (away / 0.9) * (away / 0.9))
        }
        for (lag in 29..199) {
            val score = scores[lag] + 0.5 * (scores[lag - 1] + scores[lag + 1])
            if (score > bestScore) { bestScore = score; best = lag }
        }
        val around = scores[best - 1] + scores[best] + scores[best + 1]
        return if (around <= 0) best.toDouble() else ((best - 1) * scores[best - 1] + best * scores[best] + (best + 1) * scores[best + 1]) / around
    }

    /** Picks the row of beats that fits best to both the hits and an even tempo. */
    private fun follow(onset: FloatArray, period: Double): List<Int> {
        val n = onset.size
        val score = DoubleArray(n)
        val before = IntArray(n) { -1 }
        val from = (period * 0.5).roundToInt().coerceAtLeast(1)
        val to = (period * 2).roundToInt()
        for (i in 0 until n) {
            var best = 0.0
            for (d in from..to) {
                val j = i - d
                if (j < 0) break
                val off = ln(d / period)
                val value = score[j] - 100 * off * off
                if (value > best) { best = value; before[i] = j }
            }
            score[i] = onset[i] + best
        }
        var at = (max(0, n - to) until n).maxBy { score[it] }
        val beats = ArrayList<Int>()
        while (at >= 0) { beats += at; at = before[at] }
        beats.reverse()
        // No beats in the silence before and after the music.
        val loudest = power.max()
        return beats.dropWhile { power[min(it + 3, n - 1)] < loudest * 1e-3f }.dropLastWhile { power[min(it + 3, n - 1)] < loudest * 1e-3f }
    }

    /** In dB below full scale, for each two seconds. */
    private fun loudness(): List<Double> = power.chunked(STEP / 10).map { part ->
        (100 * log10(part.average().coerceAtLeast(1e-9))).roundToInt() / 10.0
    }

    private companion object {
        const val STEP = 2000
        val WEIGHT = floatArrayOf(1.2f, 0.8f, 0.8f)
    }
}
