package io.github.tiank003.datarecycle.burnengine.core

import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread

data class SpeedResult(val bytesPerSecond: Long, val usedBytes: Long)

class SpeedTestException(val reason: Reason) : Exception(reason.id)

/** Measures speed by downloading at full speed for a short time. */
class SpeedTest(
  private val config: BurnConfig,
  private val source: TrafficSource,
  private val permit: () -> Permit,
  private val durationMillis: Long = 8_000,
  private val tickMillis: Long = 250,
) {
  fun run(): SpeedResult {
    val latest = AtomicLong()
    val meter = UsageMeter(initialBytes = 0) { null }
    val engine = BurnEngine(
      config.copy(maxBytesPerSecond = null, initialBytes = 0), source, meter, permit,
      onStatus = { if (it.phase == Phase.RUNNING && it.bytesPerSecond > 0) latest.set(it.bytesPerSecond) },
      tickMillis = tickMillis,
      maxFailures = 3,
    )
    val started = System.nanoTime()
    val timer = thread(isDaemon = true) {
      try {
        Thread.sleep(durationMillis)
        engine.stop(Reason.STOPPED_BY_SYSTEM)
      } catch (e: InterruptedException) {
        // The test ended before the time was up.
      }
    }
    val result = engine.run()
    timer.interrupt()
    if (result.usedBytes == 0L) {
      val reason = result.reason
      throw SpeedTestException(if (reason == null || reason == Reason.STOPPED_BY_SYSTEM) Reason.NO_MOBILE_DATA else reason)
    }
    val average = (result.usedBytes * 1e9 / (System.nanoTime() - started)).toLong()
    return SpeedResult(if (latest.get() > 0) latest.get() else average, result.usedBytes)
  }
}
