import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.MOBILE
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.WIFI
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.DeviceState
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus
import io.github.tiank003.datarecycle.burnengine.core.give.RestReason
import io.github.tiank003.datarecycle.burnengine.core.give.idleStatus
import io.github.tiank003.datarecycle.burnengine.core.give.mustStayAwake
import io.github.tiank003.datarecycle.burnengine.core.give.restReason
import kotlin.test.Test
import kotlin.test.assertEquals

class GiveRulesTest {
  private val relay = GiveOptions(
    Cause.RELAY, mobileBytes = 5_000, wifiBytes = 50_000, renewalDay = 1, onlyCharging = false, shelfBytes = 0,
  )
  private val fine = DeviceState(
    network = WIFI, vpn = false, roaming = false, metered = false, dataSaver = false, hot = false, batteryPercent = 80,
    charging = false, burning = false, restarted = false, relayBlocked = false, countsTraffic = true,
  )
  private val mobile = fine.copy(network = MOBILE)

  private fun reason(device: DeviceState, options: GiveOptions = relay, used: Long = 0) =
    restReason(device, options) { used }

  @Test
  fun `gives when nothing speaks against it`() {
    assertEquals(null, reason(fine))
    assertEquals(null, reason(mobile))
  }

  @Test
  fun `rests for every reason that applies to both networks`() {
    for (device in listOf(fine, mobile)) {
      assertEquals(RestReason.RESTARTED, reason(device.copy(restarted = true)))
      assertEquals(RestReason.BURNING, reason(device.copy(burning = true)))
      assertEquals(RestReason.COUNTRY, reason(device.copy(relayBlocked = true)))
      assertEquals(RestReason.VPN, reason(device.copy(vpn = true)))
      assertEquals(RestReason.TOO_HOT, reason(device.copy(hot = true)))
      assertEquals(RestReason.UNAVAILABLE, reason(device.copy(countsTraffic = false)))
    }
    assertEquals(RestReason.NO_NETWORK, reason(fine.copy(network = null)))
  }

  @Test
  fun `metered counts on Wi-Fi only, roaming and Data Saver on mobile data only`() {
    assertEquals(RestReason.METERED_WIFI, reason(fine.copy(metered = true)))
    assertEquals(null, reason(mobile.copy(metered = true)))
    assertEquals(RestReason.ROAMING, reason(mobile.copy(roaming = true)))
    assertEquals(null, reason(fine.copy(roaming = true)))
    assertEquals(RestReason.DATA_SAVER, reason(mobile.copy(dataSaver = true)))
    assertEquals(null, reason(fine.copy(dataSaver = true)))
  }

  @Test
  fun `the country only matters to the relay`() {
    val blocked = fine.copy(relayBlocked = true)
    assertEquals(null, reason(blocked, relay.copy(cause = Cause.SCIENCE)))
    assertEquals(null, reason(blocked, relay.copy(cause = Cause.LIBRARY)))
  }

  @Test
  fun `an allowance of zero is off, and one that is used up says so`() {
    assertEquals(RestReason.NETWORK_OFF, reason(fine, relay.copy(wifiBytes = 0)))
    assertEquals(null, reason(mobile, relay.copy(wifiBytes = 0)))
    assertEquals(null, reason(mobile, used = 4_999))
    assertEquals(RestReason.ALLOWANCE_USED, reason(mobile, used = 5_000))
    assertEquals(null, reason(fine, used = 5_000))
  }

  @Test
  fun `an allowance that is lowered below the use is used up`() {
    assertEquals(null, reason(mobile, used = 3_000))
    assertEquals(RestReason.ALLOWANCE_USED, reason(mobile, relay.copy(mobileBytes = 1_000), used = 3_000))
  }

  @Test
  fun `each network has its own allowance`() {
    val used = { network: NetworkKind -> if (network == MOBILE) 5_000L else 0L }
    assertEquals(RestReason.ALLOWANCE_USED, restReason(mobile, relay, used))
    assertEquals(null, restReason(fine, relay, used))
  }

  @Test
  fun `rests below 30 percent battery unless charging`() {
    assertEquals(null, reason(fine.copy(batteryPercent = 30)))
    assertEquals(RestReason.BATTERY_LOW, reason(fine.copy(batteryPercent = 29)))
    assertEquals(null, reason(fine.copy(batteryPercent = 5, charging = true)))
  }

  @Test
  fun `waits for the charger when the user wants that`() {
    val options = relay.copy(onlyCharging = true)
    assertEquals(RestReason.NOT_CHARGING, reason(fine, options))
    assertEquals(null, reason(fine.copy(charging = true), options))
  }

  @Test
  fun `names the first of several reasons, in the order of the list`() {
    // Everything that can be wrong at once, on each network, from the first reason to the last.
    var device = DeviceState(
      network = null, vpn = true, roaming = true, metered = true, dataSaver = true, hot = true, batteryPercent = 5,
      charging = false, burning = true, restarted = true, relayBlocked = true, countsTraffic = false,
    )
    var options = relay.copy(mobileBytes = 0, wifiBytes = 0, onlyCharging = true)
    val seen = mutableListOf<RestReason?>()
    fun next(change: () -> Unit) {
      seen += restReason(device, options) { 9_000_000 }
      change()
    }
    next { device = device.copy(countsTraffic = true) }
    next { device = device.copy(restarted = false) }
    next { device = device.copy(burning = false) }
    next { device = device.copy(relayBlocked = false) }
    next { device = device.copy(network = MOBILE) }
    next { device = device.copy(vpn = false) }
    next { device = device.copy(roaming = false, network = WIFI) }
    next { device = device.copy(metered = false, network = MOBILE) }
    next { device = device.copy(dataSaver = false) }
    next { options = options.copy(mobileBytes = 5_000) }
    next { options = options.copy(mobileBytes = 90_000_000) }
    next { device = device.copy(hot = false) }
    next { device = device.copy(batteryPercent = 80) }
    next { options = options.copy(onlyCharging = false) }
    next {}
    assertEquals(listOf(RestReason.UNAVAILABLE) + (RestReason.entries - RestReason.UNAVAILABLE) + null, seen)
  }

  @Test
  fun `the phone stays awake to help somebody, or to look for somebody while it charges`() {
    assertEquals(true, mustStayAwake(isRunning = true, helping = 1, charging = false))
    assertEquals(true, mustStayAwake(isRunning = true, helping = 0, charging = true))
    assertEquals(false, mustStayAwake(isRunning = true, helping = 0, charging = false))
    assertEquals(false, mustStayAwake(isRunning = false, helping = 0, charging = true))
  }

  @Test
  fun `without a session the status is ready or resting, with the use of this month`() {
    val used = { network: NetworkKind -> if (network == MOBILE) 1L else 2L }
    assertEquals(
      GiveStatus(GivePhase.READY, Cause.RELAY, network = WIFI, mobileUsed = 1, wifiUsed = 2),
      idleStatus(relay, fine, used, nextTestAt = null),
    )
    assertEquals(
      GiveStatus(GivePhase.RESTING, Cause.RELAY, RestReason.VPN, WIFI, mobileUsed = 1, wifiUsed = 2),
      idleStatus(relay, fine.copy(vpn = true), used, nextTestAt = null),
    )
  }

  @Test
  fun `science rests while there is not enough left for a test`() {
    val science = relay.copy(cause = Cause.SCIENCE, wifiBytes = 1_000_000_000)
    fun status(used: Long) = idleStatus(science, fine, { used }, nextTestAt = 123)
    assertEquals(GivePhase.READY to 123L, status(650_000_000).let { it.phase to it.nextTestAt })
    assertEquals(RestReason.ALLOWANCE_USED to 123L, status(650_000_001).let { it.reason to it.nextTestAt })
    assertEquals(null, idleStatus(science.copy(cause = Cause.LIBRARY), fine, { 650_000_001 }, null).reason)
  }
}
