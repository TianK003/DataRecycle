package io.github.tiank003.datarecycle.burnengine.core

/** Everything the app has ever used, over all runs and speed tests. */
data class Stats(
  val mobileBytes: Long = 0,
  val wifiBytes: Long = 0,
  val runs: Long = 0,
  /** Time spent downloading, without pauses. */
  val activeMillis: Long = 0,
  val biggestRunBytes: Long = 0,
) {
  fun plus(network: NetworkKind, usage: Usage, runBytes: Long = 0) = copy(
    mobileBytes = mobileBytes + if (network == NetworkKind.MOBILE) usage.bytes else 0,
    wifiBytes = wifiBytes + if (network == NetworkKind.WIFI) usage.bytes else 0,
    activeMillis = activeMillis + usage.millis,
    biggestRunBytes = maxOf(biggestRunBytes, runBytes),
  )
}

data class Usage(val bytes: Long, val millis: Long)

/** Turns the running total of one run into what is new since the last status, so nothing is counted twice. */
class RunTally(private var countedBytes: Long, private val nanoTime: () -> Long = System::nanoTime) {
  private var at = nanoTime()
  private var running = false

  fun next(status: BurnStatus): Usage {
    val now = nanoTime()
    val millis = if (running) (now - at) / 1_000_000 else 0
    val bytes = maxOf(0, status.usedBytes - countedBytes)
    at = now
    running = status.phase == Phase.RUNNING
    countedBytes += bytes
    return Usage(bytes, millis)
  }
}
