package io.github.tiank003.datarecycle.burnengine.core

/** Paces reads across all connections so their combined speed stays under the limit. */
class RateLimiter(
  private val bytesPerSecond: Long?,
  private val nanoTime: () -> Long = System::nanoTime,
  private val sleepNanos: (Long) -> Unit = { Thread.sleep(it / 1_000_000, (it % 1_000_000).toInt()) },
) {
  private var nextFreeAt = nanoTime()

  /** Blocks until [bytes] fit under the limit. */
  fun acquire(bytes: Int) {
    val rate = bytesPerSecond ?: return
    val wait = synchronized(this) {
      val now = nanoTime()
      val start = maxOf(now, nextFreeAt)
      nextFreeAt = start + bytes * 1_000_000_000L / rate
      start - now
    }
    if (wait > 0) sleepNanos(wait)
  }
}
