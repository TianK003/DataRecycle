package io.github.tiank003.datarecycle.burnengine

import android.app.job.JobParameters
import android.app.job.JobService
import android.content.Context

/** Runs one speed test for research, then schedules the next. */
class ScienceJob : JobService() {
  override fun onStartJob(params: JobParameters) = false

  override fun onStopJob(params: JobParameters) = false

  @Suppress("UNUSED_PARAMETER")
  companion object {
    /** Plans the next test at a random time and saves that time as [GiveStore.nextTestAt]. */
    fun schedule(context: Context) = Unit

    fun cancel(context: Context) = Unit
  }
}
