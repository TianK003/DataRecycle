import io.github.tiank003.datarecycle.burnengine.core.give.End
import io.github.tiank003.datarecycle.burnengine.core.give.Measured
import io.github.tiank003.datarecycle.burnengine.core.give.Ndt7
import io.github.tiank003.datarecycle.burnengine.core.give.Ndt7Result
import io.github.tiank003.datarecycle.burnengine.core.give.Skip
import java.io.FilterOutputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.Socket
import java.util.concurrent.TimeUnit
import javax.net.SocketFactory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse

class Ndt7Test {
  private fun FakeMLab.test(
    client: OkHttpClient = client(),
    nanoTime: () -> Long = System::nanoTime,
    uploadLimit: (Measured) -> Long = { Long.MAX_VALUE },
    shouldStop: () -> Boolean = { false },
  ) = Ndt7(client, "1.2.3", locateUrl, nanoTime).run(shouldStop, uploadLimit)

  private fun skipOf(answer: MockResponse) = FakeMLab(locate = { answer }).use { it.test().skip }

  private fun millisSince(nanos: Long) = (System.nanoTime() - nanos) / 1_000_000

  private fun waitUntil(isTrue: () -> Boolean) {
    val startedAt = System.nanoTime()
    while (!isTrue()) {
      assertTrue(millisSince(startedAt) < 5_000, "Still not true after 5 seconds")
      Thread.sleep(10)
    }
  }

  @Test
  fun `runs a download and an upload`() = FakeMLab().use { mlab ->
    val result = mlab.test()
    assertTrue(result.isComplete)
    assertNull(result.skip)
    assertEquals(mlab.downloadSent.get(), result.download!!.bytes)
    // The server may still be reading.
    waitUntil { mlab.uploadReceived.get() == result.upload!!.bytes }
    assertTrue(result.download!!.bytes > 0 && result.upload!!.bytes > 0)
  }

  @Test
  fun `says who it is and nothing else`() = FakeMLab().use { mlab ->
    mlab.test()
    assertEquals(setOf("client_name", "client_version"), mlab.requestsTo("locate").single().requestUrl!!.queryParameterNames)
    for (request in mlab.requests) assertEquals("DataRecycle/1.2.3", request.getHeader("User-Agent"))
  }

  @Test
  fun `keeps the server's addresses and always caps the download`() = FakeMLab().use { mlab ->
    mlab.test()
    val download = mlab.requestsTo("download").single()
    val upload = mlab.requestsTo("upload").single()
    for (request in listOf(download, upload)) {
      assertEquals("net.measurementlab.ndt.v7", request.getHeader("Sec-WebSocket-Protocol"))
      for ((name, value) in listOf("access_token" to "a.b-c_d", "client_name" to "datarecycle", "client_version" to "1.2.3")) {
        assertEquals(listOf(value), request.requestUrl!!.queryParameterValues(name))
      }
    }
    assertEquals(listOf("250"), download.requestUrl!!.queryParameterValues("early_exit"))
    assertEquals(emptyList(), upload.requestUrl!!.queryParameterValues("early_exit"))
  }

  @Test
  fun `sends messages that grow from 8 KB to at most 1 MB`() = FakeMLab().use { mlab ->
    mlab.test()
    val sizes = mlab.uploadSizes.toList()
    assertEquals(1 shl 13, sizes.first())
    assertEquals(sizes.sorted(), sizes)
    assertTrue(sizes.all { it.countOneBits() == 1 && it <= 1 shl 20 })
  }

  @Test
  fun `is only complete with data in both halves`() {
    val full = Measured(1, 1, End.SERVER_CLOSED)
    val empty = Measured(0, 1, End.SERVER_CLOSED)
    assertTrue(Ndt7Result(null, full, full).isComplete)
    assertFalse(Ndt7Result(null, empty, full).isComplete)
    assertFalse(Ndt7Result(null, full, empty).isComplete)
    assertFalse(Ndt7Result(null, full, null).isComplete)
  }

  @Test
  fun `never sends more than the limit`() = FakeMLab(uploadEnding = Ending.NEVER).use { mlab ->
    val result = mlab.test(uploadLimit = { 10_000_000 })
    assertEquals(End.ALLOWANCE, result.upload!!.end)
    waitUntil { mlab.clientIsGone }
    assertTrue(mlab.uploadReceived.get() in 1..10_000_000, "${mlab.uploadReceived}")
  }

  @Test
  fun `skips the upload when it may not send anything`() = FakeMLab().use { mlab ->
    var heard: Measured? = null
    val result = mlab.test(uploadLimit = { heard = it; 0 })
    assertEquals(result.download, heard)
    assertNull(result.upload)
    assertFalse(result.isComplete)
    assertEquals(emptyList(), mlab.requestsTo("upload"))
  }

  @Test
  fun `is skipped when M-Lab has no room`() {
    assertEquals(Skip.NO_CAPACITY, skipOf(MockResponse().setResponseCode(204)))
    assertEquals(Skip.NO_CAPACITY, skipOf(MockResponse().setBody("""{"results": []}""")))
    assertEquals(Skip.NO_CAPACITY, skipOf(MockResponse().setBody("{}")))
  }

  @Test
  fun `is skipped after too many tests`() {
    val body = """{"error": {"type": "client", "title": "Too many periodic requests.", "status": 429}}"""
    assertEquals(Skip.RATE_LIMITED, skipOf(MockResponse().setResponseCode(429).setBody(body)))
  }

  @Test
  fun `never loses an answer`() {
    // Closing the connection too early lost one in thirty.
    FakeMLab(locate = { MockResponse().setResponseCode(429).setBody("Too many requests") }).use { mlab ->
      repeat(150) { assertEquals(Skip.RATE_LIMITED, mlab.test().skip) }
    }
  }

  @Test
  fun `leaves no connection open`() = FakeMLab().use { mlab ->
    mlab.test()
    waitUntil { mlab.openConnections == 0 }
  }

  @Test
  fun `is skipped when the answer makes no sense`() {
    assertEquals(Skip.LOCATE_FAILED, skipOf(MockResponse().setResponseCode(500)))
    assertEquals(Skip.LOCATE_FAILED, skipOf(MockResponse().setBody("<html>Log in to this Wi-Fi</html>")))
    val plain = """{"results": [{"urls": {"wss:///ndt/v7/download": "http://a/", "wss:///ndt/v7/upload": "http://a/"}}]}"""
    assertEquals(Skip.LOCATE_FAILED, skipOf(MockResponse().setBody(plain)))
  }

  @Test
  fun `is skipped without a network`() {
    for (url in listOf("http://localhost:1/locate", "http://does-not-exist.invalid/")) {
      assertEquals(Skip.NO_NETWORK, Ndt7(OkHttpClient(), "1.2.3", url).run({ false }).skip)
    }
  }

  @Test
  fun `tries the next server when one refuses`() {
    FakeMLab(replies = listOf(Reply.REFUSE, Reply.OTHER_PROTOCOL, Reply.ACCEPT)).use { mlab ->
      assertTrue(mlab.test().isComplete)
      assertEquals(listOf("0", "1", "2"), mlab.requestsTo("download").map { it.requestUrl!!.pathSegments.first() })
    }
    FakeMLab(replies = listOf(Reply.REFUSE)).use { assertEquals(Skip.NO_SERVER, it.test().skip) }
  }

  @Test
  fun `keeps the result when the connection drops`() {
    FakeMLab(downloadEnding = Ending.DROP).use { mlab ->
      val result = mlab.test()
      assertEquals(End.CONNECTION_LOST, result.download!!.end)
      assertTrue(result.download!!.bytes > 0)
      assertEquals(End.SERVER_CLOSED, result.upload!!.end)
      assertFalse(result.isComplete)
    }
    FakeMLab(uploadEnding = Ending.DROP).use { assertEquals(End.CONNECTION_LOST, it.test().upload!!.end) }
  }

  @Test
  fun `stops in the middle of a download`() = FakeMLab(downloadEnding = Ending.NEVER).use { mlab ->
    val result = mlab.checkStop { mlab.downloadSent.get() > 5_000_000 }
    assertEquals(End.STOPPED, result.download!!.end)
    assertEquals(emptyList(), mlab.requestsTo("upload"))
  }

  @Test
  fun `stops in the middle of an upload`() = FakeMLab(uploadEnding = Ending.NEVER).use { mlab ->
    val result = mlab.checkStop { mlab.uploadReceived.get() > 5_000_000 }
    assertEquals(End.SERVER_CLOSED, result.download!!.end)
    assertEquals(End.STOPPED, result.upload!!.end)
  }

  /** Stops once [isTime], and checks that the connection is gone soon after. */
  private fun FakeMLab.checkStop(isTime: () -> Boolean): Ndt7Result {
    var stoppedAt: Long? = null
    val result = test {
      if (stoppedAt == null && isTime()) stoppedAt = System.nanoTime()
      stoppedAt != null
    }
    assertTrue(millisSince(stoppedAt!!) < 1_000)
    waitUntil { clientIsGone }
    return result
  }

  @Test
  fun `stops before any data moves`() {
    FakeMLab().use { mlab ->
      assertEquals(Skip.STOPPED, mlab.test { true }.skip)
      assertEquals(emptyList(), mlab.requestsTo("download"))
    }
    val hanging = listOf(
      FakeMLab(locate = { MockResponse().setHeadersDelay(3, TimeUnit.SECONDS) }),
      FakeMLab(replies = listOf(Reply.HANG)),
    )
    for (fake in hanging) fake.use { mlab ->
      val startedAt = System.nanoTime()
      assertEquals(Skip.STOPPED, mlab.test { millisSince(startedAt) > 500 }.skip)
      assertTrue(millisSince(startedAt) < 2_000)
    }
  }

  @Test
  fun `hangs up when the server does not end`() {
    for (upload in listOf(false, true)) {
      val ending = { half: Boolean -> if (half == upload) Ending.NEVER else Ending.CLOSE }
      FakeMLab(runMillis = 100, downloadEnding = ending(false), uploadEnding = ending(true)).use { mlab ->
        val result = mlab.test(nanoTime = { System.nanoTime() * 5 })
        val endless = if (upload) result.upload!! else result.download!!
        assertEquals(End.TIME_LIMIT, endless.end)
        assertTrue(endless.nanos in 11_000_000_000..15_000_000_000, "$endless")
      }
    }
  }

  @Test
  fun `takes no longer than half a minute`() {
    val clock = { System.nanoTime() * 5 }
    // Waiting 5 seconds for each of these would take 40.
    FakeMLab(replies = List(8) { Reply.HANG }).use { mlab ->
      val startedAt = clock()
      assertEquals(Skip.NO_SERVER, mlab.test(nanoTime = clock).skip)
      assertTrue(clock() - startedAt < 30_000_000_000)
    }
    // After 5 seconds for the first server and 13 for the download, an upload may not end in time.
    FakeMLab(replies = listOf(Reply.HANG, Reply.ACCEPT), downloadEnding = Ending.NEVER).use { mlab ->
      assertNull(mlab.test(nanoTime = clock).upload)
      assertEquals(emptyList(), mlab.requestsTo("upload"))
    }
  }

  @Test
  fun `does not send what is left once the server has finished`() = FakeMLab(runMillis = 1_000).use { mlab ->
    val client = mlab.client().newBuilder().socketFactory(SlowUplink(buffer = 4_000_000, bytesPerSecond = 100_000)).build()
    val startedAt = System.nanoTime()
    assertTrue(mlab.test(client).isComplete)
    // Without hanging up, the queue alone takes 6 seconds.
    assertTrue(millisSince(startedAt) < 5_000)
  }

  /** Takes [buffer] bytes at once, like the memory a phone has for this, and then only [bytesPerSecond]. */
  private class SlowUplink(private val buffer: Long, private val bytesPerSecond: Long) : SocketFactory() {
    private inner class SlowSocket : Socket() {
      private var written = 0L

      override fun getOutputStream(): OutputStream = object : FilterOutputStream(super.getOutputStream()) {
        override fun write(b: ByteArray, off: Int, len: Int) {
          written += len
          if (written > buffer) Thread.sleep(len * 1000L / bytesPerSecond)
          out.write(b, off, len)
        }
      }
    }

    override fun createSocket(): Socket = SlowSocket()
    override fun createSocket(host: String, port: Int) = throw UnsupportedOperationException()
    override fun createSocket(host: String, port: Int, local: InetAddress, localPort: Int) = throw UnsupportedOperationException()
    override fun createSocket(host: InetAddress, port: Int) = throw UnsupportedOperationException()
    override fun createSocket(host: InetAddress, port: Int, local: InetAddress, localPort: Int) = throw UnsupportedOperationException()
  }
}
