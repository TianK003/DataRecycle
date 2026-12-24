package io.github.tiank003.datarecycle.burnengine

import android.annotation.TargetApi
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.Phase
import kotlin.concurrent.thread

/** Android 14+: a user-initiated data transfer job, which has no fixed time limit. */
@TargetApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
class BurnJobService : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    show(params, BurnController.currentStatus(this).copy(phase = Phase.RUNNING))
    thread(name = "burn-job") {
      try {
        BurnController.execute(applicationContext) { show(params, it) }
      } finally {
        jobFinished(params, false)
      }
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    BurnController.interrupt()
    return params.stopReason != JobParameters.STOP_REASON_USER
  }

  private fun show(params: JobParameters, status: BurnStatus) = setNotification(
    params, BurnNotification.ID, BurnNotification.build(this, status), JOB_END_NOTIFICATION_POLICY_REMOVE,
  )

  companion object {
    private const val JOB_ID = 1

    fun cancel(context: Context) = context.getSystemService(JobScheduler::class.java)!!.cancel(JOB_ID)

    fun schedule(context: Context, config: BurnConfig) {
      // Any internet connection lets the job start. The connector itself insists on mobile data.
      val network = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build()
      val job = JobInfo.Builder(JOB_ID, ComponentName(context, BurnJobService::class.java))
        .setUserInitiated(true)
        .setRequiredNetwork(network)
        .setEstimatedNetworkBytes(maxOf(0, config.targetBytes - config.initialBytes), 0)
        .build()
      val result = context.getSystemService(JobScheduler::class.java)!!.schedule(job)
      check(result == JobScheduler.RESULT_SUCCESS) { "Android refused to start the transfer" }
    }
  }
}
