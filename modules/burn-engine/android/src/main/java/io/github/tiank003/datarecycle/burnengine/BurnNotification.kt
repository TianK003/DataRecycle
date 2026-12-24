package io.github.tiank003.datarecycle.burnengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.provider.Settings
import android.view.View
import android.widget.RemoteViews
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import java.util.Locale

/** Shows Loop at work during a run, and once more when the run ends without the user stopping it. */
object BurnNotification {
  const val ID = 1
  private const val FINISHED_ID = 2
  private const val CHANNEL = "burn"
  private const val MINT = 0xFF23B07A.toInt()

  private enum class Scene(val view: Int) {
    EATING(R.id.scene_eating),
    RESTING(R.id.scene_resting),
    FULL(R.id.scene_full),
    SAD(R.id.scene_sad),
    STILL(R.id.scene_still),
  }

  /** The notification Android requires for as long as the run is active. */
  fun build(context: Context, status: BurnStatus): Notification {
    val waiting = status.phase == Phase.WAITING
    val amount = "${percent(status)}% \u00b7 ${gigabytes(status.usedBytes)} of ${gigabytes(status.targetBytes)} GB"
    return builder(
      context,
      scene = if (waiting) Scene.RESTING else Scene.EATING,
      title = if (waiting) "Loop is taking a break" else "Loop is munching data",
      text = if (status.bytesPerSecond > 0) "$amount \u00b7 ${status.bytesPerSecond * 8 / 1_000_000} Mbps" else amount,
      percent = percent(status),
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
      percent = percent(status),
    ).setAutoCancel(true).build()
    manager(context).notify(FINISHED_ID, notification)
  }

  fun clearFinished(context: Context) = manager(context).cancel(FINISHED_ID)

  private fun builder(context: Context, scene: Scene, title: String, text: String, percent: Int): Notification.Builder {
    manager(context).createNotificationChannel(
      NotificationChannel(CHANNEL, "Data use in progress", NotificationManager.IMPORTANCE_LOW),
    )
    val shown = if (scene != Scene.SAD && !animationsEnabled(context)) Scene.STILL else scene
    fun content(layout: Int) = RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.title, title)
      setTextViewText(R.id.text, text)
      Scene.entries.forEach { setViewVisibility(it.view, if (it == shown) View.VISIBLE else View.GONE) }
    }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    return Notification.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_loop)
      .setColor(MINT)
      // Screen readers, watches and some lock screens use these instead of the custom views.
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(Notification.DecoratedCustomViewStyle())
      .setCustomContentView(content(R.layout.notification_small))
      .setCustomBigContentView(
        content(R.layout.notification_large).apply { setProgressBar(R.id.progress, 100, percent, false) },
      )
      .setOnlyAlertOnce(true)
      .setContentIntent(launch?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) })
  }

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)!!

  /** False when the user has turned on "Remove animations". */
  private fun animationsEnabled(context: Context) =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f

  private fun percent(status: BurnStatus) =
    if (status.targetBytes > 0) (status.usedBytes * 100 / status.targetBytes).toInt().coerceIn(0, 100) else 0

  private fun gigabytes(bytes: Long) = String.format(Locale.getDefault(), "%.1f", bytes / 1e9)
}
