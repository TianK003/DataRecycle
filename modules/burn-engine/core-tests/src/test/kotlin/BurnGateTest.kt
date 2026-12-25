import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.AllowanceLedger
import io.github.tiank003.datarecycle.burnengine.core.give.BurnGate
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.DeviceState
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GiveSession
import io.github.tiank003.datarecycle.burnengine.core.give.LedgerState
import java.time.LocalDate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** With real threads. Time runs 20 times faster, so that waits of 10 and 30 seconds do not take long. */
class BurnGateTest {
  private val begin = System.nanoTime()
  private val clock = { (System.nanoTime() - begin) / 50_000 }
  private val sleep = { millis: Long -> Thread.sleep(millis / 20, (millis % 20 * 50_000).toInt()) }

  private var session: GiveSession? = null
  private val gate = BurnGate(clock, sleep) { session }
  private val running = AtomicInteger()
  private val starts = AtomicInteger()

  private open inner class FakeCause(override val canBeCut: Boolean = true) : GiveCause {
    override fun start(network: NetworkKind, listener: CauseListener) {
      running.incrementAndGet()
      starts.incrementAndGet()
      listener.helpingNow(1)
    }

    override fun stop() {
      running.decrementAndGet()
    }
  }

  private fun give(newCause: () -> GiveCause) {
    val options = GiveOptions(Cause.RELAY, 1_000, 1_000, renewalDay = 1, onlyCharging = false, shelfBytes = 0)
    val today = LocalDate.of(2027, 3, 15)
    session = GiveSession(
      options, AllowanceLedger(LedgerState(today, 0, 0), 1) { today }, newCause,
      device = {
        DeviceState(
          NetworkKind.WIFI, vpn = false, roaming = false, metered = false, dataSaver = false, hot = false,
          batteryPercent = 80, charging = false, burning = gate.isBurning, restarted = false, relayBlocked = false,
          countsTraffic = true,
        )
      },
      traffic = { 0 }, onStatus = {}, onStats = {}, save = {}, pauseBetweenRunsMillis = 0, clock, sleep,
    ).also { thread(isDaemon = true) { it.run() } }
    waitFor { running.get() == 1 }
  }

  private fun waitFor(what: () -> Boolean) {
    val until = System.nanoTime() + 5_000_000_000
    while (!what()) {
      assertTrue(System.nanoTime() < until, "waited in vain")
      Thread.sleep(1)
    }
  }

  @AfterTest
  fun tearDown() {
    session?.end()
  }

  @Test
  fun `burns at once when nothing is given`() {
    val started = clock()
    assertEquals("done", gate.whileBurning { assertTrue(gate.isBurning); "done" })
    assertTrue(clock() - started < 9_000)
    assertFalse(gate.isBurning)
  }

  @Test
  fun `stops the cause before burning and starts it again after`() {
    give { FakeCause() }
    gate.whileBurning {
      assertEquals(0, running.get())
      assertFalse(session!!.isMoving)
      sleep(5_000)
      assertEquals(0, running.get())
    }
    val over = clock()
    waitFor { running.get() == 1 }
    assertEquals(2, starts.get())
    // Without being told, the session would only look again after a minute.
    assertTrue(clock() - over < 30_000, "waited ${clock() - over} ms")
  }

  @Test
  fun `lets work finish that must not be cut short`() {
    val end = AtomicLong()
    give { object : FakeCause(canBeCut = false) {
      override fun start(network: NetworkKind, listener: CauseListener) {
        super.start(network, listener)
        thread(isDaemon = true) {
          sleep(20_000)
          end.set(clock())
          listener.helpingNow(0)
        }
      }
    } }
    gate.whileBurning {
      assertTrue(end.get() > 0, "cut short")
      assertFalse(session!!.isMoving)
      assertEquals(0, running.get())
    }
  }

  @Test
  fun `does not wait forever for a cause that hangs`() {
    val hang = CountDownLatch(1)
    give { object : FakeCause() {
      override fun stop() = hang.await()
    } }
    val started = clock()
    gate.whileBurning {}
    assertTrue(clock() - started in 9_000..35_000, "waited ${clock() - started} ms")
    hang.countDown()
  }

  @Test
  fun `stops waiting when the run is not wanted any more`() {
    val hang = CountDownLatch(1)
    give { object : FakeCause() {
      override fun stop() = hang.await()
    } }
    val started = clock()
    gate.whileBurning(isWanted = { clock() - started < 1_000 }) {}
    assertTrue(clock() - started < 9_000, "waited ${clock() - started} ms")
    hang.countDown()
  }

  @Test
  fun `a run that starts while a speed test ends keeps the mark, and the last one takes it away`() {
    val runStarted = CountDownLatch(1)
    val testEnded = CountDownLatch(1)
    var burningAfterTest = false
    val test = thread { gate.whileBurning { runStarted.await(5, TimeUnit.SECONDS) } }
    val run = thread {
      waitFor { gate.isBurning }
      gate.whileBurning {
        runStarted.countDown()
        testEnded.await(5, TimeUnit.SECONDS)
        burningAfterTest = gate.isBurning
      }
    }
    test.join()
    testEnded.countDown()
    run.join()
    assertTrue(burningAfterTest)
    assertFalse(gate.isBurning)
  }

  @Test
  fun `takes the mark away when burning fails`() {
    assertFailsWith<IllegalStateException> { gate.whileBurning { error("no source") } }
    assertFalse(gate.isBurning)
  }
}
