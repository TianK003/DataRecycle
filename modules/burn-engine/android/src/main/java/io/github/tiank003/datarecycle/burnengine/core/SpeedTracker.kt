package io.github.tiank003.datarecycle.burnengine.core

/** Average speed over a short sliding window. */
class SpeedTracker(private val windowNanos: Long = 5_000_000_000L) {
  private val samples = ArrayDeque<Pair<Long, Long>>()

  /** Records the running total at [nanos] and returns the current bytes per second. */
  fun sample(nanos: Long, totalBytes: Long): Long {
    samples.addLast(nanos to totalBytes)
    while (samples.size > 2 && nanos - samples.first().first > windowNanos) samples.removeFirst()
    val (firstNanos, firstBytes) = samples.first()
    val elapsed = nanos - firstNanos
    if (elapsed <= 0) return 0
    return ((totalBytes - firstBytes) * 1_000_000_000.0 / elapsed).toLong()
  }

  fun reset() = samples.clear()
}
