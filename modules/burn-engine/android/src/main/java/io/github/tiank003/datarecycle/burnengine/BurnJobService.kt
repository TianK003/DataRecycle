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
import android.os.PowerManager
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.NotificationPace
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.RunEnd
import kotlin.concurrent.thread

/**
 * Android 14+: a user-initiated data transfer job. Android stops it after 12 hours by default and starts it again later.
 */
@TargetApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
class BurnJobService : JobService() {
  private var current = RunEnd()

  override fun onStartJob(params: JobParameters): Boolean {
    val status = BurnController.currentStatus(this).copy(phase = Phase.RUNNING, reason = null)
    show(params, status)
    val pace = NotificationPace(status, BurnStatus::scene)
    val end = RunEnd().also { current = it }
    thread(name = "burn-job") {
      try {
        BurnController.execute(applicationContext, end) { if (pace.isDue(it)) show(params, it) }
      } finally {
        jobFinished(params, false)
      }
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    when (params.stopReason) {
      JobParameters.STOP_REASON_USER, JobParameters.STOP_REASON_CANCELLED_BY_APP ->
        current.set(Phase.STOPPED, Reason.STOPPED_BY_USER)
      JobParameters.STOP_REASON_CONSTRAINT_CONNECTIVITY ->
        current.set(Phase.WAITING, BurnController.currentStatus(this).network.missing)
      // Android stops jobs at the same heat level where the engine pauses.
      JobParameters.STOP_REASON_DEVICE_STATE -> {
        val hot = DevicePermit.isTooHot(getSystemService(PowerManager::class.java)!!)
        current.set(Phase.WAITING, if (hot) Reason.TOO_HOT else Reason.STOPPED_BY_SYSTEM)
      }
      else -> current.set(Phase.WAITING, Reason.STOPPED_BY_SYSTEM)
    }
    // Android starts a waiting run again by itself. One that had already ended stays ended.
    return current.get()?.first == Phase.WAITING
  }

  private fun show(params: JobParameters, status: BurnStatus) = setNotification(
    params, BurnNotification.ID, BurnNotification.build(this, status), JOB_END_NOTIFICATION_POLICY_REMOVE,
  )

  companion object {
    private const val JOB_ID = 1
    private const val RETRY_MILLIS = 10_000L

    fun cancel(context: Context) = context.getSystemService(JobScheduler::class.java)!!.cancel(JOB_ID)

    fun isQueued(context: Context) =
      context.getSystemService(JobScheduler::class.java)!!.getPendingJob(JOB_ID) != null

    fun schedule(context: Context) {
      // Any internet connection lets the job start, even a VPN. The connector itself insists on the chosen network.
      val network = NetworkRequest.Builder()
        .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        .build()
      // No size estimate: Android never starts a job that it thinks cannot finish in time.
      val job = JobInfo.Builder(JOB_ID, ComponentName(context, BurnJobService::class.java))
        .setUserInitiated(true)
        .setRequiredNetwork(network)
        .setBackoffCriteria(RETRY_MILLIS, JobInfo.BACKOFF_POLICY_LINEAR)
        .build()
      val result = context.getSystemService(JobScheduler::class.java)!!.schedule(job)
      check(result == JobScheduler.RESULT_SUCCESS) { "Android refused to start the transfer" }
    }
  }
}
