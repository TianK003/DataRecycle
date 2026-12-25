package io.github.tiank003.datarecycle.burnengine.core.give

import java.util.concurrent.atomic.AtomicInteger

/** Keeps Burn mode and Give mode from moving data at the same time. Burn mode goes first. */
class BurnGate(
  private val clock: () -> Long,
  private val sleep: (Long) -> Unit,
  private val session: () -> GiveSession?,
) {
  /** Not just a flag, because a run can start while a speed test is ending. */
  private val burns = AtomicInteger()

  val isBurning: Boolean get() = burns.get() > 0

  /**
   * Waits until nothing is given any more, then runs [block]. That can take a while, so never call this on the main
   * thread. The wait is cut short once [isWanted] is false, and [block] then has to end by itself.
   */
  fun <T> whileBurning(isWanted: () -> Boolean = { true }, block: () -> T): T {
    burns.incrementAndGet()
    try {
      session()?.wake()
      waitUntilStill(isWanted)
      return block()
    } finally {
      burns.decrementAndGet()
      session()?.wake()
    }
  }

  private fun waitUntilStill(isWanted: () -> Boolean) {
    val latest = clock() + GiveSession.FINISH_MILLIS + STOP_MILLIS
    var until = clock() + STOP_MILLIS
    while (isWanted() && clock() < until) {
      val current = session()?.takeIf { it.isMoving } ?: return
      // The time to stop only starts to count when the work is finished.
      if (current.isFinishing) until = minOf(latest, clock() + STOP_MILLIS)
      sleep(POLL_MILLIS)
    }
  }

  private companion object {
    /** Longer means that the cause hangs. */
    const val STOP_MILLIS = 10_000L
    const val POLL_MILLIS = 50L
  }
}
