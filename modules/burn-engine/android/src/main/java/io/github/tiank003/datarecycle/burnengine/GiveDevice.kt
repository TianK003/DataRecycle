package io.github.tiank003.datarecycle.burnengine

import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.telephony.TelephonyManager
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.DeviceState
import io.github.tiank003.datarecycle.burnengine.core.give.RelayCountry
import io.github.tiank003.datarecycle.burnengine.core.give.relayCountry
import java.io.Closeable

/**
 * Knows what the phone is doing, as far as it matters to giving. It only looks at the network that the phone uses
 * anyway. Requesting one, as [NetworkConnector] does, would keep mobile data awake for days.
 */
class GiveDevice(private val context: Context) : Closeable {
  private val connectivity = context.getSystemService(ConnectivityManager::class.java)!!
  private val power = context.getSystemService(PowerManager::class.java)!!
  private val store = GiveStore(context)

  private data class Online(
    val network: Network,
    /** null for anything but mobile data and Wi-Fi, such as a cable. There is no allowance for those. */
    val kind: NetworkKind?,
    val vpn: Boolean,
    /** null on Android 8, which does not tell. */
    val roaming: Boolean?,
    val metered: Boolean,
  )

  /** Plugged in counts as charging, because Android's own answer can come minutes later. */
  private data class Battery(val percent: Int, val charging: Boolean)

  @Volatile private var online = connectivity.activeNetwork?.let { network ->
    connectivity.getNetworkCapabilities(network)?.let { describe(network, it) }
  }
  @Volatile private var battery = describe(context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)))

  private var onChange: () -> Unit = {}
  private var onOtherNetwork: () -> Unit = {}

  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
      // Called for every change of signal strength as well, which must not wake anybody.
      val new = describe(network, capabilities)
      val old = online
      if (new == old) return
      online = new
      if (new.network == old?.network) onChange() else onOtherNetwork()
    }

    override fun onLost(network: Network) {
      if (online?.network != network) return
      online = null
      onChange()
    }
  }

  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action != ConnectivityManager.ACTION_RESTRICT_BACKGROUND_CHANGED) {
        val new = when (intent.action) {
          Intent.ACTION_POWER_CONNECTED -> battery.copy(charging = true)
          Intent.ACTION_POWER_DISCONNECTED -> battery.copy(charging = false)
          else -> describe(intent)
        }
        if (new == battery) return
        battery = new
      }
      onChange()
    }
  }
  private var watching = false

  fun state(): DeviceState {
    val online = online
    val battery = battery
    return DeviceState(
      network = online?.kind,
      vpn = online?.vpn ?: false,
      roaming = online != null && online.kind == NetworkKind.MOBILE && (online.roaming ?: isRoaming(online.network)),
      metered = online?.metered ?: false,
      dataSaver =
        connectivity.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED,
      hot = DevicePermit.isTooHot(power),
      batteryPercent = battery.percent,
      charging = battery.charging,
      burning = GiveController.isBurning,
      restarted = store.needsUser,
      relayBlocked = relayCountry(countries(context)) == RelayCountry.OFF,
      countsTraffic = BurnController.appTraffic() != null,
    )
  }

  /**
   * Calls back from now on until [close], from any thread. Heat is the only thing that has to be asked for. Do not call
   * [state] from within a callback, because Android's other answers about networks can be out of date there.
   */
  fun watch(onChange: () -> Unit, onOtherNetwork: () -> Unit) {
    this.onChange = onChange
    this.onOtherNetwork = onOtherNetwork
    watching = true
    connectivity.registerDefaultNetworkCallback(networkCallback)
    val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
    // Unlike the battery level, these two also reach an app that is not active. A phone kept awake depends on them.
    filter.addAction(Intent.ACTION_POWER_CONNECTED)
    filter.addAction(Intent.ACTION_POWER_DISCONNECTED)
    filter.addAction(ConnectivityManager.ACTION_RESTRICT_BACKGROUND_CHANGED)
    context.registerReceiver(receiver, filter)
  }

  override fun close() {
    if (!watching) return
    watching = false
    connectivity.unregisterNetworkCallback(networkCallback)
    context.unregisterReceiver(receiver)
  }

  private fun describe(network: Network, capabilities: NetworkCapabilities) = Online(
    network,
    kind = when {
      capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> NetworkKind.WIFI
      capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkKind.MOBILE
      else -> null
    },
    vpn = capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN),
    roaming = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) null
    else !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING),
    metered = !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
  )

  /** A phone that does not say how full its battery is must not rest forever, so that counts as full. */
  private fun describe(intent: Intent?): Battery {
    val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
    val plugged = intent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
    return Battery(if (level >= 0 && scale > 0) level * 100 / scale else 100, plugged != 0)
  }

  /** Not knowing counts as roaming, as in [NetworkConnector]. */
  @Suppress("DEPRECATION")
  private fun isRoaming(network: Network) = connectivity.getNetworkInfo(network)?.isRoaming ?: true

  companion object {
    /** The countries of the SIM and the mobile network, such as "si". Empty when the phone does not know. */
    fun countries(context: Context): Set<String> {
      val telephony = context.getSystemService(TelephonyManager::class.java) ?: return emptySet()
      return listOf(country { telephony.simCountryIso }, country { telephony.networkCountryIso })
        .filter { it.isNotEmpty() }.toSet()
    }

    /** Newer Android versions throw on a device without mobile data, such as most tablets. */
    private fun country(look: () -> String?): String = try {
      look().orEmpty()
    } catch (e: UnsupportedOperationException) {
      ""
    }

    fun isBatteryExempt(context: Context) =
      context.getSystemService(PowerManager::class.java)!!.isIgnoringBatteryOptimizations(context.packageName)

    /** Opens Android's question, or the list of apps on phones that do not have the question. */
    fun askBatteryExemption(context: Context) {
      val question = Intent(
        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.fromParts("package", context.packageName, null),
      )
      for (intent in listOf(question, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))) {
        try {
          context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          return
        } catch (e: ActivityNotFoundException) {
          // Try the next one.
        }
      }
    }
  }
}
