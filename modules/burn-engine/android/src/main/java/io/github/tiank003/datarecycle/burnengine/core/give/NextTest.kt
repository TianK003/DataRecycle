package io.github.tiank003.datarecycle.burnengine.core.give

import java.util.logging.Level
import java.util.logging.Logger

/** Plans the test after the current one, only once. The end of the test and Android both ask for it, in any order. */
class NextTest(private val schedule: () -> Unit) {
  private var isPlanned = false

  /** Never throws, because the job must end properly in any case. Without a plan, opening the app makes one. */
  @Synchronized
  fun plan() {
    if (isPlanned) return
    try {
      schedule()
      isPlanned = true
    } catch (e: RuntimeException) {
      Logger.getLogger("ScienceJob").log(Level.WARNING, "The next test could not be planned", e)
    }
  }
}
