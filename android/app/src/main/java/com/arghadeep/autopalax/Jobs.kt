package com.arghadeep.autopalax

import java.util.concurrent.CancellationException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Something that may take longer than one answer to Claude. */
class Job(val id: String, val title: String, private val changed: () -> Unit) {
    enum class State { RUNNING, DONE, FAILED, CANCELLED }

    @Volatile var state = State.RUNNING
        private set
    @Volatile var result = ""
        private set
    @Volatile var done = 0L
        private set
    @Volatile var total = 0L
        private set
    private val lines = ArrayDeque<String>()
    private val end = CountDownLatch(1)
    private val started = System.nanoTime()
    @Volatile private var told = 0L
    @Volatile var cancelled = false
        private set

    fun progress(done: Long, total: Long) {
        this.done = done
        this.total = total
        val now = System.nanoTime()
        if (now - told > 400_000_000 || done == total) {
            told = now
            changed()
        }
    }

    fun note(line: String) {
        synchronized(lines) {
            lines.addLast(line.take(500))
            while (lines.size > 60) lines.removeFirst()
        }
        changed()
    }

    /** Ends the job at the next chance. */
    fun cancel() { cancelled = true }
    fun check() { if (cancelled) throw CancellationException("Cancelled") }

    internal fun finish(state: State, result: String) {
        this.result = result
        this.state = state
        end.countDown()
        changed()
    }

    fun await(ms: Long): Boolean = end.await(ms, TimeUnit.MILLISECONDS)

    val percent: Int? get() = if (total > 0) (done * 100 / total).toInt().coerceIn(0, 100) else null

    fun describe(): String {
        val notes = synchronized(lines) { lines.joinToString("\n") }
        val seconds = (System.nanoTime() - started) / 1_000_000_000
        val head = when (state) {
            State.RUNNING -> "Job $id is still running after $seconds s: $title." + (percent?.let { " $it% (${size(done)} of ${size(total)})." } ?: "") + " Call get_job with \"$id\" to go on waiting."
            State.DONE -> result
            State.FAILED -> "Failed: $title.\n$result"
            State.CANCELLED -> "Stopped: $title."
        }
        return if (notes.isEmpty()) head else "$head\n\n$notes"
    }

    companion object {
        fun size(bytes: Long): String = when {
            bytes >= 1L shl 30 -> "%.2f GB".format(java.util.Locale.ROOT, bytes / (1L shl 30).toDouble())
            bytes >= 1L shl 20 -> "%.1f MB".format(java.util.Locale.ROOT, bytes / (1L shl 20).toDouble())
            bytes >= 1024 -> "${bytes / 1024} KB"
            else -> "$bytes bytes"
        }
    }
}

class Jobs(private val changed: () -> Unit) {
    private val count = AtomicInteger()
    private val all = LinkedHashMap<String, Job>()

    fun start(title: String, work: (Job) -> String): Job {
        val job = Job("j${count.incrementAndGet()}", title, changed)
        synchronized(all) {
            all[job.id] = job
            all.values.filter { it.state != Job.State.RUNNING }.dropLast(20).forEach { all.remove(it.id) }
        }
        Thread({
            try {
                val text = work(job)
                job.finish(Job.State.DONE, text)
            } catch (e: Throwable) {
                if (job.cancelled) job.finish(Job.State.CANCELLED, "") else job.finish(Job.State.FAILED, e.message ?: e.toString())
            }
        }, "job-${job.id}").start()
        changed()
        return job
    }

    fun get(id: String): Job? = synchronized(all) { all[id] }
    fun running(): List<Job> = synchronized(all) { all.values.filter { it.state == Job.State.RUNNING } }
}
