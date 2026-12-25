package io.github.tiank003.datarecycle.burnengine

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** Hears about phone restarts, app updates and the buttons in the notifications. */
class GiveReceiver : BroadcastReceiver() {
  override fun onReceive(restricted: Context, intent: Intent) {
    val context = restricted.applicationContext
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
        val store = GiveStore(context)
        if (store.active == null) return
        // After a phone restart nothing is given until the user says so.
        if (store.isRestarted) GiveNotification.showRestarted(context) else GiveController.carryOn(context)
      }
      STOP -> GiveController.stop(context)
      CARRY_ON -> try {
        GiveController.resume(context)
      } catch (e: IllegalStateException) {
        // Give mode then carries on when the app is opened.
        Log.w("GiveEngine", "Android refused to carry on", e)
      }
    }
  }

  companion object {
    const val STOP = "io.github.tiank003.datarecycle.STOP_GIVING"
    const val CARRY_ON = "io.github.tiank003.datarecycle.CARRY_ON_GIVING"

    /** For a button in a notification. */
    fun button(context: Context, action: String): PendingIntent = PendingIntent.getBroadcast(
      context, 0, Intent(context, GiveReceiver::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
