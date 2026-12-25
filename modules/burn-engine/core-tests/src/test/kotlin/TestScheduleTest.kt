import io.github.tiank003.datarecycle.burnengine.core.give.isTestAllowed
import io.github.tiank003.datarecycle.burnengine.core.give.isTestLate
import io.github.tiank003.datarecycle.burnengine.core.give.nextTestAt
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private const val MINUTE = 60_000L
private const val HOUR = 60 * MINUTE
private const val DAY = 24 * HOUR

class TestScheduleTest {
  /** The start times over 10,000 days. The next test is planned when the last one is over. */
  private val times = buildList {
    val random = Random(1)
    var next = nextTestAt(0, emptyList(), random)
    while (next < 10_000 * DAY) {
      add(next)
      next = nextTestAt(next + 25_000, takeLast(10), random)
    }
  }

  @Test
  fun `runs at most 4 tests in any 24 hours`() {
    for (i in 4 until times.size) assertTrue(times[i] - times[i - 4] >= DAY)
  }

  @Test
  fun `waits at least 36 minutes`() = assertTrue(times.zipWithNext { a, b -> b - a }.min() >= 36 * MINUTE)

  @Test
  fun `runs about 3 tests a day`() = assertTrue(times.size in 28_000..31_000, "${times.size}")

  @Test
  fun `spreads the tests over the whole day`() {
    val expected = times.size / 24.0
    val perHour = times.groupingBy { it % DAY / HOUR }.eachCount()
    assertEquals(24, perHour.size)
    for ((hour, count) in perHour) assertTrue(count.toDouble() in (expected * 0.9)..(expected * 1.1), "$count tests in hour $hour")
  }

  @Test
  fun `never allows a fifth test in 24 hours`() {
    val now = 100 * DAY
    assertTrue(isTestAllowed(now, emptyList()))
    assertFalse(isTestAllowed(now, listOf(23, 3, 2, 1).map { now - it * HOUR }))
    assertTrue(isTestAllowed(now, listOf(24, 3, 2, 1).map { now - it * HOUR }))
  }

  @Test
  fun `never allows two tests within 36 minutes`() {
    val now = 100 * DAY
    assertFalse(isTestAllowed(now, listOf(now - 35 * MINUTE)))
    assertTrue(isTestAllowed(now, listOf(now - 36 * MINUTE)))
  }

  @Test
  fun `allows every test at its planned time`() {
    for (i in times.indices) assertTrue(isTestAllowed(times[i], times.subList(maxOf(0, i - 10), i)))
  }

  @Test
  fun `a test is late after half an hour`() {
    val due = 100 * DAY
    assertFalse(isTestLate(due - HOUR, due))
    assertFalse(isTestLate(due + 30 * MINUTE, due))
    assertTrue(isTestLate(due + 31 * MINUTE, due))
  }

  @Test
  fun `setting the clock back does not allow more tests`() {
    val now = 100 * DAY
    val tests = List(4) { now + HOUR + it * 40 * MINUTE }
    assertFalse(isTestAllowed(now, tests))
    assertTrue(nextTestAt(now, tests, Random(1)) >= now + HOUR + DAY)
  }

  @Test
  fun `a clock that was wrong by years does not block tests`() {
    val now = 100 * DAY
    val tests = List(4) { now + 3_000 * DAY + it }
    assertTrue(isTestAllowed(now, tests))
    assertTrue(nextTestAt(now, tests, Random(1)) <= now + 15 * HOUR)
  }
}
