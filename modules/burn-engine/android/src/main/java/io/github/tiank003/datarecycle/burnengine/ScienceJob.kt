package io.github.tiank003.datarecycle.burnengine

import android.app.job.JobParameters
import android.app.job.JobService

/** Runs one speed test for research, then schedules the next. */
class ScienceJob : JobService() {
  override fun onStartJob(params: JobParameters) = false

  override fun onStopJob(params: JobParameters) = false
}
