package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import io.github.tiank003.datarecycle.burnengine.core.Connector
import java.io.Closeable
import java.net.HttpURLConnection
import java.net.URL

/** Opens connections over mobile data only, even while Wi-Fi is connected. Never while roaming. */
class CellularConnector(context: Context) : Connector, Closeable {
  private val manager = context.getSystemService(ConnectivityManager::class.java)!!

  @Volatile private var usable: Network? = null

  private val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
      // NOT_ROAMING cannot be part of the request itself, so it is checked here.
      val home = !KNOWS_ROAMING || capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING)
      if (home) usable = network else if (usable == network) usable = null
    }

    override fun onLost(network: Network) {
      if (usable == network) usable = null
    }
  }

  init {
    val request = NetworkRequest.Builder()
      .addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR)
      .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      .build()
    manager.requestNetwork(request, callback)
  }

  val isAvailable: Boolean get() = homeNetwork() != null

  override fun open(url: URL): HttpURLConnection? = homeNetwork()?.openConnection(url) as HttpURLConnection?

  override fun close() = manager.unregisterNetworkCallback(callback)

  private fun homeNetwork(): Network? = usable?.takeIf { KNOWS_ROAMING || !isRoaming(it) }

  /** For Android 8, which may not call back when roaming starts. Not knowing counts as roaming. */
  @Suppress("DEPRECATION")
  private fun isRoaming(network: Network) = manager.getNetworkInfo(network)?.isRoaming ?: true

  private companion object {
    /** Before Android 9, the number behind NOT_ROAMING meant something else, which is always present. */
    val KNOWS_ROAMING = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
  }
}
