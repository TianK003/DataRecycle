package io.github.tiank003.datarecycle.burnengine.core

/**
 * Decides when a notification shows a new status. Every post starts its animation again, so posting on every tick
 * would never let it play. Starts with the status that the notification already shows.
 */
class NotificationPace<Status>(
  shown: Status,
  /** What the notification is about. A change of this is shown at once. */
  private val scene: (Status) -> Any,
  private val everyNanos: Long = 3_000_000_000L,
  private val nanoTime: () -> Long = System::nanoTime,
) {
  private var shownScene = scene(shown)
  private var shownAt = nanoTime()

  /** True when [status] should be posted now: at once for a new scene, otherwise every few seconds. */
  fun isDue(status: Status): Boolean {
    val now = nanoTime()
    val new = scene(status)
    if (new == shownScene && now - shownAt < everyNanos) return false
    shownScene = new
    shownAt = now
    return true
  }
}
