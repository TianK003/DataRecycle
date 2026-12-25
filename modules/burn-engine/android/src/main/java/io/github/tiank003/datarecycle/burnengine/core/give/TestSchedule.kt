package io.github.tiank003.datarecycle.burnengine.core.give

import kotlin.math.ln
import kotlin.random.Random

private const val MINUTE = 60_000L
private const val DAY = 24 * 60 * MINUTE
private const val AVERAGE_WAIT = 6 * 60 * MINUTE
private const val SHORTEST_WAIT = 36 * MINUTE
private const val LONGEST_WAIT = 15 * 60 * MINUTE
private const val TESTS_A_DAY = 4
private const val LATEST_START = 30 * MINUTE

/**
 * When to run the next speed test, in milliseconds since 1970. As M-Lab asks: random exponential waits averaging 6 hours,
 * between 36 minutes and 15 hours, and at most 4 tests in any 24 hours. [earlier] holds the times of the tests so far.
 */
fun nextTestAt(now: Long, earlier: List<Long>, random: Random): Long {
  val planned = now + testWait(random)
  val recent = recentTests(now, earlier)
  val oldest = recent.getOrNull(recent.size - TESTS_A_DAY) ?: return planned
  // A new wait, so that a full day does not make the next one start at a predictable time.
  return if (planned - oldest >= DAY) planned else oldest + DAY + testWait(random)
}

/**
 * Whether a test may start now. Android starts a job again within a minute when the app was killed in the middle of it, so
 * the planned times alone do not keep the limits.
 */
fun isTestAllowed(now: Long, earlier: List<Long>): Boolean {
  val recent = recentTests(now, earlier)
  return recent.size < TESTS_A_DAY && recent.all { it <= now - SHORTEST_WAIT }
}

/**
 * Whether a test missed its time, because the phone was offline or asleep. Running it anyway would bunch the tests up at
 * moments such as waking up or coming home.
 */
fun isTestLate(now: Long, dueAt: Long) = now - dueAt > LATEST_START

/**
 * The tests that still count. Times after now come from a clock that was set back. They count too, unless they are so far
 * off that they would block tests for days.
 */
private fun recentTests(now: Long, earlier: List<Long>) = earlier.filter { it > now - DAY && it < now + DAY }.sorted()

private fun testWait(random: Random): Long {
  // 1 - x, because x can be 0 and the logarithm of 0 is infinite.
  val wait = -ln(1 - random.nextDouble()) * AVERAGE_WAIT
  return wait.toLong().coerceIn(SHORTEST_WAIT, LONGEST_WAIT)
}
