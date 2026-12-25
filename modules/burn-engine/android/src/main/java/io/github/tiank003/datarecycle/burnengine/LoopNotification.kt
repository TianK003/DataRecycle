package io.github.tiank003.datarecycle.burnengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.res.ColorStateList
import android.os.Build
import android.provider.Settings
import android.view.View
import android.widget.RemoteViews
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import java.util.Locale

/** Draws Loop in a notification, for Burn mode and Give mode. */
object LoopNotification {
  private const val MINT = 0xFF23B07A.toInt()
  private const val SKY = 0xFF6FA9DB.toInt()

  /** The pictures that Wi-Fi Loop uses in place of the ones in the layout. */
  private val WIFI_PICTURES = mapOf(
    R.id.eating_1 to R.drawable.wifi_eating_1,
    R.id.eating_2 to R.drawable.wifi_eating_2,
    R.id.eating_3 to R.drawable.wifi_eating_3,
    R.id.eating_4 to R.drawable.wifi_eating_4,
    R.id.resting_1 to R.drawable.wifi_resting_1,
    R.id.resting_2 to R.drawable.wifi_resting_2,
    R.id.full_1 to R.drawable.wifi_full_1,
    R.id.full_2 to R.drawable.wifi_full_2,
    R.id.scene_sad to R.drawable.wifi_sad,
    R.id.scene_still to R.drawable.wifi_eating_1,
  )

  enum class Scene(val view: Int) {
    EATING(R.id.scene_eating),
    RESTING(R.id.scene_resting),
    FULL(R.id.scene_full),
    SAD(R.id.scene_sad),
    STILL(R.id.scene_still),
  }

  /** [percent] fills the bar, and null hides it. */
  data class Content(
    val scene: Scene, val network: NetworkKind?, val title: String, val text: String, val percent: Int?,
  )

  fun builder(context: Context, channel: NotificationChannel, content: Content): Notification.Builder {
    val wifi = content.network == NetworkKind.WIFI
    val color = if (wifi) SKY else MINT
    manager(context).createNotificationChannel(channel)
    val shown = if (content.scene != Scene.SAD && !animationsEnabled(context)) Scene.STILL else content.scene
    fun views(layout: Int) = RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.title, content.title)
      setTextViewText(R.id.text, content.text)
      Scene.entries.forEach { setViewVisibility(it.view, if (it == shown) View.VISIBLE else View.GONE) }
      if (wifi) WIFI_PICTURES.forEach { (view, picture) -> setImageViewResource(view, picture) }
    }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    return Notification.Builder(context, channel.id)
      .setSmallIcon(R.drawable.ic_loop)
      .setColor(color)
      // Screen readers, watches and some lock screens use these instead of the custom views.
      .setContentTitle(content.title)
      .setContentText(content.text)
      .setStyle(Notification.DecoratedCustomViewStyle())
      .setCustomContentView(views(R.layout.notification_small))
      .setCustomBigContentView(
        views(R.layout.notification_large).apply {
          setViewVisibility(R.id.progress, if (content.percent == null) View.GONE else View.VISIBLE)
          setProgressBar(R.id.progress, 100, content.percent ?: 0, false)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            setColorStateList(R.id.progress, "setProgressTintList", ColorStateList.valueOf(color))
          }
        },
      )
      .setOnlyAlertOnce(true)
      .setContentIntent(launch?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) })
  }

  fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)!!

  /** 0 to 100, also when more than all was used. */
  fun percent(used: Long, total: Long) = if (total > 0) (used * 100 / total).toInt().coerceIn(0, 100) else 0

  fun gigabytes(bytes: Long): String = String.format(Locale.getDefault(), "%.1f", bytes / 1e9)

  /** False when the user has turned on "Remove animations". */
  private fun animationsEnabled(context: Context) =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
}
