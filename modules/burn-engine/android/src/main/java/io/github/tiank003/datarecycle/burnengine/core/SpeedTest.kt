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
  private val systemCounter: () -> Long? = { null },
  private val durationMillis: Long = 8_000,
  private val tickMillis: Long = 250,
) {
  fun run(): SpeedResult {
    val latest = AtomicLong()
    var waitingFor: Reason? = null
    val meter = UsageMeter(initialBytes = 0, systemCounter)
    val engine = BurnEngine(
      config.copy(maxBytesPerSecond = null, initialBytes = 0), source, meter, permit,
      onStatus = {
        if (it.phase == Phase.RUNNING && it.bytesPerSecond > 0) latest.set(it.bytesPerSecond)
        if (!it.phase.isFinal) waitingFor = it.reason
      },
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
    if (meter.payloadBytes() == 0L) {
      // Out of time: either the phone was waiting for something, or the source did not answer.
      val timedOut = result.reason == null || result.reason == Reason.STOPPED_BY_SYSTEM
      throw SpeedTestException(if (timedOut) waitingFor ?: Reason.SOURCE_UNREACHABLE else result.reason!!)
    }
    val average = (result.usedBytes * 1e9 / (System.nanoTime() - started)).toLong()
    return SpeedResult(if (latest.get() > 0) latest.get() else average, result.usedBytes)
  }
}
