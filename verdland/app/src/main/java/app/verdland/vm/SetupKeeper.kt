package app.verdland.vm

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler

/** Now and then makes sure that an unfinished setup goes on, in case the phone has closed the app. */
class SetupKeeper : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        Pc.continueIfWanted()
        // A download that waits while the phone sleeps gets a moment to notice a connection.
        Handler(mainLooper).postDelayed({ jobFinished(p, false) }, 5000)
        return true
    }

    override fun onStopJob(p: JobParameters) = false

    companion object {
        private const val ID = 1

        fun watch(context: Context, on: Boolean) {
            val jobs = context.getSystemService(JobScheduler::class.java)
            if (!on) jobs.cancel(ID)
            else if (jobs.getPendingJob(ID) == null) jobs.schedule(
                JobInfo.Builder(ID, ComponentName(context, SetupKeeper::class.java)).setPeriodic(15 * 60_000L, 5 * 60_000L).setPersisted(true).build(),
            )
        }
    }
}

/** The phone was switched on, or Verdland was updated: an unfinished setup goes on. */
class SetupContinuer : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Pc.continueIfWanted()
    }
}
