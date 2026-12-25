package io.github.tiank003.datarecycle.burnengine.core.give

import io.github.tiank003.datarecycle.burnengine.core.NetworkKind

/** What data is given to. One cause is active at a time. */
enum class Cause(val id: String) {
  RELAY("relay"),
  SCIENCE("science"),
  LIBRARY("library");

  companion object {
    fun of(id: String): Cause = requireNotNull(entries.find { it.id == id }) { "Unknown cause: $id" }
  }
}

enum class GivePhase(val id: String) {
  OFF("off"),
  GIVING("giving"),
  /** On, but nobody needs help right now. */
  READY("ready"),
  /** On, but not allowed to give. Carries on by itself, except after a phone restart. */
  RESTING("resting"),
}

enum class RestReason(val id: String) {
  RESTARTED("restarted"),
  BURNING("burning"),
  COUNTRY("country"),
  NO_NETWORK("no_network"),
  VPN("vpn"),
  ROAMING("roaming"),
  METERED_WIFI("metered_wifi"),
  DATA_SAVER("data_saver"),
  /** The allowance for the network in use is off. */
  NETWORK_OFF("network_off"),
  ALLOWANCE_USED("allowance_used"),
  TOO_HOT("too_hot"),
  BATTERY_LOW("battery_low"),
  NOT_CHARGING("not_charging"),
  /** The project cannot be reached, or Android does not count the app's data. */
  UNAVAILABLE("unavailable"),
}

data class GiveOptions(
  val cause: Cause,
  /** Allowance a month. 0 means off. */
  val mobileBytes: Long,
  val wifiBytes: Long,
  /** The day of the month on which the allowances start again. */
  val renewalDay: Int,
  val onlyCharging: Boolean,
  /** Storage that the library may use. */
  val shelfBytes: Long,
) {
  init {
    require(mobileBytes >= 0 && wifiBytes >= 0) { "An allowance cannot be negative" }
    require(renewalDay in 1..31) { "The renewal day must be between 1 and 31" }
    require(shelfBytes >= 0) { "The shelf cannot be negative" }
  }
}

data class GiveStatus(
  val phase: GivePhase,
  val cause: Cause? = null,
  val reason: RestReason? = null,
  /** The network that the phone is using. */
  val network: NetworkKind? = null,
  val bytesPerSecond: Long = 0,
  /** Given this month. */
  val mobileUsed: Long = 0,
  val wifiUsed: Long = 0,
  val helpingNow: Int = 0,
  /** When the next science test is due, in milliseconds since 1970. */
  val nextTestAt: Long? = null,
)

/** Everything ever given. */
data class GiveStats(
  val mobileBytes: Long = 0,
  val wifiBytes: Long = 0,
  val peopleHelped: Long = 0,
  val testsDone: Long = 0,
  val libraryDownloaded: Long = 0,
  val libraryUploaded: Long = 0,
)

/** Moves data for one cause. Used once: start, then stop. The session makes a new one each time. */
interface GiveCause {
  /**
   * False for work that is worthless or harmful when cut short, and that ends by itself within half a minute. It then
   * finishes even when the allowance runs out or a Burn run waits, and only the user, a lost network or Android cut it.
   */
  val canBeCut: Boolean get() = true

  /**
   * Must return quickly, because it runs on the thread that checks the rules and counts the data. Anything slow, such as
   * connecting, belongs on a thread of the cause.
   */
  fun start(network: NetworkKind, listener: CauseListener)

  /** Returns once no more data moves. */
  fun stop()
}

/** Causes may call these from any thread. */
interface CauseListener {
  /** How many are being helped. None means that the cause is ready and waiting. */
  fun helpingNow(count: Int)

  /** People or tests to add to the statistics. */
  fun helped(count: Int)

  /** Library only: bytes since the last call. */
  fun shared(downloaded: Long, uploaded: Long)

  /** The project cannot be reached. The session stops this cause and tries again later. */
  fun unavailable()
}
