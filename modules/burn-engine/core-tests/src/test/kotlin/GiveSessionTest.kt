import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.MOBILE
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.WIFI
import io.github.tiank003.datarecycle.burnengine.core.give.AllowanceLedger
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.DeviceState
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.GiveSession
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStats
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus
import io.github.tiank003.datarecycle.burnengine.core.give.LedgerState
import io.github.tiank003.datarecycle.burnengine.core.give.OneTestRun
import io.github.tiank003.datarecycle.burnengine.core.give.RestReason
import io.github.tiank003.datarecycle.burnengine.core.give.StartGuard
import io.github.tiank003.datarecycle.burnengine.core.give.StartRecord
import java.time.LocalDate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Time only passes while the session sleeps, so days take no time and every moment is exact. */
class GiveSessionTest {
  private var now = 0L
  private val plans = mutableListOf<Pair<Long, () -> Unit>>()

  private var options = GiveOptions(
    Cause.RELAY, mobileBytes = 1_000_000_000, wifiBytes = 1_000_000_000, renewalDay = 1, onlyCharging = false, shelfBytes = 0,
  )
  private var device = DeviceState(
    network = WIFI, vpn = false, roaming = false, metered = false, dataSaver = false, hot = false, batteryPercent = 80,
    charging = false, burning = false, restarted = false, relayBlocked = false, countsTraffic = true,
  )

  /** What a running cause moves per millisecond. */
  private var speed = 0L
  private var counter = 5_000_000L
  private var countsTraffic = true
  /** How far Android's count is behind. */
  private var lag = 0L
  private val history = mutableListOf(0L to counter)

  private val started = mutableListOf<Pair<Long, NetworkKind>>()
  private val stopped = mutableListOf<Long>()
  private var running = 0
  private lateinit var listener: CauseListener

  private val ledger = AllowanceLedger(LedgerState(LocalDate.of(2027, 3, 1), 0, 0), 1) { LocalDate.of(2027, 3, 15) }
  private val statuses = mutableListOf<Pair<Long, GiveStatus>>()
  private var stats = GiveStats()
  private val saves = mutableListOf<Long>()
  /** When the phone was told to stay awake, and when it was allowed to sleep. */
  private val awake = mutableListOf<Pair<Long, Boolean>>()

  private open inner class FakeCause(override val canBeCut: Boolean = true) : GiveCause {
    override fun start(network: NetworkKind, listener: CauseListener) {
      assertEquals(0, running, "the earlier cause still runs")
      running++
      started += now to network
      this@GiveSessionTest.listener = listener
    }

    override fun stop() {
      running--
      stopped += now
    }
  }

  private fun session(
    pauseBetweenRuns: Long = 0,
    mayStartAt: Long = 0,
    newCause: () -> GiveCause = { FakeCause() },
    device: () -> DeviceState = { this.device },
    onStatus: (GiveStatus) -> Unit = { statuses += now to it },
    guard: StartGuard? = null,
  ) = GiveSession(
    options, ledger, newCause, device, ::traffic, onStatus,
    onStats = { stats = it(stats) },
    save = { saves += now },
    pauseBetweenRuns, clock = { now }, sleep = ::sleep, mayStartAt, guard,
    stayAwake = { if (awake.lastOrNull()?.second != it) awake += now to it },
  )

  private fun at(millis: Long, action: () -> Unit) {
    plans += millis to action
  }

  private fun GiveSession.runUntil(millis: Long) {
    at(millis) { end() }
    run()
  }

  private fun sleep(millis: Long) {
    val until = now + millis
    while (true) {
      val next = plans.filter { it.first <= until }.minByOrNull { it.first } ?: break
      plans.remove(next)
      pass(next.first)
      next.second()
      if (Thread.interrupted()) throw InterruptedException()
    }
    pass(until)
  }

  private fun pass(until: Long) {
    if (until <= now) return
    if (running > 0) counter += speed * (until - now)
    now = until
    history += now to counter
  }

  private fun traffic(): Long? {
    if (!countsTraffic) return null
    if (lag == 0L) return counter
    val moment = now - lag
    val (before, bytes) = history.last { it.first <= maxOf(0, moment) }
    val (after, more) = history.firstOrNull { it.first > moment } ?: return bytes
    return if (moment <= 0) bytes else bytes + (more - bytes) * (moment - before) / (after - before)
  }

  /** What the screen showed, one after the other. */
  private fun shown() = statuses.map { it.second.phase to it.second.reason }
    .fold(listOf<Pair<GivePhase, RestReason?>>()) { seen, next -> if (seen.lastOrNull() == next) seen else seen + next }

  private fun resting(reason: RestReason) = GivePhase.RESTING to reason

  private val giving = GivePhase.GIVING to null
  private val ready = GivePhase.READY to null

  @Test
  fun `starts the cause when nothing speaks against it`() {
    session().runUntil(10_000)
    assertEquals(listOf(0L to WIFI), started)
    assertEquals(listOf(10_000L), stopped)
    assertEquals(listOf(ready), shown())
    assertEquals(GiveStatus(GivePhase.READY, Cause.RELAY, network = WIFI), statuses.first().second)
  }

  @Test
  fun `reports READY until somebody is helped, then GIVING`() {
    at(3_100) { listener.helpingNow(2) }
    at(6_300) { listener.helpingNow(0) }
    session().runUntil(10_000)
    assertEquals(listOf(ready, giving, ready), shown())
    val helping = statuses.filter { it.second.helpingNow == 2 }
    assertEquals(3_100, helping.first().first)
    assertTrue(helping.all { it.second.phase == GivePhase.GIVING })
  }

  @Test
  fun `stops the cause and says why it rests`() {
    at(5_000) { device = device.copy(hot = true) }
    session().runUntil(30_000)
    // Without a wake, the next look at the phone is at most 2 seconds away.
    assertEquals(listOf(6_000L), stopped)
    assertEquals(listOf(ready, resting(RestReason.TOO_HOT)), shown())
    assertEquals(1, started.size)
  }

  @Test
  fun `starts again when the reason is gone`() {
    device = device.copy(hot = true)
    val session = session()
    at(20_000) { device = device.copy(hot = false); session.wake() }
    at(30_000) { device = device.copy(vpn = true); session.wake() }
    // This one goes unannounced, so it is only noticed at the next look, a minute after the last.
    at(40_000) { device = device.copy(vpn = false) }
    session.runUntil(100_000)
    assertEquals(listOf(20_000L, 91_500L), started.map { it.first })
    assertEquals(listOf(resting(RestReason.TOO_HOT), ready, resting(RestReason.VPN), ready), shown())
  }

  @Test
  fun `restarts the cause when the network changes, and books its bytes to the network that was in use`() {
    speed = 10
    val session = session()
    at(9_300) { device = device.copy(network = MOBILE); session.wake() }
    session.runUntil(20_000)
    assertEquals(listOf(0L to WIFI, 10_800L to MOBILE), started)
    assertEquals(listOf(9_300L, 20_000L), stopped)
    assertEquals(93_000, ledger.used(WIFI))
    assertEquals(92_000, ledger.used(MOBILE))
    assertEquals(GiveStats(mobileBytes = 92_000, wifiBytes = 93_000), stats)
  }

  @Test
  fun `waits for bytes that Android counts late`() {
    speed = 10
    lag = 1_000
    val session = session()
    at(9_300) { device = device.copy(network = MOBILE); session.wake() }
    session.runUntil(20_000)
    assertEquals(93_000, ledger.used(WIFI))
    assertEquals(92_000, ledger.used(MOBILE))
  }

  @Test
  fun `restarts the cause on another network of the same kind`() {
    val session = session()
    at(5_000) { session.networkChanged() }
    session.runUntil(20_000)
    assertEquals(listOf(0L to WIFI, 6_500L to WIFI), started)
  }

  @Test
  fun `waits between two runs`() {
    val session = session(pauseBetweenRuns = 30_000)
    at(10_000) { device = device.copy(hot = true); session.wake() }
    at(15_000) { device = device.copy(hot = false); session.wake() }
    session.runUntil(60_000)
    assertEquals(listOf(0L, 40_000L), started.map { it.first })
    assertEquals(ready, statuses.last { it.first in 15_000..39_999 }.second.let { it.phase to it.reason })
  }

  @Test
  fun `the pause also counts for the session that follows`() {
    val first = session(pauseBetweenRuns = 30_000)
    first.runUntil(10_000)
    assertEquals(40_000, first.mayStartAt)
    session(pauseBetweenRuns = 30_000, mayStartAt = first.mayStartAt).runUntil(60_000)
    assertEquals(listOf(0L, 40_000L), started.map { it.first })
  }

  @Test
  fun `stops at the allowance`() {
    speed = 10
    options = options.copy(wifiBytes = 50_000)
    session().runUntil(100_000)
    // Used up after 5 seconds, and noticed at the next look.
    assertEquals(listOf(6_000L), stopped)
    assertEquals(60_000, ledger.used(WIFI))
    assertEquals(listOf(ready, resting(RestReason.ALLOWANCE_USED)), shown())
    assertEquals(60_000, statuses.last().second.wifiUsed)
    assertEquals(1, started.size)
  }

  @Test
  fun `tries an unreachable project again after 1, 2, 5, 15, then every 30 minutes`() {
    val unreachable = { object : FakeCause() {
      override fun start(network: NetworkKind, listener: CauseListener) {
        super.start(network, listener)
        listener.unavailable()
      }
    } }
    session(newCause = unreachable).runUntil(100 * 60_000L)
    assertEquals(listOf(0L, 1, 3, 8, 23, 53, 83), started.map { it.first / 60_000 })
    assertTrue(started.all { it.first % 60_000 == 0L }, "$started")
    assertEquals(resting(RestReason.UNAVAILABLE), shown().first())
    assertEquals(started.size, stopped.size)
  }

  @Test
  fun `a project that helped somebody is tried again after a minute`() {
    at(10_000) { listener.unavailable() }
    at(100_000) { listener.helpingNow(1) }
    at(110_000) { listener.unavailable() }
    session().runUntil(300_000)
    assertEquals(listOf(0L, 70_000L, 170_000L), started.map { it.first })
  }

  @Test
  fun `a project that was reachable for a long time is tried again after a minute`() {
    at(10_000) { listener.unavailable() }
    at(4_000_000) { listener.unavailable() }
    session().runUntil(4_100_000)
    assertEquals(listOf(0L, 70_000L, 4_060_000L), started.map { it.first })
  }

  @Test
  fun `an unreachable project is tried at once from another network`() {
    val session = session()
    at(10_000) { listener.unavailable() }
    at(20_000) { device = device.copy(network = MOBILE); session.wake() }
    // The project often becomes unreachable just before the phone says that the network changed.
    at(30_000) { listener.unavailable() }
    at(30_500) { session.networkChanged() }
    session.runUntil(50_000)
    assertEquals(listOf(0L to WIFI, 20_000L to MOBILE, 31_500L to MOBILE), started)
  }

  @Test
  fun `saves every 10 seconds while giving and once at the end`() {
    session().runUntil(25_000)
    assertEquals(listOf(10_000L, 20_000L), saves.filter { it < 25_000 })
    assertTrue(saves.last() >= 25_000)
  }

  @Test
  fun `loses at most 10 seconds when it is killed, however often it is woken`() {
    speed = 10
    val session = session()
    val lost = mutableListOf<Long>()
    // Being killed at any moment loses what the last save did not have yet.
    for (moment in 100L..60_000L step 700) at(moment) { lost += counter - 5_000_000 - stats.wifiBytes }
    for (moment in 1_300L..60_000L step 1_300) at(moment) { session.wake() }
    session.runUntil(60_000)
    assertTrue(lost.max() <= 100_000, "lost ${lost.max()} of 10 bytes a millisecond")
    assertEquals(600_000, stats.wifiBytes)
  }

  @Test
  fun `saves before it stops a cause, because stopping can take long`() {
    speed = 10
    var unsaved: Long? = null
    val session = session(newCause = { object : FakeCause() {
      override fun stop() {
        unsaved = counter - 5_000_000 - stats.wifiBytes
        super.stop()
      }
    } })
    session.runUntil(5_300)
    assertEquals(0, unsaved)
  }

  @Test
  fun `rests without saving again and again`() {
    device = device.copy(network = null)
    session().runUntil(3_600_000)
    assertEquals(1, saves.size)
    assertTrue(statuses.size < 100, "${statuses.size} statuses in an hour")
  }

  @Test
  fun `rests with UNAVAILABLE when traffic returns null`() {
    countsTraffic = false
    session().runUntil(100_000)
    assertEquals(emptyList(), started)
    assertEquals(listOf(resting(RestReason.UNAVAILABLE)), shown())
  }

  @Test
  fun `stops when Android no longer counts, and never books the count since the phone started`() {
    speed = 10
    val session = session()
    at(5_000) { countsTraffic = false; session.wake() }
    at(10_000) { countsTraffic = true; session.wake() }
    session.runUntil(20_000)
    assertEquals(listOf(5_000L, 20_000L), stopped)
    assertTrue(ledger.used(WIFI) in 100_000..150_000, "${ledger.used(WIFI)}")
  }

  @Test
  fun `a cause that throws while starting counts as unavailable`() {
    // The second one is what a native library throws that was not built for this kind of phone.
    for (problem in listOf(IllegalStateException("no"), UnsatisfiedLinkError("no"))) {
      now = 0
      started.clear()
      stopped.clear()
      statuses.clear()
      var tries = 0
      session(newCause = { object : FakeCause() {
        override fun start(network: NetworkKind, listener: CauseListener) {
          super.start(network, listener)
          if (tries++ == 0) throw problem
        }

        override fun stop() {
          super.stop()
          if (tries == 1) throw problem
        }
      } }).runUntil(100_000)
      assertEquals(listOf(0L, 60_000L), started.map { it.first })
      assertEquals(listOf(0L, 100_000L), stopped)
      assertEquals(listOf(resting(RestReason.UNAVAILABLE), ready), shown())
    }
  }

  @Test
  fun `a cause that cannot even be made counts as unavailable`() {
    session(newCause = { error("no") }).runUntil(30_000)
    assertEquals(listOf(resting(RestReason.UNAVAILABLE)), shown())
  }

  @Test
  fun `a cause that throws while stopping does not end the session`() {
    val session = session(newCause = { object : FakeCause() {
      override fun stop() {
        super.stop()
        error("no")
      }
    } })
    at(5_000) { session.networkChanged() }
    session.runUntil(20_000)
    assertEquals(2, started.size)
  }

  @Test
  fun `stops the cause when reporting a status fails`() {
    assertFailsWith<IllegalStateException> { session(onStatus = { error("no screen") }).run() }
    assertEquals(1, stopped.size)
  }

  private fun lasting() = FakeCause(canBeCut = false)

  @Test
  fun `a cause that cannot be cut finishes when the allowance runs out, Burn waits or the phone is not fit`() {
    val changes = listOf<GiveSessionTest.() -> Unit>(
      { counter += 2_000_000_000 },
      { device = device.copy(burning = true) },
      { device = device.copy(hot = true) },
      { device = device.copy(batteryPercent = 10) },
    )
    for (change in changes) GiveSessionTest().run {
      val session = session(newCause = ::lasting)
      at(1_000) { listener.helpingNow(1) }
      at(5_000) { change(); session.wake() }
      at(20_000) { listener.helped(1) }
      at(20_300) { listener.helpingNow(0) }
      session.runUntil(60_000)
      assertEquals(listOf(20_300L), stopped)
      assertEquals(1, stats.peopleHelped)
      assertEquals(listOf(ready, giving), shown().take(2))
      assertEquals(GivePhase.RESTING, shown().last().first)
    }
  }

  @Test
  fun `a cause that cannot be cut stops when the network is lost or the session ends`() {
    val session = session(newCause = ::lasting)
    at(1_000) { listener.helpingNow(1) }
    // Burn mode waits as well, which must not hide the network.
    at(3_000) { device = device.copy(burning = true); session.wake() }
    at(5_000) { device = device.copy(network = null); session.wake() }
    at(10_000) { device = device.copy(burning = false, network = WIFI); session.wake() }
    at(12_500) { listener.helpingNow(1) }
    session.runUntil(15_000)
    assertEquals(listOf(5_000L, 15_000L), stopped)
  }

  @Test
  fun `a cause that cannot be cut still stops when it may not use the network any more`() {
    val changes = listOf<(DeviceState) -> DeviceState>({ it.copy(vpn = true) }, { it.copy(metered = true) })
    for (change in changes) GiveSessionTest().run {
      val session = session(newCause = ::lasting)
      at(1_000) { listener.helpingNow(1) }
      at(5_000) { device = change(device).copy(burning = true); session.wake() }
      session.runUntil(20_000)
      assertEquals(listOf(5_000L), stopped)
    }
  }

  @Test
  fun `a cause that should have finished long ago is cut after all`() {
    val session = session(newCause = ::lasting)
    at(1_000) { listener.helpingNow(1) }
    at(20_000) { device = device.copy(burning = true); session.wake() }
    session.runUntil(100_000)
    assertEquals(listOf(50_000L), stopped)
    assertEquals(resting(RestReason.BURNING), shown().last())
  }

  @Test
  fun `says whether what runs must finish first`() {
    val seen = mutableListOf<Boolean>()
    val session = session(newCause = ::lasting)
    at(1_000) { listener.helpingNow(1) }
    at(5_000) { seen += session.isFinishing }
    at(6_000) { listener.helpingNow(0); seen += session.isFinishing }
    session.runUntil(10_000)
    assertEquals(listOf(true, false), seen)

    val relay = session()
    at(now + 1_000) { listener.helpingNow(1); seen += relay.isFinishing }
    relay.runUntil(now + 5_000)
    assertEquals(false, seen.last())
  }

  @Test
  fun `a Burn run that begins at the very moment of a start is noticed`() {
    lateinit var session: GiveSession
    // The worst case: Burn mode looks at isMoving just before the session sets it, and marks itself just after.
    session = session(device = { if (session.isMoving) device.copy(burning = true) else device })
    session.runUntil(10_000)
    assertEquals(emptyList(), started)
    assertFalse(session.isMoving)
  }

  @Test
  fun `is moving until the last byte is counted`() {
    speed = 10
    lag = 1_000
    val session = session()
    at(10_000) { device = device.copy(burning = true); session.wake() }
    // Burn mode starts to count as soon as nothing moves. Nothing of Give mode may show up after that.
    var before: Long? = null
    for (moment in 10_100L..20_000L step 100) at(moment) { if (!session.isMoving && before == null) before = traffic() }
    session.runUntil(20_000)
    assertEquals(counter, before)
    assertEquals(100_000, stats.wifiBytes)
  }

  @Test
  fun `does not count the end of a Burn run`() {
    lag = 1_000
    val session = session()
    device = device.copy(burning = true)
    at(9_900) { pass(now + 1); counter += 7_000_000; history += now to counter }
    at(10_000) { device = device.copy(burning = false); session.wake() }
    session.runUntil(20_000)
    assertEquals(1, started.size)
    assertEquals(0, ledger.used(WIFI))
  }

  @Test
  fun `adds people, tests and shared files to the statistics`() {
    at(1_000) { listener.helped(2); listener.shared(downloaded = 30, uploaded = 40) }
    at(2_000) { listener.helped(1); listener.shared(downloaded = 0, uploaded = 5) }
    session().runUntil(5_000)
    assertEquals(GiveStats(peopleHelped = 3, libraryDownloaded = 30, libraryUploaded = 45), stats)

    options = options.copy(cause = Cause.SCIENCE)
    at(now + 1_000) { listener.helped(1) }
    session().runUntil(now + 5_000)
    assertEquals(1, stats.testsDone)
    assertEquals(3, stats.peopleHelped)
  }

  @Test
  fun `ignores what a stopped cause still says`() {
    val session = session()
    var first: CauseListener? = null
    at(1_000) { first = listener }
    at(5_000) { session.networkChanged() }
    at(10_000) { first!!.helpingNow(3); first!!.helped(3); first!!.shared(3, 3); first!!.unavailable() }
    session.runUntil(20_000)
    assertEquals(listOf(ready), shown())
    assertEquals(GiveStats(), stats)
    assertEquals(2, started.size)
  }

  @Test
  fun `reports at most twice a second, and always the latest`() {
    for (moment in 1_000L..3_000L step 10) at(moment) { listener.helpingNow((moment / 10).toInt()) }
    session().runUntil(10_000)
    val gaps = statuses.zipWithNext { a, b -> b.first - a.first }
    assertTrue(gaps.all { it >= 500 }, "$gaps")
    assertEquals(300, statuses.first { it.first >= 3_000 }.second.helpingNow)
    assertTrue(statuses.first { it.first >= 3_000 }.first <= 3_500)
  }

  @Test
  fun `reports the speed and the use of this month`() {
    speed = 10
    session().runUntil(20_000)
    val last = statuses.last().second
    assertTrue(last.bytesPerSecond in 9_000..11_000, "${last.bytesPerSecond}")
    assertEquals(180_000, last.wifiUsed)
    assertEquals(0, last.mobileUsed)
  }

  @Test
  fun `tells a cause what is left up to this moment`() {
    speed = 10
    options = options.copy(wifiBytes = 100_000, mobileBytes = 7)
    val session = session()
    val left = mutableListOf<Long>()
    at(5_500) { left += session.bytesLeft(WIFI); left += session.bytesLeft(MOBILE) }
    at(9_900) { counter += 1_000_000; left += session.bytesLeft(WIFI) }
    session.runUntil(20_000)
    assertEquals(listOf(45_000L, 7L, 0L), left)
  }

  @Test
  fun `new allowances apply at once and do not restart the cause`() {
    speed = 10
    options = options.copy(wifiBytes = 50_000)
    val session = session(pauseBetweenRuns = 30_000)
    at(3_000) { assertTrue(session.change(options.copy(wifiBytes = 200_000, renewalDay = 20))) }
    at(12_300) { assertTrue(session.change(options.copy(wifiBytes = 100_000, renewalDay = 20))) }
    at(60_000) { assertTrue(session.change(options.copy(wifiBytes = 900_000, renewalDay = 20))) }
    session.runUntil(70_000)
    // Lowered below what is used already, then raised again.
    assertEquals(listOf(0L, 60_000L), started.map { it.first })
    assertEquals(listOf(12_300L, 70_000L), stopped)
    assertEquals(listOf(ready, resting(RestReason.ALLOWANCE_USED), ready), shown())
    // A new renewal day keeps the use.
    assertEquals(20, ledger.renewalDay)
    assertEquals(223_000, ledger.used(WIFI))
  }

  @Test
  fun `new allowances do not cut a cause that must finish, not even when they are off`() {
    val session = session(newCause = ::lasting)
    at(1_000) { listener.helpingNow(1) }
    at(5_000) { assertTrue(session.change(options.copy(wifiBytes = 1_000))) }
    at(8_000) { assertTrue(session.change(options.copy(wifiBytes = 0))) }
    at(20_000) { listener.helpingNow(0) }
    session.runUntil(30_000)
    assertEquals(listOf(20_000L), stopped)
    assertEquals(resting(RestReason.NETWORK_OFF), shown().last())
  }

  @Test
  fun `only a session that is not over takes new options, and only for the same work`() {
    val relay = session()
    assertTrue(relay.change(options.copy(shelfBytes = 9)))
    assertFalse(relay.change(options.copy(cause = Cause.LIBRARY)))
    relay.end()
    assertFalse(relay.change(options))

    options = options.copy(cause = Cause.LIBRARY)
    val library = session()
    assertTrue(library.change(options.copy(mobileBytes = 1)))
    assertFalse(library.change(options.copy(shelfBytes = 9)))
  }

  @Test
  fun `a death soon after a start is remembered, and a cause that lasts or is stopped clears it`() {
    var saved = StartRecord(deaths = 2)
    val session = session(guard = StartGuard(saved) { saved = it }, newCause = { object : FakeCause() {
      override fun start(network: NetworkKind, listener: CauseListener) {
        // Written down first, because a crash in here ends the app at once.
        assertTrue(saved.isOpen)
        super.start(network, listener)
      }
    } })
    val seen = mutableListOf<StartRecord>()
    at(10_000) { session.networkChanged() }
    at(20_000) { seen += saved }
    at(69_000) { seen += saved }
    at(74_000) { seen += saved }
    session.runUntil(80_000)
    val open = StartRecord(isOpen = true, deaths = 2)
    assertEquals(listOf(open, open, StartRecord()), seen)

    saved = StartRecord(deaths = 2)
    session(guard = StartGuard(saved) { saved = it }).runUntil(now + 5_000)
    assertEquals(StartRecord(deaths = 2), saved)
  }

  @Test
  fun `keeps the phone awake while somebody is helped, and otherwise only while it charges`() {
    val session = session()
    at(5_100) { listener.helpingNow(1) }
    at(10_300) { listener.helpingNow(0) }
    at(20_100) { device = device.copy(charging = true); session.wake() }
    // Unplugged. This may not have to wait for the next look.
    at(30_700) { device = device.copy(charging = false); session.wake() }
    session.runUntil(40_000)
    assertEquals(listOf(0L to false, 5_100L to true, 10_300L to false, 20_100L to true, 30_700L to false), awake)
  }

  @Test
  fun `lets the phone sleep while Loop rests and when giving ends`() {
    device = device.copy(charging = true)
    val session = session()
    at(5_000) { device = device.copy(vpn = true); session.wake() }
    at(20_000) { device = device.copy(vpn = false); session.wake() }
    at(30_000) { listener.helpingNow(1) }
    session.runUntil(40_000)
    // Awake until the cause has stopped and its last bytes are counted.
    assertEquals(listOf(0L to true, 6_500L to false, 20_000L to true, 41_500L to false), awake)
  }

  @Test
  fun `an end before the first look starts nothing`() {
    val session = session()
    session.end()
    session.run()
    assertEquals(emptyList(), started)
  }

  @Test
  fun `a science test that is stopped before it has a session never starts`() {
    val test = OneTestRun()
    test.stop()
    val session = session(newCause = ::lasting).also(test::attach)
    session.runUntil(10_000)
    assertEquals(emptyList(), started)
  }

  @Test
  fun `stops a science test that is running`() {
    val test = OneTestRun()
    val session = session(newCause = ::lasting).also(test::attach)
    at(5_000) { test.stop() }
    session.runUntil(20_000)
    assertEquals(listOf(5_000L), stopped)
  }

  @Test
  fun `a late stop of a science test that is over does not touch the next one`() {
    val first = OneTestRun()
    session(newCause = ::lasting).also(first::attach).runUntil(5_000)
    val begin = now
    val second = OneTestRun()
    val session = session(newCause = ::lasting).also(second::attach)
    at(begin + 1_000) { first.stop() }
    session.runUntil(begin + 10_000)
    assertEquals(listOf(5_000L, begin + 10_000), stopped)
  }

  /** With real time and threads, to see that a sleep of a minute can be cut short. */
  @Test
  fun `a wake and an end are noticed at once`() {
    device = device.copy(hot = true)
    val rested = CountDownLatch(1)
    val given = CountDownLatch(1)
    val session = GiveSession(
      options, ledger, { FakeCause() }, { device }, { 0 },
      onStatus = { (if (it.phase == GivePhase.RESTING) rested else given).countDown() },
      onStats = {}, save = {}, pauseBetweenRunsMillis = 0, clock = { System.nanoTime() / 1_000_000 }, sleep = Thread::sleep,
    )
    val worker = thread(isDaemon = true) { session.run() }
    assertTrue(rested.await(1, TimeUnit.SECONDS))
    Thread.sleep(100)
    device = device.copy(hot = false)
    session.wake()
    assertTrue(given.await(1, TimeUnit.SECONDS))
    session.end()
    worker.join(3_000)
    assertFalse(worker.isAlive)
    assertEquals(1, stopped.size)
  }
}
