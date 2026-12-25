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
    val result = ndt7.run({ isStopped }) { download ->
      // Android's count can be a second behind, so the download may be missing from it.
      minOf(left - download.bytes, bytesLeft(network)) >= download.bytesPerSecond * UPLOAD_SECONDS
    }
    if (result.isComplete) listener.helped(1)
    if (result.skip != null && result.skip != Skip.STOPPED) listener.unavailable()
  }

  private companion object {
    /** Nothing limits an upload but time. It takes 10 seconds, and is rarely faster than the download. */
    const val UPLOAD_SECONDS = 13
  }
}
