import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.NoNetworkException
import io.github.tiank003.datarecycle.burnengine.core.Permit
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.SourceRefusedException
import io.github.tiank003.datarecycle.burnengine.core.SpeedTest
import io.github.tiank003.datarecycle.burnengine.core.SpeedTestException
import io.github.tiank003.datarecycle.burnengine.core.TrafficSource
import java.util.concurrent.atomic.AtomicLong
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class SpeedTestTest {
  private val config = BurnConfig("https://unused.example", 1_000_000_000, null, connections = 1)

  @Test
  fun `measures a steady source`() {
    val source = TrafficSource { shouldStop, onBytes ->
      while (!shouldStop()) {
        Thread.sleep(10)
        onBytes(10_000)
      }
    }
    val result = SpeedTest(config, source, { Permit.Go }, durationMillis = 1_000, tickMillis = 50).run()
    // 10 kB per 10 ms is 1 MB/s at most; sleeping overshoots, so allow slower.
    assertTrue(result.bytesPerSecond in 300_000..1_100_000, "measured ${result.bytesPerSecond}")
    assertTrue(result.usedBytes > 0)
  }

  @Test
  fun `reports missing mobile data`() {
    val source = TrafficSource { _, _ -> throw NoNetworkException() }
    val error = assertFailsWith<SpeedTestException> {
      SpeedTest(config, source, { Permit.Go }, durationMillis = 100, tickMillis = 10).run()
    }
    assertEquals(Reason.NO_MOBILE_DATA, error.reason)
  }

  @Test
  fun `the first wait for mobile data is part of the test's time`() {
    val source = TrafficSource { _, _ -> error("should not run") }
    val started = System.nanoTime()
    val error = assertFailsWith<SpeedTestException> {
      SpeedTest(config, source, { Permit.Wait(Reason.NO_MOBILE_DATA) }, durationMillis = 2_000, tickMillis = 10).run()
    }
    assertEquals(Reason.NO_MOBILE_DATA, error.reason)
    assertTrue((System.nanoTime() - started) / 1e9 < 3.0)
  }

  @Test
  fun `reports a refused source`() {
    val source = TrafficSource { _, _ -> throw SourceRefusedException(Reason.NOT_A_SOURCE) }
    val error = assertFailsWith<SpeedTestException> { SpeedTest(config, source, { Permit.Go }).run() }
    assertEquals(Reason.NOT_A_SOURCE, error.reason)
  }

  @Test
  fun `blames the source when it does not answer`() {
    val source = TrafficSource { _, _ -> Thread.sleep(5_000) }
    val error = assertFailsWith<SpeedTestException> {
      SpeedTest(config, source, { Permit.Go }, durationMillis = 100, tickMillis = 10).run()
    }
    assertEquals(Reason.SOURCE_UNREACHABLE, error.reason)
  }

  @Test
  fun `reports a phone that is too hot to test`() {
    val source = TrafficSource { _, _ -> error("should not run") }
    val error = assertFailsWith<SpeedTestException> {
      SpeedTest(config, source, { Permit.Wait(Reason.TOO_HOT) }, durationMillis = 100, tickMillis = 10).run()
    }
    assertEquals(Reason.TOO_HOT, error.reason)
  }

  @Test
  fun `counts the overhead that only the system sees`() {
    val system = AtomicLong()
    val source = TrafficSource { shouldStop, onBytes ->
      while (!shouldStop()) {
        Thread.sleep(5)
        system.addAndGet(1_100)
        onBytes(1_000)
      }
    }
    val result = SpeedTest(config, source, { Permit.Go }, system::get, durationMillis = 100, tickMillis = 10).run()
    assertEquals(system.get(), result.usedBytes)
  }

  @Test
  fun `fails when only overhead was used`() {
    val system = AtomicLong()
    val source = TrafficSource { _, _ ->
      system.addAndGet(500)
      Thread.sleep(5_000)
    }
    val error = assertFailsWith<SpeedTestException> {
      SpeedTest(config, source, { Permit.Go }, system::get, durationMillis = 100, tickMillis = 10).run()
    }
    assertEquals(Reason.SOURCE_UNREACHABLE, error.reason)
  }
}
