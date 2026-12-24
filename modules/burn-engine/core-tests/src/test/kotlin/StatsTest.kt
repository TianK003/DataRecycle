import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.RunTally
import io.github.tiank003.datarecycle.burnengine.core.Stats
import io.github.tiank003.datarecycle.burnengine.core.Usage
import kotlin.test.Test
import kotlin.test.assertEquals

class StatsTest {
  private var seconds = 0L
  private fun status(phase: Phase, used: Long) = BurnStatus(phase, used, 1_000, 0)

  @Test
  fun `a run only counts what it adds to the speed test or the earlier part`() {
    val tally = RunTally(countedBytes = 100) { seconds * 1_000_000_000 }
    assertEquals(0, tally.next(status(Phase.RUNNING, 100)).bytes)
    assertEquals(50, tally.next(status(Phase.RUNNING, 150)).bytes)
    // The count may not go down, and must not be added again when it comes back up.
    assertEquals(0, tally.next(status(Phase.RUNNING, 140)).bytes)
    assertEquals(10, tally.next(status(Phase.DONE, 160)).bytes)
  }

  @Test
  fun `time only counts while downloading`() {
    val tally = RunTally(0) { seconds * 1_000_000_000 }
    fun after(wait: Long, phase: Phase): Long {
      seconds += wait
      return tally.next(status(phase, 0)).millis
    }
    assertEquals(0, after(1, Phase.RUNNING))
    assertEquals(2_000, after(2, Phase.RUNNING))
    assertEquals(3_000, after(3, Phase.WAITING))
    assertEquals(0, after(60, Phase.WAITING))
    assertEquals(0, after(60, Phase.RUNNING))
    assertEquals(4_000, after(4, Phase.DONE))
  }

  @Test
  fun `keeps networks apart and remembers the biggest run`() {
    val stats = Stats()
      .plus(NetworkKind.MOBILE, Usage(5, 10), runBytes = 5)
      .plus(NetworkKind.WIFI, Usage(7, 20), runBytes = 7)
      .plus(NetworkKind.MOBILE, Usage(1, 30), runBytes = 1)
      .plus(NetworkKind.WIFI, Usage(100, 0))
    assertEquals(Stats(mobileBytes = 6, wifiBytes = 107, runs = 0, activeMillis = 60, biggestRunBytes = 7), stats)
  }
}
