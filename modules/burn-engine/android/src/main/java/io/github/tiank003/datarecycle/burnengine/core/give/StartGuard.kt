package io.github.tiank003.datarecycle.burnengine.core.give

/** What has to be on disk to notice that the app died. */
data class StartRecord(
  /** A cause has started, and nobody has said yet how that went. */
  val isOpen: Boolean = false,
  /** How often in a row the app died soon after a cause had started. */
  val deaths: Int = 0,
  /** The [deaths] that the user knew of when they last started Give mode. */
  val acceptedDeaths: Int = 0,
)

/**
 * Stops Give mode from starting by itself when that keeps ending the app. A crash in a native library cannot be caught,
 * and starting again each time the app opens would put even Stop out of reach. Make one of these when the app begins: a
 * start that is still open then is one that the app did not survive.
 */
class StartGuard(saved: StartRecord, private val save: (StartRecord) -> Unit) {
  private var record = saved

  init {
    if (saved.isOpen) change(saved.copy(isOpen = false, deaths = saved.deaths + 1))
  }

  /** Too many deaths in a row. The user decides whether to try again. */
  val needsUser: Boolean
    @Synchronized get() = record.deaths >= MAX_DEATHS && record.deaths > record.acceptedDeaths

  /** A cause is about to start. */
  @Synchronized
  fun begin() = change(record.copy(isOpen = true))

  /** The cause was stopped in good order. */
  @Synchronized
  fun end() = change(record.copy(isOpen = false))

  /** The cause has been running for a while, so earlier deaths no longer matter. */
  @Synchronized
  fun lasted() = change(StartRecord())

  /** The user has decided to start. One more death is then enough to ask again. */
  @Synchronized
  fun accept() = change(record.copy(acceptedDeaths = record.deaths))

  private fun change(new: StartRecord) {
    if (new == record) return
    record = new
    save(new)
  }

  private companion object {
    const val MAX_DEATHS = 3
  }
}
