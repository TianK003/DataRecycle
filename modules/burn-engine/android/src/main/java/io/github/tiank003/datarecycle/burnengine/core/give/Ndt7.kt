package io.github.tiank003.datarecycle.burnengine.core.give

import java.io.IOException
import java.util.concurrent.atomic.AtomicLong
import kotlin.random.Random
import okhttp3.Call
import okhttp3.Callback
import okhttp3.ConnectionPool
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONException
import org.json.JSONObject

/** Why there was no test. */
enum class Skip {
  /** M-Lab has no server free for us. */
  NO_CAPACITY,
  /** Too many tests from this address. */
  RATE_LIMITED,
  NO_NETWORK,
  /** M-Lab answered with something else than a list of servers. */
  LOCATE_FAILED,
  /** No server on the list accepted the test in time. */
  NO_SERVER,
  STOPPED,
}

enum class End {
  /** The normal end. The server decides how long a test takes. */
  SERVER_CLOSED,
  CONNECTION_LOST,
  /** The server did not end the test. */
  TIME_LIMIT,
  /** An upload used up what it was allowed to send. */
  ALLOWANCE,
  STOPPED,
}

/** One half of a test. For an upload, [bytes] includes what the phone has not sent out yet. */
data class Measured(val bytes: Long, val nanos: Long, val end: End) {
  val bytesPerSecond get() = (bytes * 1e9 / maxOf(nanos, 1)).toLong()
}

data class Ndt7Result(val skip: Skip? = null, val download: Measured? = null, val upload: Measured? = null) {
  val isComplete get() = listOf(download, upload).all { it != null && it.end == End.SERVER_CLOSED && it.bytes > 0 }
}

/**
 * Runs an M-Lab ndt7 speed test: a download and then an upload, of about 10 seconds each. M-Lab publishes what its server
 * measured. See https://github.com/m-lab/ndt-server/blob/main/spec/ndt7-protocol.md
 */
class Ndt7(
  client: OkHttpClient,
  private val appVersion: String,
  private val locateUrl: String = "https://locate.measurementlab.net/v2/nearest/ndt/ndt7",
  private val nanoTime: () -> Long = System::nanoTime,
) {
  // Its own connections, so that all of them can be closed after a test.
  private val client = client.newBuilder().retryOnConnectionFailure(false).connectionPool(ConnectionPool()).build()

  /**
   * Blocks until the test is over, for 30 seconds at most. Once [shouldStop] says yes, it must keep saying so.
   * [uploadLimit] hears how the download went and returns how many bytes the upload may send. With 0, there is none.
   */
  fun run(shouldStop: () -> Boolean, uploadLimit: (Measured) -> Long = { Long.MAX_VALUE }): Ndt7Result = try {
    val lastStart = nanoTime() + TOTAL_NANOS - HALF_NANOS
    test(locate(shouldStop), lastStart, shouldStop, uploadLimit)
  } catch (e: Skipped) {
    Ndt7Result(e.skip)
  } finally {
    client.connectionPool.evictAll()
  }

  private fun test(
    servers: List<Server>, lastStart: Long, shouldStop: () -> Boolean, uploadLimit: (Measured) -> Long,
  ): Ndt7Result {
    for (server in servers) {
      val download = measure(server.download, uploadLimit = null, lastStart, shouldStop) ?: continue
      // The protocol asks to go on after a lost connection. M-Lab stores the halves separately.
      val limit = uploadLimit(download)
      val upload = if (limit > 0) measure(server.upload, limit, lastStart, shouldStop) else null
      return Ndt7Result(null, download, upload)
    }
    return Ndt7Result(if (shouldStop()) Skip.STOPPED else Skip.NO_SERVER)
  }

  private class Server(val download: HttpUrl, val upload: HttpUrl)
  private class Skipped(val skip: Skip) : Exception()

  /** Asks M-Lab for servers nearby. Their addresses only work for one minute. */
  private fun locate(shouldStop: () -> Boolean): List<Server> {
    val url = locateUrl.toHttpUrl().newBuilder()
      .addQueryParameter("client_name", "datarecycle")
      .addQueryParameter("client_version", appVersion)
      .build()
    val answer = Answer()
    val call = client.newCall(request(url).build())
    call.enqueue(answer)
    val limit = nanoTime() + LOCATE_NANOS
    while (!answer.isDone) {
      if (shouldStop() || nanoTime() > limit) {
        call.cancel()
        throw Skipped(if (shouldStop()) Skip.STOPPED else Skip.NO_NETWORK)
      }
      Thread.sleep(PAUSE_MILLIS)
    }
    when (answer.code) {
      200 -> return parse(answer.body).ifEmpty { throw Skipped(Skip.NO_CAPACITY) }
      204 -> throw Skipped(Skip.NO_CAPACITY)
      429 -> throw Skipped(Skip.RATE_LIMITED)
      null -> throw Skipped(Skip.NO_NETWORK)
      else -> throw Skipped(Skip.LOCATE_FAILED)
    }
  }

  private fun parse(body: String): List<Server> = try {
    val results = JSONObject(body).optJSONArray("results")
    List(results?.length() ?: 0) { index ->
      val urls = results!!.getJSONObject(index).getJSONObject("urls")
      Server(capped(address(urls.getString("wss:///ndt/v7/download"))), address(urls.getString("wss:///ndt/v7/upload")))
    }
  } catch (e: JSONException) {
    throw Skipped(Skip.LOCATE_FAILED)
  } catch (e: IllegalArgumentException) {
    throw Skipped(Skip.LOCATE_FAILED)
  }

  /** HttpUrl does not know wss. OkHttp uses https for it anyway. */
  private fun address(url: String): HttpUrl {
    require(url.startsWith("wss://")) { "Not an encrypted address" }
    return ("https://" + url.removePrefix("wss://")).toHttpUrl()
  }

  /**
   * Asks the server to end the download after 250 MB, the only limit it knows. Uploads have none. It is not sent to the
   * Locate service, because that leaves it out of every tenth test.
   */
  private fun capped(url: HttpUrl) = url.newBuilder().setQueryParameter("early_exit", "250").build()

  private fun request(url: HttpUrl) = Request.Builder().url(url).header("User-Agent", "DataRecycle/$appVersion")

  /**
   * Runs one half, or returns null if it did not begin before [lastStart] or the server refused. Without an [uploadLimit]
   * it is the download.
   */
  private fun measure(url: HttpUrl, uploadLimit: Long?, lastStart: Long, shouldStop: () -> Boolean): Measured? {
    if (shouldStop() || nanoTime() > lastStart) return null
    val upload = uploadLimit != null
    val messages = if (upload) messages() else emptyList()
    val connection = Connection(upload)
    val socket = client.newWebSocket(request(url).header("Sec-WebSocket-Protocol", PROTOCOL).build(), connection)
    try {
      val limit = minOf(nanoTime() + CONNECT_NANOS, lastStart)
      while (connection.openedAt == null) {
        if (connection.end != null || shouldStop() || nanoTime() > limit) return null
        Thread.sleep(1)
      }
      val end = if (uploadLimit == null) receive(connection, shouldStop)
      else send(socket, connection, messages, uploadLimit, shouldStop)
      return Measured(connection.bytes.get(), connection.lastAt - connection.openedAt!!, end)
    } finally {
      // Does nothing after a normal end. Otherwise it drops the connection at once.
      socket.cancel()
    }
  }

  private fun receive(connection: Connection, shouldStop: () -> Boolean): End {
    while (true) {
      endOf(connection, shouldStop)?.let { return it }
      Thread.sleep(PAUSE_MILLIS)
    }
  }

  /** Sends ever larger messages, as fast as the connection takes them. */
  private fun send(
    socket: WebSocket, connection: Connection, messages: List<ByteString>, limit: Long, shouldStop: () -> Boolean,
  ): End {
    var size = 0
    var queued = 0L
    while (true) {
      val end = endOf(connection, shouldStop)
      // Counted after looking for the end, or the last messages would be missed.
      val sent = queued - socket.queueSize()
      if (sent > connection.bytes.get()) connection.moved(sent)
      if (end != null) return end
      val message = messages[size]
      when {
        // Two messages keep the connection busy. More would only cost data once the server has finished.
        connection.closingAt != null || socket.queueSize() > message.size -> Thread.sleep(1)
        queued + message.size > limit -> return End.ALLOWANCE
        socket.send(message) -> {
          queued += message.size
          if (size < messages.lastIndex && message.size <= queued / 16) size++
        }
        else -> Thread.sleep(1)
      }
    }
  }

  /** Why this half is over, or null while it runs. */
  private fun endOf(connection: Connection, shouldStop: () -> Boolean): End? {
    val closingAt = connection.closingAt
    return when {
      connection.end != null -> connection.end
      shouldStop() -> End.STOPPED
      // Our goodbye waits behind the data still queued. On a slow uplink that takes long and measures nothing.
      closingAt != null && nanoTime() - closingAt > GOODBYE_NANOS -> End.SERVER_CLOSED
      nanoTime() - connection.openedAt!! > HALF_NANOS -> End.TIME_LIMIT
      else -> null
    }
  }

  /** Random data of 8 KB, 16 KB and so on up to 1 MB. Each is sent many times, so this is all the memory it takes. */
  private fun messages(): List<ByteString> {
    val data = Random.nextBytes(LARGEST_MESSAGE)
    return generateSequence(SMALLEST_MESSAGE) { it * 2 }.takeWhile { it <= LARGEST_MESSAGE }
      .map { data.toByteString(0, it) }.toList()
  }

  private class Answer : Callback {
    @Volatile var isDone = false
    var code: Int? = null
    var body = ""

    override fun onFailure(call: Call, e: IOException) {
      isDone = true
    }

    override fun onResponse(call: Call, response: Response) {
      try {
        response.use {
          body = it.peekBody(LARGEST_ANSWER).string()
          code = it.code
        }
      } catch (e: IOException) {
        // No code means no network.
      }
      isDone = true
    }
  }

  /** What OkHttp reports about one connection, from its own threads. */
  private inner class Connection(private val upload: Boolean) : WebSocketListener() {
    val bytes = AtomicLong()
    @Volatile var openedAt: Long? = null
    @Volatile var lastAt = 0L
    /** When the server said goodbye. */
    @Volatile var closingAt: Long? = null
    @Volatile var end: End? = null

    fun moved(total: Long) {
      bytes.set(total)
      lastAt = nanoTime()
    }

    override fun onOpen(webSocket: WebSocket, response: Response) {
      if (response.header("Sec-WebSocket-Protocol") != PROTOCOL) {
        end = End.CONNECTION_LOST
        return
      }
      lastAt = nanoTime()
      openedAt = lastAt
    }

    override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
      // The protocol says to hang up when a server sends data during an upload.
      if (upload) end = End.CONNECTION_LOST else moved(this.bytes.get() + bytes.size)
    }

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      closingAt = nanoTime()
      webSocket.close(1000, null)
    }

    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = finish(End.SERVER_CLOSED)

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) =
      finish(if (closingAt != null) End.SERVER_CLOSED else End.CONNECTION_LOST)

    private fun finish(how: End) {
      if (end == null) end = how
    }
  }

  private companion object {
    const val PROTOCOL = "net.measurementlab.ndt.v7"
    const val SMALLEST_MESSAGE = 1 shl 13
    const val LARGEST_MESSAGE = 1 shl 20
    const val LARGEST_ANSWER = 1L shl 19
    const val PAUSE_MILLIS = 20L
    /** A Burn run may be waiting for the whole test. */
    const val TOTAL_NANOS = 30_000_000_000
    /** Servers end each half after 10 seconds. The protocol allows to hang up after 13. */
    const val HALF_NANOS = 13_000_000_000
    const val LOCATE_NANOS = 10_000_000_000
    const val CONNECT_NANOS = 5_000_000_000
    const val GOODBYE_NANOS = 1_000_000_000
  }
}
