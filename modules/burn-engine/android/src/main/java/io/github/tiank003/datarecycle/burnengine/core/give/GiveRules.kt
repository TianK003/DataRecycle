package io.github.tiank003.datarecycle.burnengine.core.give

import io.github.tiank003.datarecycle.burnengine.core.NetworkKind

/** Below this, Loop rests unless the phone is charging. */
const val MIN_GIVE_BATTERY_PERCENT = 30

/** A science test starts only with this much of the allowance left, because it must not be cut short. */
const val MIN_TEST_BYTES = 350_000_000L

/** What the phone is doing right now, as far as it matters to giving. */
data class DeviceState(
  /** The network that the phone uses, or null without mobile data and Wi-Fi. */
  val network: NetworkKind?,
  val vpn: Boolean,
  val roaming: Boolean,
  val metered: Boolean,
  val dataSaver: Boolean,
  val hot: Boolean,
  val batteryPercent: Int,
  val charging: Boolean,
  /** A Burn run or a speed test is active. */
  val burning: Boolean,
  /** The phone restarted, and the user has not carried on yet. */
  val restarted: Boolean,
  val relayBlocked: Boolean,
  /** Android counts the app's data. Without that, an allowance cannot be kept. */
  val countsTraffic: Boolean,
)

/** This month's allowance for a network. 0 means off. */
fun GiveOptions.allowance(network: NetworkKind): Long =
  if (network == NetworkKind.MOBILE) mobileBytes else wifiBytes

/** Why Loop has to rest, or null when it may give. With several reasons, the first in the order of [RestReason] counts. */
fun restReason(device: DeviceState, options: GiveOptions, used: (NetworkKind) -> Long): RestReason? {
  val network = device.network
  val mobile = network == NetworkKind.MOBILE
  return when {
    !device.countsTraffic -> RestReason.UNAVAILABLE
    device.restarted -> RestReason.RESTARTED
    device.burning -> RestReason.BURNING
    device.relayBlocked && options.cause == Cause.RELAY -> RestReason.COUNTRY
    network == null -> RestReason.NO_NETWORK
    device.vpn -> RestReason.VPN
    device.roaming && mobile -> RestReason.ROAMING
    device.metered && !mobile -> RestReason.METERED_WIFI
    device.dataSaver && mobile -> RestReason.DATA_SAVER
    options.allowance(network) == 0L -> RestReason.NETWORK_OFF
    used(network) >= options.allowance(network) -> RestReason.ALLOWANCE_USED
    device.hot -> RestReason.TOO_HOT
    device.batteryPercent < MIN_GIVE_BATTERY_PERCENT && !device.charging -> RestReason.BATTERY_LOW
    options.onlyCharging && !device.charging -> RestReason.NOT_CHARGING
    else -> null
  }
}

/**
 * Whether the phone may not sleep. A sleeping phone also stops asking for people to help, so with a charger it stays awake
 * for that. On battery it only does so for somebody who is being helped.
 */
fun mustStayAwake(isRunning: Boolean, helping: Int, charging: Boolean): Boolean = isRunning && (helping > 0 || charging)

/** The status while no session is active: between two science tests, or before the service has started. */
fun idleStatus(
  options: GiveOptions, device: DeviceState, used: (NetworkKind) -> Long, nextTestAt: Long?,
): GiveStatus {
  // Science rests as soon as the next test no longer fits, not only once everything is used up.
  val reserved = if (options.cause == Cause.SCIENCE) MIN_TEST_BYTES - 1 else 0
  val reason = restReason(device, options) { used(it) + reserved }
  return GiveStatus(
    phase = if (reason == null) GivePhase.READY else GivePhase.RESTING,
    cause = options.cause,
    reason = reason,
    network = device.network,
    mobileUsed = used(NetworkKind.MOBILE),
    wifiUsed = used(NetworkKind.WIFI),
    nextTestAt = nextTestAt,
  )
}
