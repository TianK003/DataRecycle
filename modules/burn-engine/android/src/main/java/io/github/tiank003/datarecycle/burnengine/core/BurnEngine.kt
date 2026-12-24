package io.github.tiank003.datarecycle.burnengine.core

import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread

/** Runs a [TrafficSource] on several threads until the target is reached or something ends it. */
class BurnEngine(
  private val config: BurnConfig,
  private val source: TrafficSource,
  private val meter: UsageMeter,
  private val permit: () -> Permit,
  private val onStatus: (BurnStatus) -> Unit,
  private val tickMillis: Long = 500,
  private val maxFailures: Int = 10,
  private val backoffMillis: (Int) -> Long = { failures -> minOf(30_000L, 1_000L shl minOf(failures, 5)) },
) {
  private val limiter = RateLimiter(config.maxBytesPerSecond)
  private val end = AtomicReference<Pair<Phase, Reason?>?>(null)
  private val failures = AtomicInteger()

  @Volatile private var hold: Reason? = null
  @Volatile private var noNetwork = false

  /** Ends the run. The first reason given wins. */
  fun stop(reason: Reason) = finish(Phase.STOPPED, reason)

  /** Blocks until the run ends and returns the final status. */
  fun run(): BurnStatus {
    val speed = SpeedTracker()
    checkPermit()
    val workers = List(config.connections) { index ->
      thread(name = "burn-$index", isDaemon = true) { work() }
    }
    while (end.get() == null) {
      checkPermit()
      if (reachedTarget()) finish(Phase.DONE, null)
      if (end.get() != null) break
      val waitingFor = hold ?: if (noNetwork) Reason.NO_MOBILE_DATA else null
      val total = meter.total()
      if (waitingFor == null) {
        onStatus(status(Phase.RUNNING, total, speed.sample(System.nanoTime(), meter.payloadBytes()), null))
      } else {
        speed.reset()
        onStatus(status(Phase.WAITING, total, 0, waitingFor))
      }
      pause(tickMillis)
    }
    workers.forEach { it.interrupt() }
    workers.forEach { it.join(2_000) }
    val (phase, reason) = end.get()!!
    return status(phase, meter.total(), 0, reason).also(onStatus)
  }

  private fun work() {
    while (end.get() == null) {
      if (hold != null) {
        pause(tickMillis)
        continue
      }
      try {
        source.transfer(shouldStop = { end.get() != null || hold != null }) { bytes ->
          meter.add(bytes)
          failures.set(0)
          noNetwork = false
          if (reachedTarget()) finish(Phase.DONE, null) else limiter.acquire(bytes)
        }
      } catch (e: SourceRefusedException) {
        finish(Phase.FAILED, e.reason)
      } catch (e: NoNetworkException) {
        noNetwork = true
        pause(tickMillis)
      } catch (e: InterruptedException) {
        return
      } catch (e: IOException) {
        val count = failures.incrementAndGet()
        if (count >= maxFailures) finish(Phase.FAILED, Reason.SOURCE_UNREACHABLE) else pause(backoffMillis(count))
      }
    }
  }

  private fun checkPermit() {
    when (val current = permit()) {
      Permit.Go -> hold = null
      is Permit.Wait -> hold = current.reason
      is Permit.Stop -> finish(Phase.STOPPED, current.reason)
    }
  }

  private fun reachedTarget() = meter.total() >= config.targetBytes

  private fun finish(phase: Phase, reason: Reason?) {
    end.compareAndSet(null, phase to reason)
  }

  private fun status(phase: Phase, used: Long, speed: Long, reason: Reason?) =
    BurnStatus(phase, used, config.targetBytes, speed, reason)

  private fun pause(millis: Long) {
    val until = System.nanoTime() + millis * 1_000_000
    while (end.get() == null && System.nanoTime() < until) {
      try {
        Thread.sleep(minOf(millis, 50))
      } catch (e: InterruptedException) {
        return
      }
    }
  }
}
