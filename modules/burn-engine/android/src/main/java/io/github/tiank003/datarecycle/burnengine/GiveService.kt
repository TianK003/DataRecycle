package io.github.tiank003.datarecycle.burnengine

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import io.github.tiank003.datarecycle.burnengine.core.NotificationPace
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus
import kotlin.concurrent.thread

/** Keeps the relay and the library going while the app is closed. */
class GiveService : Service() {
  @Volatile private var isDestroyed = false

  override fun onBind(intent: Intent?): IBinder? = null

  /** Without an intent, Android has restarted the service after the app was killed. What to do is saved anyway. */
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val status = GiveController.currentStatus(this)
    try {
      startForeground(GiveNotification.ID, GiveNotification.build(this, status))
    } catch (e: IllegalStateException) {
      // Android 12+ can refuse this in the background. Give mode then carries on when the app is opened.
      Log.w("GiveEngine", "Android refused to restart Give mode", e)
      stopSelf(startId)
      return START_NOT_STICKY
    }
    thread(name = "give-service") {
      val output = Output(status)
      try {
        GiveController.serve(applicationContext, { !isDestroyed }, output::show, output::stayAwake)
      } finally {
        output.close()
        // Does nothing when Give mode was started again in the meantime. Ending the service removes the notification.
        stopSelf(startId)
      }
    }
    return START_STICKY
  }

  override fun onDestroy() {
    isDestroyed = true
    GiveController.serviceDestroyed()
    super.onDestroy()
  }

  /** What a session shows and holds. */
  private inner class Output(status: GiveStatus) {
    private val notifications = getSystemService(NotificationManager::class.java)!!
    private val pace = NotificationPace(status, GiveNotification::scene)
    private var shown = GiveNotification.content(this@GiveService, status)

    private val wakeLock = getSystemService(PowerManager::class.java)!!
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DataRecycle:give")
      .apply { setReferenceCounted(false) }

    fun show(status: GiveStatus) {
      // This goes on for weeks, so nothing is posted unless it says something new.
      val content = GiveNotification.content(this@GiveService, status)
      if (content == shown || !pace.isDue(status)) return
      shown = content
      notifications.notify(GiveNotification.ID, GiveNotification.build(this@GiveService, status))
    }

    /** The session renews this every few seconds. The time limit lets the phone sleep again if a cause hangs. */
    fun stayAwake(stay: Boolean) = if (stay) wakeLock.acquire(AWAKE_MILLIS) else wakeLock.release()

    fun close() = wakeLock.release()
  }

  companion object {
    private const val AWAKE_MILLIS = 60_000L

    fun start(context: Context) {
      context.startForegroundService(Intent(context, GiveService::class.java))
    }
  }
}
