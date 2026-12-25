package io.github.tiank003.datarecycle.burnengine.core.give

import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import java.util.logging.Level
import java.util.logging.Logger
import kotlin.concurrent.thread

/** Runs one speed test for internet research. Its last call to the listener is always `helpingNow(0)`. */
class ScienceCause(
  /** Prepares the test, or returns null when there is no network. */
  private val connect: () -> Ndt7?,
  private val bytesLeft: (NetworkKind) -> Long,
  /** Writes down that a test starts now, or returns false if it is too soon for one. */
  private val begin: () -> Boolean,
) : GiveCause {
  // M-Lab keeps the result of a test that was cut short, with a wrong speed.
  override val canBeCut get() = false

  private var worker: Thread? = null
  @Volatile private var isStopped = false

  override fun start(network: NetworkKind, listener: CauseListener) {
    worker = thread(name = "science-test", isDaemon = true) {
      listener.helpingNow(1)
      try {
        test(network, listener)
      } catch (e: Exception) {
        Logger.getLogger("ScienceCause").log(Level.SEVERE, "The test crashed", e)
        listener.unavailable()
      }
      listener.helpingNow(0)
    }
  }

  override fun stop() {
    isStopped = true
    worker?.join()
  }

  private fun test(network: NetworkKind, listener: CauseListener) {
    val left = bytesLeft(network)
    if (left < MIN_TEST_BYTES) return
    val ndt7 = connect() ?: return listener.unavailable()
    if (isStopped || !begin()) return
    val result = ndt7.run({ isStopped }) { download -> uploadLimit(download, left, bytesLeft(network)) }
    if (result.isComplete) listener.helped(1)
    if (result.skip != null && result.skip != Skip.STOPPED) listener.unavailable()
  }
}

/** A server gives an upload 10 seconds, and uploads are rarely faster than downloads. */
private const val UPLOAD_SECONDS = 13

/**
 * How many bytes the upload may send, or 0 when it should not run. [left] is what was left before the download. [leftNow]
 * comes from Android's count, which can be a second behind and miss some of the download.
 */
fun uploadLimit(download: Measured, left: Long, leftNow: Long): Long {
  // A broken download says nothing about the speed.
  if (download.end != End.SERVER_CLOSED || download.bytes == 0L) return 0
  val rest = minOf(left - download.bytes, leftNow)
  return if (rest >= download.bytesPerSecond * UPLOAD_SECONDS) rest else 0
}
