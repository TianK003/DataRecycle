import com.sun.net.httpserver.HttpServer
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnEngine
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.Connector
import io.github.tiank003.datarecycle.burnengine.core.DownloadSource
import io.github.tiank003.datarecycle.burnengine.core.Permit
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.SOURCE_HEADER
import io.github.tiank003.datarecycle.burnengine.core.UsageMeter
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URI
import java.util.Collections
import java.util.concurrent.Executors
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class BurnEngineTest {
  private val body = ByteArray(256 * 1024)
  private val pool = Executors.newCachedThreadPool()
  private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
    executor = pool
    createContext("/ok") { it.responseHeaders.add(SOURCE_HEADER, "1"); it.sendResponseHeaders(200, body.size.toLong()); it.responseBody.use { out -> out.write(body) } }
    createContext("/stranger") { it.sendResponseHeaders(200, body.size.toLong()); it.responseBody.use { out -> out.write(body) } }
    createContext("/denied") { it.sendResponseHeaders(403, -1); it.close() }
    createContext("/busy") { it.sendResponseHeaders(503, -1); it.close() }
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
  ): BurnEngine {
    val config = BurnConfig("https://unused.example", target, limit, connections = 2, initialBytes = initial)
    val url = URI("http://127.0.0.1:${server.address.port}$path").toURL()
    return BurnEngine(
      config, DownloadSource(url, connector), UsageMeter(initial) { null }, permit, { statuses.add(it) },
      tickMillis = 10, maxFailures = 3, backoffMillis = { 1 },
    )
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
}
