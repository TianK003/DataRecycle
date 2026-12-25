package io.github.tiank003.datarecycle.burnengine

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.NotificationPace
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.RunEnd
import kotlin.concurrent.thread

/** Android 13 and older, where foreground services have no daily time limit. */
class BurnForegroundService : Service() {
  private val ends = mutableListOf<RunEnd>()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val status = BurnController.currentStatus(this)
    try {
      startForeground(BurnNotification.ID, BurnNotification.build(this, status))
    } catch (e: IllegalStateException) {
      // Android 12+ can refuse this when it restarts the service in the background. The saved run can be continued.
      Log.w("BurnEngine", "Android refused to restart the run", e)
      stopSelf(startId)
      return START_NOT_STICKY
    }
    val pace = NotificationPace(status, BurnStatus::scene)
    val notifications = getSystemService(NotificationManager::class.java)!!
    val end = RunEnd().also { ends.add(it) }
    // Unlike a job, a foreground service does not keep the phone awake by itself.
    val wakeLock = getSystemService(PowerManager::class.java)!!
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DataRecycle:burn")
    thread(name = "burn-service") {
      wakeLock.acquire()
      try {
        BurnController.execute(applicationContext, end) {
          if (pace.isDue(it)) notifications.notify(BurnNotification.ID, BurnNotification.build(this, it))
        }
      } finally {
        wakeLock.release()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
      }
    }
    return START_REDELIVER_INTENT
  }

  override fun onDestroy() {
    ends.forEach { it.set(Phase.STOPPED, Reason.STOPPED_BY_SYSTEM) }
    super.onDestroy()
  }

  companion object {
    fun start(context: Context) {
      context.startForegroundService(Intent(context, BurnForegroundService::class.java))
    }
  }
}
