import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import javax.net.ServerSocketFactory
import kotlin.concurrent.thread
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import okio.ByteString
import okio.ByteString.Companion.toByteString

/** How the server ends a half. */
enum class Ending { CLOSE, DROP, NEVER }

/** What a server does with a test. */
enum class Reply { ACCEPT, REFUSE, HANG, OTHER_PROTOCOL }

/** Stands in for M-Lab's Locate service and its test servers. */
class FakeMLab(
  private val runMillis: Long = 300,
  /** Before every message of a download, to make it slow. */
  private val downloadPauseMillis: Long = 0,
  private val downloadEnding: Ending = Ending.CLOSE,
  private val uploadEnding: Ending = Ending.CLOSE,
  private val replies: List<Reply> = listOf(Reply.ACCEPT),
  private val locate: (() -> MockResponse)? = null,
) : AutoCloseable {
  private val certificate = HeldCertificate.Builder().addSubjectAlternativeName("localhost").build()
  private val web = MockWebServer()
  private val accepted = CopyOnWriteArrayList<Socket>()
  val requests = CopyOnWriteArrayList<RecordedRequest>()
  val uploadSizes = CopyOnWriteArrayList<Int>()
  val downloadSent = AtomicLong()
  val uploadReceived = AtomicLong()
  @Volatile var clientIsGone = false
  val openConnections get() = accepted.count { !it.isClosed }

  init {
    // MockWebServer cannot drop a web socket, so this keeps the TCP connections under it.
    web.serverSocketFactory = object : ServerSocketFactory() {
      override fun createServerSocket() = object : ServerSocket() {
        override fun accept(): Socket = super.accept().also { accepted += it }
      }

      override fun createServerSocket(port: Int) = throw UnsupportedOperationException()
      override fun createServerSocket(port: Int, backlog: Int) = throw UnsupportedOperationException()
      override fun createServerSocket(port: Int, backlog: Int, address: InetAddress) = throw UnsupportedOperationException()
    }
    web.useHttps(HandshakeCertificates.Builder().heldCertificate(certificate).build().sslSocketFactory(), false)
    web.dispatcher = object : Dispatcher() {
      override fun dispatch(request: RecordedRequest): MockResponse {
        requests += request
        val path = request.requestUrl!!.pathSegments
        if (path.first() == "locate") return locate?.invoke() ?: MockResponse().setBody(servers())
        val listener = if (path.last() == "upload") UploadServer() else DownloadServer()
        return when (replies[path.first().toInt()]) {
          Reply.ACCEPT -> upgrade(listener).setHeader("Sec-WebSocket-Protocol", "net.measurementlab.ndt.v7")
          Reply.OTHER_PROTOCOL -> upgrade(listener)
          Reply.REFUSE -> MockResponse().setResponseCode(503)
          Reply.HANG -> MockResponse().setHeadersDelay(3, TimeUnit.SECONDS)
        }
      }
    }
    web.start()
  }

  val locateUrl = web.url("/locate").newBuilder().host("localhost").build().toString()

  fun client(): OkHttpClient {
    val trust = HandshakeCertificates.Builder().addTrustedCertificate(certificate.certificate).build()
    return OkHttpClient.Builder().sslSocketFactory(trust.sslSocketFactory(), trust.trustManager).build()
  }

  /** The requests for one kind of address: locate, download or upload. */
  fun requestsTo(name: String) = requests.filter { it.requestUrl!!.pathSegments.last() == name }

  private fun upgrade(listener: WebSocketListener) = MockResponse().withWebSocketUpgrade(listener)

  /** The Locate service copies the client_ parameters into the addresses and adds some of its own. */
  private fun servers(): String {
    val results = replies.indices.map { index ->
      val base = "wss://localhost:${web.port}/$index/ndt/v7"
      val query = "access_token=a.b-c_d&client_name=datarecycle&client_version=1.2.3&index=$index&locate_version=v2"
      """{"machine": "mlab$index", "urls": {"ws:///ndt/v7/download": "ws://localhost/x",
        "wss:///ndt/v7/download": "$base/download?$query", "wss:///ndt/v7/upload": "$base/upload?$query"}}"""
    }
    return """{"results": $results}"""
  }

  private fun waitForEnd(webSocket: WebSocket, ending: Ending, work: () -> Boolean) {
    val startedAt = System.nanoTime()
    while (ending == Ending.NEVER || System.nanoTime() - startedAt < runMillis * 1_000_000) if (!work()) return
    if (ending == Ending.DROP) accepted.last().close() else webSocket.close(1000, "Done sending")
  }

  private inner class DownloadServer : WebSocketListener() {
    override fun onOpen(webSocket: WebSocket, response: Response) {
      thread(isDaemon = true) {
        val message = ByteArray(1 shl 16).toByteString()
        waitForEnd(webSocket, downloadEnding) {
          Thread.sleep(downloadPauseMillis)
          if (webSocket.queueSize() > message.size) {
            Thread.sleep(1)
            true
          } else {
            webSocket.send(message).also { if (it) downloadSent.addAndGet(message.size.toLong()) }
          }
        }
      }
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
      clientIsGone = true
    }
  }

  private inner class UploadServer : WebSocketListener() {
    override fun onOpen(webSocket: WebSocket, response: Response) {
      thread(isDaemon = true) {
        waitForEnd(webSocket, uploadEnding) {
          Thread.sleep(50)
          webSocket.send("""{"TCPInfo": {"BytesReceived": ${uploadReceived.get()}}}""")
        }
      }
    }

    override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
      uploadSizes += bytes.size
      uploadReceived.addAndGet(bytes.size.toLong())
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
      clientIsGone = true
    }
  }

  override fun close() = web.shutdown()
}
