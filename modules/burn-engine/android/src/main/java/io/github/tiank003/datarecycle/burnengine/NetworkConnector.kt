package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import io.github.tiank003.datarecycle.burnengine.core.Connector
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import java.io.Closeable
import java.net.HttpURLConnection
import java.net.URL

/**
 * Opens connections over the chosen network only, even while the phone itself uses another one. Never over mobile data
 * while roaming, and never over Wi-Fi that Android knows to be metered, such as most phone hotspots.
 */
class NetworkConnector(context: Context, val kind: NetworkKind) : Connector, Closeable {
  private val manager = context.getSystemService(ConnectivityManager::class.java)!!

  @Volatile private var usable: Network? = null

  private val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
      // These can change while connected, and NOT_ROAMING cannot be part of the request, so they are checked here.
      val free = when (kind) {
        NetworkKind.MOBILE ->
          !KNOWS_ROAMING || capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING)
        NetworkKind.WIFI -> capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
      }
      // Android only reports the network it picked, so an earlier one is out of date even if this one may not be used.
      usable = if (free) network else null
    }

    override fun onLost(network: Network) {
      if (usable == network) usable = null
    }
  }

  init {
    val transport = when (kind) {
      NetworkKind.MOBILE -> NetworkCapabilities.TRANSPORT_CELLULAR
      NetworkKind.WIFI -> NetworkCapabilities.TRANSPORT_WIFI
    }
    val request = NetworkRequest.Builder()
      .addTransportType(transport)
      .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      .build()
    manager.requestNetwork(request, callback)
  }

  val isAvailable: Boolean get() = freeNetwork() != null

  override fun open(url: URL): HttpURLConnection? = freeNetwork()?.openConnection(url) as HttpURLConnection?

  override fun close() = manager.unregisterNetworkCallback(callback)

  private fun freeNetwork(): Network? =
    usable?.takeIf { kind == NetworkKind.WIFI || KNOWS_ROAMING || !isRoaming(it) }

  /** For Android 8, which may not call back when roaming starts. Not knowing counts as roaming. */
  @Suppress("DEPRECATION")
  private fun isRoaming(network: Network) = manager.getNetworkInfo(network)?.isRoaming ?: true

  private companion object {
    /** Before Android 9, the number behind NOT_ROAMING meant something else, which is always present. */
    val KNOWS_ROAMING = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
  }
}
