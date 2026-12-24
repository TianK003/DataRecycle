package io.github.tiank003.datarecycle.burnengine.core

import java.io.IOException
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
  private val end: RunEnd = RunEnd(),
) {
  private val limiter = RateLimiter(config.maxBytesPerSecond)

  @Volatile private var hold: Reason? = null
  @Volatile private var noNetwork = false

  /** Ends the run. The first reason given wins. */
  fun stop(reason: Reason) = end.set(Phase.STOPPED, reason)

  /** Blocks until the run ends and returns the final status. */
  fun run(): BurnStatus {
    awaitNetwork()
    checkPermit()
    val workers = List(config.connections) { index ->
      thread(name = "burn-$index", isDaemon = true) { work() }
    }
    try {
      watch()
    } finally {
      // Only counts when watching the run went wrong. Otherwise the run has ended already.
      end.set(Phase.STOPPED, Reason.STOPPED_BY_SYSTEM)
      endWorkers(workers)
    }
    val (phase, reason) = end.get()!!
    return status(phase, meter.total(), 0, reason).also(onStatus)
  }

  /** Android takes a moment to hand over the network, so its absence means nothing at first. */
  private fun awaitNetwork() {
    val until = System.nanoTime() + NETWORK_MILLIS * 1_000_000
    while (!end.isSet && System.nanoTime() < until && permit() == Permit.Wait(config.network.missing)) pause(50)
  }

  /** Checks the device and the target, and reports the status, on every tick until the run ends. */
  private fun watch() {
    val speed = SpeedTracker()
    while (!end.isSet) {
      checkPermit()
      val total = meter.total()
      if (total >= config.targetBytes) end.set(Phase.DONE, null)
      if (end.isSet) break
      val waitingFor = hold ?: if (noNetwork) config.network.missing else null
      if (waitingFor == null) {
        onStatus(status(Phase.RUNNING, total, speed.sample(System.nanoTime(), meter.payloadBytes()), null))
      } else {
        speed.reset()
        onStatus(status(Phase.WAITING, total, 0, waitingFor))
      }
      pause(tickMillis)
    }
  }

  /** Waits for the workers, but not for long: one that is still stuck ends by itself and uses no more data. */
  private fun endWorkers(workers: List<Thread>) {
    workers.forEach { it.interrupt() }
    // On its own thread, because closing a connection can block too.
    thread(name = "burn-cancel", isDaemon = true) {
      try {
        source.cancel()
      } catch (e: Exception) {
        // The workers then end when their connections time out.
      }
    }
    val deadline = System.nanoTime() + JOIN_MILLIS * 1_000_000
    workers.forEach { it.join(maxOf(1, (deadline - System.nanoTime()) / 1_000_000)) }
  }

  private fun work() {
    // Failures in a row on this connection, since any connection last received bytes.
    var failures = 0
    var received = 0L
    val shouldStop = { end.isSet || hold != null }
    while (!end.isSet) {
      if (hold != null) {
        pause(tickMillis)
        continue
      }
      val started = System.nanoTime()
      var moved = false
      try {
        source.transfer(shouldStop) { bytes ->
          moved = true
          meter.add(bytes)
          noNetwork = false
          if (meter.quickTotal() >= config.targetBytes) end.set(Phase.DONE, null) else limiter.acquire(bytes)
        }
        if (!moved && !shouldStop()) throw IOException("The source sent no data")
        // At most one transfer per tick, so that a source with very little to send is not flooded.
        pause(tickMillis - (System.nanoTime() - started) / 1_000_000)
      } catch (e: SourceRefusedException) {
        end.set(Phase.FAILED, e.reason)
      } catch (e: NoNetworkException) {
        noNetwork = true
        pause(tickMillis)
      } catch (e: InterruptedException) {
        return
      } catch (e: Exception) {
        // Not only IOException: the HTTP stack can throw others, and one that escapes would crash the app.
        noNetwork = false
        val total = meter.payloadBytes()
        if (total > received) failures = 0
        received = total
        failures++
        if (failures >= maxFailures) end.set(Phase.FAILED, Reason.SOURCE_UNREACHABLE) else pause(backoffMillis(failures))
      }
    }
  }

  private fun checkPermit() {
    when (val current = permit()) {
      Permit.Go -> hold = null
      is Permit.Wait -> hold = current.reason
      is Permit.Stop -> end.set(Phase.STOPPED, current.reason)
    }
  }

  private fun status(phase: Phase, used: Long, speed: Long, reason: Reason?) =
    BurnStatus(phase, used, config.targetBytes, speed, reason, config.network)

  private fun pause(millis: Long) {
    val until = System.nanoTime() + millis * 1_000_000
    while (!end.isSet && System.nanoTime() < until) {
      try {
        Thread.sleep(minOf(millis, 50))
      } catch (e: InterruptedException) {
        return
      }
    }
  }

  private companion object {
    const val JOIN_MILLIS = 1_500L
    const val NETWORK_MILLIS = 1_500L
  }
}
