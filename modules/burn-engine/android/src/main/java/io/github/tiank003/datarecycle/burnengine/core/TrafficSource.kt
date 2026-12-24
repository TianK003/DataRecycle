package io.github.tiank003.datarecycle.burnengine.core

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/** Opens a connection over the chosen network, or returns null when it is not available. */
fun interface Connector {
  fun open(url: URL): HttpURLConnection?
}

/** The source cannot be used at all, so retrying will not help. */
class SourceRefusedException(val reason: Reason) : Exception(reason.id)

class NoNetworkException : IOException("The chosen network is not available")

/** Something that uses up data. Give mode can add relay sources behind this interface. */
fun interface TrafficSource {
  /** Moves one batch of data, calling [onBytes] as it goes, until finished or [shouldStop]. */
  @Throws(IOException::class, SourceRefusedException::class)
  fun transfer(shouldStop: () -> Boolean, onBytes: (Int) -> Unit)

  /** Called when the run ends, to make transfers that are still waiting for data return. Optional. */
  fun cancel() {}
}

/** Downloads the source link once and throws the data away. */
class DownloadSource(
  private val url: URL,
  private val connector: Connector,
) : TrafficSource {
  private val connections = ConcurrentHashMap.newKeySet<HttpURLConnection>()

  override fun transfer(shouldStop: () -> Boolean, onBytes: (Int) -> Unit) {
    val connection = connector.open(url) ?: throw NoNetworkException()
    connections.add(connection)
    try {
      if (shouldStop()) return
      connection.connectTimeout = 15_000
      connection.readTimeout = 15_000
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.setRequestProperty("Accept-Encoding", "identity")
      val code = connection.responseCode
      if (code == 429 || code >= 500) throw IOException("Source is busy: HTTP $code")
      if (code != 200) throw SourceRefusedException(Reason.SOURCE_REJECTED)
      if (connection.getHeaderField(SOURCE_HEADER) != "1") throw SourceRefusedException(Reason.NOT_A_SOURCE)
      connection.inputStream.use { input ->
        val buffer = ByteArray(64 * 1024)
        while (!shouldStop()) {
          val read = input.read(buffer)
          if (read < 0) break
          onBytes(read)
        }
      }
    } finally {
      connections.remove(connection)
      connection.disconnect()
    }
  }

  override fun cancel() = connections.forEach { it.disconnect() }
}
