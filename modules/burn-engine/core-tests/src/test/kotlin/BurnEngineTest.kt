import com.sun.net.httpserver.HttpServer
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnEngine
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.Connector
import io.github.tiank003.datarecycle.burnengine.core.DownloadSource
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.Permit
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.RunEnd
import io.github.tiank003.datarecycle.burnengine.core.SOURCE_HEADER
import io.github.tiank003.datarecycle.burnengine.core.TrafficSource
import io.github.tiank003.datarecycle.burnengine.core.UsageMeter
import java.io.IOException
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URI
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class BurnEngineTest {
  private val body = ByteArray(256 * 1024)
  private val pool = Executors.newCachedThreadPool()
  private val requests = AtomicInteger()
  private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
    executor = pool
    createContext("/ok") { it.responseHeaders.add(SOURCE_HEADER, "1"); it.sendResponseHeaders(200, body.size.toLong()); it.responseBody.use { out -> out.write(body) } }
    createContext("/stranger") { it.sendResponseHeaders(200, body.size.toLong()); it.responseBody.use { out -> out.write(body) } }
    createContext("/denied") { it.sendResponseHeaders(403, -1); it.close() }
    createContext("/busy") { it.sendResponseHeaders(503, -1); it.close() }
    createContext("/empty") { requests.incrementAndGet(); it.responseHeaders.add(SOURCE_HEADER, "1"); it.sendResponseHeaders(200, -1); it.close() }
    createContext("/tiny") { requests.incrementAndGet(); it.responseHeaders.add(SOURCE_HEADER, "1"); it.sendResponseHeaders(200, 1); it.responseBody.use { out -> out.write(1) } }
    createContext("/silent") { Thread.sleep(20_000) }
    createContext("/stalled") { it.responseHeaders.add(SOURCE_HEADER, "1"); it.sendResponseHeaders(200, 0); it.responseBody.write(ByteArray(1_000)); it.responseBody.flush(); Thread.sleep(20_000) }
    start()
  }
  private val statuses: MutableList<BurnStatus> = Collections.synchronizedList(mutableListOf())
  private val local = Connector { url -> url.openConnection() as HttpURLConnection }

  @AfterTest
  fun tearDown() {
    server.stop(0)
    pool.shutdownNow()
  }

  private fun engine(
    path: String,
    target: Long,
    limit: Long? = null,
    initial: Long = 0,
    connector: Connector = local,
    permit: () -> Permit = { Permit.Go },
    network: NetworkKind = NetworkKind.MOBILE,
  ): BurnEngine {
    val config = BurnConfig("https://unused.example", target, limit, connections = 2, initialBytes = initial, network = network)
    val url = URI("http://127.0.0.1:${server.address.port}$path").toURL()
    return BurnEngine(
      config, DownloadSource(url, connector), UsageMeter(initial) { null }, permit, { statuses.add(it) },
      tickMillis = 10, maxFailures = 3, backoffMillis = { 1 },
    )
  }

  @Test
  fun `a Wi-Fi run waits for Wi-Fi and says so`() {
    val online = System.nanoTime() + 300_000_000
    val connector = Connector { if (System.nanoTime() < online) null else local.open(it) }
    val result = engine("/ok", 1_000_000, connector = connector, network = NetworkKind.WIFI).run()
    assertEquals(Phase.DONE, result.phase)
    assertEquals(setOf(Reason.NO_WIFI), statuses.filter { it.phase == Phase.WAITING }.map { it.reason }.toSet())
    assertTrue(statuses.all { it.network == NetworkKind.WIFI })
  }

  @Test
  fun `stops soon after reaching the target`() {
    val target = 2_000_000L
    val result = engine("/ok", target).run()
    assertEquals(Phase.DONE, result.phase)
    assertTrue(result.usedBytes in target..target + 2 * 64 * 1024, "used ${result.usedBytes}")
    assertEquals(Phase.DONE, statuses.last().phase)
  }

  @Test
  fun `counts earlier bytes towards the target`() {
    val result = engine("/ok", target = 1_000_000, initial = 1_000_000).run()
    assertEquals(Phase.DONE, result.phase)
    assertTrue(result.usedBytes <= 1_000_000 + 2 * 64 * 1024)
  }

  @Test
  fun `respects the speed limit`() {
    val started = System.nanoTime()
    engine("/ok", target = 600_000, limit = 500_000).run()
    val seconds = (System.nanoTime() - started) / 1e9
    assertTrue(seconds > 0.8, "took $seconds s")
  }

  @Test
  fun `refuses servers that did not opt in`() {
    val result = engine("/stranger", 1_000_000).run()
    assertEquals(Phase.FAILED to Reason.NOT_A_SOURCE, result.phase to result.reason)
    assertEquals(0, result.usedBytes)
  }

  @Test
  fun `fails straight away when the source rejects the link`() {
    val result = engine("/denied", 1_000_000).run()
    assertEquals(Phase.FAILED to Reason.SOURCE_REJECTED, result.phase to result.reason)
  }

  @Test
  fun `gives up after repeated failures`() {
    val result = engine("/busy", 1_000_000).run()
    assertEquals(Phase.FAILED to Reason.SOURCE_UNREACHABLE, result.phase to result.reason)
  }

  @Test
  fun `waits for mobile data and then carries on`() {
    val online = System.nanoTime() + 200_000_000
    val connector = Connector { url -> if (System.nanoTime() < online) null else local.open(url) }
    val result = engine("/ok", 1_000_000, connector = connector).run()
    assertEquals(Phase.DONE, result.phase)
    assertTrue(statuses.any { it.phase == Phase.WAITING && it.reason == Reason.NO_MOBILE_DATA })
  }

  @Test
  fun `gives the phone a moment to find mobile data before reporting that there is none`() {
    val started = System.nanoTime()
    val online = started + 200_000_000
    val result = engine("/ok", 1_000_000, permit = {
      if (System.nanoTime() < online) Permit.Wait(Reason.NO_MOBILE_DATA) else Permit.Go
    }).run()
    assertEquals(Phase.DONE, result.phase)
    assertFalse(statuses.any { it.phase == Phase.WAITING }, "reported $statuses")
    assertTrue((System.nanoTime() - started) / 1e9 < 1.0)
  }

  @Test
  fun `still reports that there is no mobile data`() {
    engine("/ok", 1_000_000, permit = { Permit.Wait(Reason.NO_MOBILE_DATA) }).runFor(2_000)
    assertEquals(Phase.WAITING to Reason.NO_MOBILE_DATA, statuses.first().let { it.phase to it.reason })
  }

  @Test
  fun `a stop ends the first wait for mobile data`() {
    val engine = engine("/ok", 1_000_000, permit = { Permit.Wait(Reason.NO_MOBILE_DATA) })
    val started = System.nanoTime()
    val result = engine.runFor(200)
    assertEquals(Phase.STOPPED to Reason.STOPPED_BY_USER, result.phase to result.reason)
    assertTrue((System.nanoTime() - started) / 1e9 < 1.0)
    assertEquals(listOf(result), statuses.toList())
  }

  @Test
  fun `pauses while the phone is hot`() {
    val cool = System.nanoTime() + 200_000_000
    val result = engine("/ok", 1_000_000, permit = {
      if (System.nanoTime() < cool) Permit.Wait(Reason.TOO_HOT) else Permit.Go
    }).run()
    assertEquals(Phase.DONE, result.phase)
    assertEquals(0, statuses.last { it.phase == Phase.WAITING }.usedBytes)
  }

  @Test
  fun `stops when the battery is low`() {
    val result = engine("/ok", Long.MAX_VALUE, permit = { Permit.Stop(Reason.BATTERY_LOW) }).run()
    assertEquals(Phase.STOPPED to Reason.BATTERY_LOW, result.phase to result.reason)
  }

  @Test
  fun `stops quickly when the user asks`() {
    val engine = engine("/ok", Long.MAX_VALUE, limit = 100_000)
    thread { Thread.sleep(200); engine.stop(Reason.STOPPED_BY_USER) }
    val started = System.nanoTime()
    val result = engine.run()
    assertEquals(Phase.STOPPED to Reason.STOPPED_BY_USER, result.phase to result.reason)
    assertTrue((System.nanoTime() - started) / 1e9 < 2.0)
  }

  /** Runs any source, for behaviour that a real server cannot show reliably. */
  private fun engine(
    source: TrafficSource,
    connections: Int = 1,
    target: Long = 1_000_000,
    limit: Long? = null,
    tickMillis: Long = 10,
    maxFailures: Int = 3,
    backoffMillis: Long = 1,
    systemCounter: () -> Long? = { null },
    onStatus: (BurnStatus) -> Unit = { statuses.add(it) },
  ) = BurnEngine(
    BurnConfig("https://unused.example", target, limit, connections), source, UsageMeter(0, systemCounter), { Permit.Go },
    onStatus, tickMillis, maxFailures, { backoffMillis },
  )

  /** Ends the run after [millis], so that a run which never ends by itself fails its test instead of hanging. */
  private fun BurnEngine.runFor(millis: Long): BurnStatus {
    thread(isDaemon = true) { Thread.sleep(millis); stop(Reason.STOPPED_BY_USER) }
    return run()
  }

  @Test
  fun `gives up on a source that sends no data`() {
    val result = engine("/empty", 1_000_000).runFor(1_000)
    assertEquals(Phase.FAILED to Reason.SOURCE_UNREACHABLE, result.phase to result.reason)
    assertTrue(requests.get() <= 6, "made ${requests.get()} requests")
  }

  @Test
  fun `does not flood a source that sends very little`() {
    engine("/tiny", 1_000_000).runFor(300)
    // Two connections, each with at most one request per 10 ms.
    assertTrue(requests.get() in 2..70, "made ${requests.get()} requests")
  }

  @Test
  fun `gives up when the source keeps crashing`() {
    val result = engine({ _, _ -> throw SecurityException("no") }).runFor(1_000)
    assertEquals(Phase.FAILED to Reason.SOURCE_UNREACHABLE, result.phase to result.reason)
  }

  @Test
  fun `stops within 2 seconds when every connection is stalled`() {
    for (path in listOf("/silent", "/stalled")) {
      val engine = engine(path, 1_000_000)
      var stopped = 0L
      thread { Thread.sleep(200); stopped = System.nanoTime(); engine.stop(Reason.STOPPED_BY_USER) }
      engine.run()
      val seconds = (System.nanoTime() - stopped) / 1e9
      assertTrue(seconds < 2.0, "$path took $seconds s")
    }
  }

  @Test
  fun `cancelling a download ends it even before the source answers`() {
    val source = DownloadSource(URI("http://127.0.0.1:${server.address.port}/silent").toURL(), local)
    val download = thread(isDaemon = true) {
      try {
        source.transfer({ false }) {}
      } catch (e: IOException) {
        // The connection was closed.
      }
    }
    Thread.sleep(200)
    source.cancel()
    download.join(1_000)
    assertFalse(download.isAlive)
  }

  @Test
  fun `one outage does not count once per connection`() {
    val calls = ConcurrentHashMap<String, Int>()
    // Every connection fails twice before the source recovers.
    val source = TrafficSource { _, onBytes ->
      if (calls.merge(Thread.currentThread().name, 1, Int::plus)!! <= 2) throw IOException("busy")
      onBytes(1_000_000)
    }
    assertEquals(Phase.DONE, engine(source, connections = 4, backoffMillis = 50).runFor(2_000).phase)
  }

  @Test
  fun `bytes on one connection clear the failures of the others`() {
    val failed = AtomicInteger()
    val source = TrafficSource { _, onBytes ->
      if (Thread.currentThread().name == "burn-0") {
        Thread.sleep(5)
        onBytes(1)
      } else {
        failed.incrementAndGet()
        throw IOException("busy")
      }
    }
    val result = engine(source, connections = 2, tickMillis = 1, backoffMillis = 40).runFor(500)
    assertEquals(Reason.STOPPED_BY_USER, result.reason)
    assertTrue(failed.get() > 3, "failed ${failed.get()} times")
  }

  @Test
  fun `stops its workers when reporting a status fails`() {
    val calls = AtomicInteger()
    val source = TrafficSource { shouldStop, onBytes ->
      while (!shouldStop()) {
        Thread.sleep(1)
        calls.incrementAndGet()
        onBytes(1)
      }
    }
    assertFailsWith<IllegalStateException> { engine(source, onStatus = { error("no screen") }).run() }
    val before = calls.get()
    Thread.sleep(100)
    assertEquals(before, calls.get())
  }

  @Test
  fun `reads the system counter once per tick, not on every read`() {
    val lookups = AtomicInteger()
    val source = TrafficSource { _, onBytes -> repeat(10_000) { onBytes(100) } }
    val result = engine(source, tickMillis = 50, systemCounter = { lookups.incrementAndGet().toLong() }).run()
    assertEquals(Phase.DONE, result.phase)
    assertTrue(lookups.get() < 50, "looked up ${lookups.get()} times")
  }

  @Test
  fun `stops once the system counter reaches the target`() {
    val system = AtomicLong()
    val source = TrafficSource { shouldStop, onBytes ->
      while (!shouldStop()) {
        Thread.sleep(1)
        system.addAndGet(100_000)
        onBytes(1)
      }
    }
    assertEquals(Phase.DONE, engine(source, systemCounter = system::get).runFor(2_000).phase)
  }

  @Test
  fun `does not blame mobile data once it is back but the source fails`() {
    val calls = AtomicInteger()
    val connector = Connector { url -> if (calls.incrementAndGet() <= 2) null else local.open(url) }
    val config = BurnConfig("https://unused.example", 1_000_000, null, connections = 1)
    val url = URI("http://127.0.0.1:${server.address.port}/busy").toURL()
    BurnEngine(
      config, DownloadSource(url, connector), UsageMeter(0) { null }, { Permit.Go }, { statuses.add(it) },
      tickMillis = 10, backoffMillis = { 5_000 },
    ).runFor(500)
    assertTrue(statuses.any { it.reason == Reason.NO_MOBILE_DATA })
    assertEquals(Phase.RUNNING, statuses.last { !it.phase.isFinal }.phase)
  }

  @Test
  fun `honours a stop that came before the engine existed`() {
    val end = RunEnd()
    end.set(Phase.WAITING, Reason.NO_MOBILE_DATA)
    end.set(Phase.STOPPED, Reason.STOPPED_BY_USER)
    val source = TrafficSource { _, _ -> error("should not run") }
    val config = BurnConfig("https://unused.example", 1_000_000, null, connections = 1)
    val result = BurnEngine(config, source, UsageMeter(0) { null }, { Permit.Go }, { statuses.add(it) }, end = end).run()
    // The first end wins. Waiting is a valid one: Android starts the run again by itself.
    assertEquals(Phase.WAITING to Reason.NO_MOBILE_DATA, result.phase to result.reason)
    assertEquals(0, result.usedBytes)
  }
}
