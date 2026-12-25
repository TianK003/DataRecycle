package io.github.tiank003.datarecycle.burnengine.core.give

/**
 * One science test, from the moment it is asked for. It exists before its session does, so a stop is never lost. Once the
 * test is over a stop does nothing, and it never reaches the test after it.
 */
class OneTestRun {
  private var session: GiveSession? = null
  private var isStopped = false

  @Synchronized
  fun attach(new: GiveSession) {
    session = new
    if (isStopped) new.end()
  }

  @Synchronized
  fun stop() {
    isStopped = true
    session?.end()
  }
}
