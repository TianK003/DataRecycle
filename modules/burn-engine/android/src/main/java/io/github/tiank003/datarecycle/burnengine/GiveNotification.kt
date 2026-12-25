package io.github.tiank003.datarecycle.burnengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import io.github.tiank003.datarecycle.burnengine.LoopNotification.Scene
import io.github.tiank003.datarecycle.burnengine.LoopNotification.gigabytes
import io.github.tiank003.datarecycle.burnengine.LoopNotification.manager
import io.github.tiank003.datarecycle.burnengine.LoopNotification.percent
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus
import io.github.tiank003.datarecycle.burnengine.core.give.RestReason
import io.github.tiank003.datarecycle.burnengine.core.give.allowance

/** Shows Loop while it gives, and asks whether to carry on when Give mode may not start by itself. */
object GiveNotification {
  const val ID = 3
  private const val RESTARTED_ID = 4

  /** The notification Android requires for as long as the service or a science test runs. */
  fun build(context: Context, status: GiveStatus): Notification =
    builder(context, content(context, status))
      .addAction(button(context, "Stop", GiveReceiver.STOP))
      .setOngoing(true)
      .build()

  /** A change of this is shown at once. */
  fun scene(status: GiveStatus): Any = Triple(status.cause, status.phase, status.reason)

  /** Without the speed, because that changes all the time and every new post costs battery. */
  fun content(context: Context, status: GiveStatus): LoopNotification.Content {
    val network = status.network
    val used = if (network == NetworkKind.MOBILE) status.mobileUsed else status.wifiUsed
    val allowance = network?.let { GiveStore(context).options?.allowance(it) } ?: 0
    return LoopNotification.Content(
      scene = when (status.phase) {
        GivePhase.GIVING -> Scene.FULL
        GivePhase.RESTING -> Scene.RESTING
        else -> Scene.STILL
      },
      network,
      title = when (status.phase) {
        GivePhase.GIVING -> atWork(status)
        GivePhase.RESTING -> "Loop is resting"
        else -> "Loop is ready to help"
      },
      text = status.reason?.let(::explain) ?: "${gigabytes(used)} of ${gigabytes(allowance)} GB given this month",
      percent = if (allowance > 0) percent(used, allowance) else null,
      outfit = status.cause,
    )
  }

  /** After a phone restart, or when giving kept ending the app, nothing is given until the user says so. */
  fun showRestarted(context: Context) {
    val content = LoopNotification.Content(
      Scene.STILL, network = null, "Loop is ready to give again", explain(RestReason.RESTARTED), percent = null,
      outfit = GiveStore(context).options?.cause,
    )
    val notification = builder(context, content)
      .addAction(button(context, "Carry on", GiveReceiver.CARRY_ON))
      .setAutoCancel(true)
      .build()
    manager(context).notify(RESTARTED_ID, notification)
  }

  fun clearRestarted(context: Context) = manager(context).cancel(RESTARTED_ID)

  private fun atWork(status: GiveStatus): String {
    val people = if (status.helpingNow == 1) "1 person" else "${status.helpingNow} people"
    return when (status.cause) {
      Cause.SCIENCE -> "Loop is testing the internet"
      Cause.LIBRARY -> "Loop is sharing with $people"
      else -> "Loop is helping $people"
    }
  }

  private fun explain(reason: RestReason) = when (reason) {
    RestReason.RESTARTED -> "Tap Carry on to keep giving"
    RestReason.BURNING -> "Waiting until the Burn run is over"
    RestReason.COUNTRY -> "Relaying is not safe in this country"
    RestReason.NO_NETWORK -> "Waiting for mobile data or Wi-Fi"
    RestReason.VPN -> "Waiting until the VPN is off"
    RestReason.ROAMING -> "Not while roaming"
    RestReason.METERED_WIFI -> "Not on metered Wi-Fi, such as a phone hotspot"
    RestReason.DATA_SAVER -> "Waiting until Data Saver is off"
    RestReason.NETWORK_OFF -> "Giving is off for this network"
    RestReason.ALLOWANCE_USED -> "This month's allowance is used up"
    RestReason.TOO_HOT -> "Waiting until the phone cools down"
    RestReason.BATTERY_LOW -> "Waiting for more battery or a charger"
    RestReason.NOT_CHARGING -> "Waiting for the charger"
    RestReason.UNAVAILABLE -> "The project cannot be reached. Trying again later."
  }

  private fun button(context: Context, label: String, action: String): Notification.Action =
    Notification.Action.Builder(null, label, GiveReceiver.button(context, action)).build()

  private fun builder(context: Context, content: LoopNotification.Content) = LoopNotification.builder(
    context, NotificationChannel("give", "Giving data", NotificationManager.IMPORTANCE_LOW), content,
  )
}
