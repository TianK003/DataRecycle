package io.github.tiank003.datarecycle.burnengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import io.github.tiank003.datarecycle.burnengine.LoopNotification.Scene
import io.github.tiank003.datarecycle.burnengine.LoopNotification.gigabytes
import io.github.tiank003.datarecycle.burnengine.LoopNotification.manager
import io.github.tiank003.datarecycle.burnengine.LoopNotification.percent
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason

/** Shows Loop at work during a run, and once more when the run ends without the user stopping it. */
object BurnNotification {
  const val ID = 1
  private const val FINISHED_ID = 2

  /** The notification Android requires for as long as the run is active. */
  fun build(context: Context, status: BurnStatus): Notification {
    val waiting = status.phase == Phase.WAITING
    val amount = "${percent(status.usedBytes, status.targetBytes)}% \u00b7 " +
      "${gigabytes(status.usedBytes)} of ${gigabytes(status.targetBytes)} GB"
    return builder(
      context,
      scene = if (waiting) Scene.RESTING else Scene.EATING,
      title = if (waiting) "Loop is taking a break" else "Loop is munching data",
      text = if (status.bytesPerSecond > 0) "$amount \u00b7 ${status.bytesPerSecond * 8 / 1_000_000} Mbps" else amount,
      status = status,
    ).setOngoing(true).build()
  }

  /** Tells the user how a run ended. Does nothing if they stopped it, or if Android did and may restart it. */
  fun showFinished(context: Context, status: BurnStatus) {
    val done = status.phase == Phase.DONE
    if (!done && status.phase != Phase.FAILED && status.reason != Reason.BATTERY_LOW) return
    val used = gigabytes(status.usedBytes)
    val notification = builder(
      context,
      scene = if (done) Scene.FULL else Scene.SAD,
      title = if (done) "Loop is completely stuffed" else "Loop had to stop",
      text = if (done) "All $used GB eaten" else "$used of ${gigabytes(status.targetBytes)} GB eaten. Tap to see why.",
      status = status,
    ).setAutoCancel(true).build()
    manager(context).notify(FINISHED_ID, notification)
  }

  fun clearFinished(context: Context) = manager(context).cancel(FINISHED_ID)

  private fun builder(context: Context, scene: Scene, title: String, text: String, status: BurnStatus) =
    LoopNotification.builder(
      context,
      NotificationChannel("burn", "Data use in progress", NotificationManager.IMPORTANCE_LOW),
      LoopNotification.Content(scene, status.network, title, text, percent(status.usedBytes, status.targetBytes)),
    )
}
