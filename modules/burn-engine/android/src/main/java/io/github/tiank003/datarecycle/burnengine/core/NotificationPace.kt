package io.github.tiank003.datarecycle.burnengine.core

/**
 * Decides when the notification shows a new status. Every post starts its animation again, so posting on every tick
 * would never let it play. Starts with the status that the notification already shows.
 */
class NotificationPace(
  private var shown: BurnStatus,
  private val everyNanos: Long = 3_000_000_000L,
  private val nanoTime: () -> Long = System::nanoTime,
) {
  private var shownAt = nanoTime()

  /** True when [status] should be posted now: at once for a new phase or reason, otherwise every few seconds. */
  fun isDue(status: BurnStatus): Boolean {
    val now = nanoTime()
    val changed = status.phase != shown.phase || status.reason != shown.reason
    if (!changed && now - shownAt < everyNanos) return false
    shown = status
    shownAt = now
    return true
  }
}
