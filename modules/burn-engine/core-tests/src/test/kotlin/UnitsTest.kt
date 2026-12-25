import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.NotificationPace
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.RateLimiter
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.SpeedTracker
import io.github.tiank003.datarecycle.burnengine.core.UsageMeter
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class UnitsTest {
  private val second = 1_000_000_000L

  @Test
  fun `config rejects links that are not https`() {
    assertFailsWith<IllegalArgumentException> { BurnConfig("http://example.org", 1, null, 1) }
  }

  @Test
  fun `config rejects too many connections`() {
    assertFailsWith<IllegalArgumentException> { BurnConfig("https://example.org", 1, null, 9) }
  }

  @Test
  fun `limiter spaces reads out to match the limit`() {
    var now = 0L
    val limiter = RateLimiter(1_000, { now }, { now += it })
    repeat(5) { limiter.acquire(1_000) }
    assertEquals(4 * second, now)
  }

  @Test
  fun `limiter does not save up unused time for a burst`() {
    var now = 0L
    val limiter = RateLimiter(1_000, { now }, { now += it })
    now = 100 * second
    limiter.acquire(1_000)
    limiter.acquire(1_000)
    assertEquals(101 * second, now)
  }

  @Test
  fun `no limit never waits`() {
    val limiter = RateLimiter(null, { 0 }, { error("should not sleep") })
    repeat(100) { limiter.acquire(1_000_000) }
  }

  @Test
  fun `meter uses the larger of payload and system count`() {
    var system = 500L
    val meter = UsageMeter(initialBytes = 10) { system }
    meter.add(100)
    assertEquals(110, meter.total())
    system = 650
    assertEquals(160, meter.total())
  }

  @Test
  fun `meter works when the system counter is unsupported`() {
    val meter = UsageMeter(0) { null }
    meter.add(100)
    assertEquals(100, meter.total())
  }

  @Test
  fun `speed is averaged over the window and forgets old samples`() {
    val speed = SpeedTracker(windowNanos = 2 * second)
    assertEquals(0, speed.sample(0, 0))
    assertEquals(1_000, speed.sample(second, 1_000))
    speed.sample(2 * second, 2_000)
    speed.sample(3 * second, 6_000)
    assertEquals(4_000, speed.sample(4 * second, 10_000))
  }

  private val running = BurnStatus(Phase.RUNNING, 0, 10_000, 0)

  @Test
  fun `notification is left alone for 3 seconds so that its animation can play`() {
    var now = 0L
    val pace = NotificationPace(running, BurnStatus::scene) { now }
    val posts = (1..14).filter { tick ->
      now = tick * second / 2
      pace.isDue(running.copy(usedBytes = tick * 100L, bytesPerSecond = tick * 10L))
    }
    assertEquals(listOf(6, 12), posts)
  }

  @Test
  fun `notification shows a new phase or reason at once`() {
    var now = 0L
    val pace = NotificationPace(running, BurnStatus::scene) { now }
    val offline = running.copy(phase = Phase.WAITING, reason = Reason.NO_MOBILE_DATA)
    val hot = offline.copy(reason = Reason.TOO_HOT)
    val posts = listOf(offline, offline, hot, hot, running, running).map { status ->
      now += second / 2
      pace.isDue(status)
    }
    assertEquals(listOf(true, false, true, false, true, false), posts)
    // The 3 seconds count from the last change.
    now += 2 * second
    assertEquals(false, pace.isDue(running))
    now += second / 2
    assertEquals(true, pace.isDue(running))
  }

  @Test
  fun `a stopped run no longer waits for anything`() {
    assertEquals(Reason.STOPPED_BY_SYSTEM, Reason.NO_MOBILE_DATA.onceStopped())
    assertEquals(Reason.STOPPED_BY_SYSTEM, Reason.NO_WIFI.onceStopped())
    assertEquals(Reason.STOPPED_BY_SYSTEM, Reason.TOO_HOT.onceStopped())
    val others = Reason.entries - Reason.NO_MOBILE_DATA - Reason.NO_WIFI - Reason.TOO_HOT
    assertEquals(others, others.map { it.onceStopped() })
  }
}
