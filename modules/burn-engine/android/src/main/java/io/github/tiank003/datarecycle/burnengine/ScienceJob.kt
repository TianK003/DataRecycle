package io.github.tiank003.datarecycle.burnengine

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import io.github.tiank003.datarecycle.burnengine.LoopNotification.manager
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.NextTest
import io.github.tiank003.datarecycle.burnengine.core.give.isTestLate
import io.github.tiank003.datarecycle.burnengine.core.give.nextTestAt
import kotlin.random.Random

/** Runs one speed test for research, then schedules the next. */
class ScienceJob : JobService() {
  private lateinit var next: NextTest

  override fun onStartJob(params: JobParameters): Boolean {
    val next = NextTest { GiveController.scheduleTest(applicationContext) }.also { this.next = it }
    val now = System.currentTimeMillis()
    if (isTestLate(now, dueAt = GiveStore(this).nextTestAt ?: now)) {
      next.plan()
      return false
    }
    showNotification()
    GiveController.runOneTest(applicationContext) {
      manager(applicationContext).cancel(GiveNotification.ID)
      next.plan()
      jobFinished(params, false)
    }
    return true
  }

  /** Android also calls this when the next test is planned, because that replaces this job. */
  override fun onStopJob(params: JobParameters): Boolean {
    GiveController.stopTest()
    // Not left to the end of the test, because Android may kill the app before that.
    next.plan()
    // Android's own retry would come within a minute.
    return false
  }

  private fun showNotification() {
    val status = GiveController.currentStatus(this)
    // Otherwise the test is skipped.
    if (status.phase != GivePhase.READY) return
    val testing = status.copy(phase = GivePhase.GIVING, helpingNow = 1)
    manager(this).notify(GiveNotification.ID, GiveNotification.build(this, testing))
  }

  companion object {
    private const val JOB_ID = 2

    /** Plans the next test at a random time and saves that time as [GiveStore.nextTestAt]. Replaces an earlier plan. */
    fun schedule(context: Context) {
      val store = GiveStore(context)
      val now = System.currentTimeMillis()
      val at = nextTestAt(now, store.testTimes, Random)
      // No size estimate: Android never starts a job that it thinks cannot finish in time.
      val job = JobInfo.Builder(JOB_ID, ComponentName(context, ScienceJob::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setMinimumLatency(at - now)
        .build()
      val isPlanned = scheduler(context).schedule(job) == JobScheduler.RESULT_SUCCESS
      store.nextTestAt = at.takeIf { isPlanned }
      check(isPlanned) { "Android refused to plan the test" }
    }

    fun cancel(context: Context) {
      scheduler(context).cancel(JOB_ID)
      GiveStore(context).nextTestAt = null
    }

    private fun scheduler(context: Context) = context.getSystemService(JobScheduler::class.java)!!
  }
}
