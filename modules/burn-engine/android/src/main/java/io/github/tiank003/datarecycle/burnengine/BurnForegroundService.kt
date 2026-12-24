package io.github.tiank003.datarecycle.burnengine

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import kotlin.concurrent.thread

/** Android 13 and older, where foreground services have no daily time limit. */
class BurnForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    startForeground(BurnNotification.ID, BurnNotification.build(this, BurnController.currentStatus(this)))
    val notifications = getSystemService(NotificationManager::class.java)!!
    thread(name = "burn-service") {
      try {
        BurnController.execute(applicationContext) {
          notifications.notify(BurnNotification.ID, BurnNotification.build(this, it))
        }
      } finally {
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
      }
    }
    return START_REDELIVER_INTENT
  }

  override fun onDestroy() {
    BurnController.interrupt()
    super.onDestroy()
  }

  companion object {
    fun start(context: Context) {
      context.startForegroundService(Intent(context, BurnForegroundService::class.java))
    }
  }
}
