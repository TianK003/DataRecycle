package io.github.tiank003.datarecycle.burnengine.core

import java.util.concurrent.atomic.AtomicReference

/** Response header a server must send to opt in to being used as a data source. */
const val SOURCE_HEADER = "X-DataRecycle-Source"

/** Which network a run uses. It never uses the other one. */
enum class NetworkKind(val id: String, /** Why a run waits without it. */ val missing: Reason) {
  MOBILE("mobile", Reason.NO_MOBILE_DATA),
  WIFI("wifi", Reason.NO_WIFI);

  companion object {
    fun of(id: String): NetworkKind = requireNotNull(entries.find { it.id == id }) { "Unknown network: $id" }
  }
}

data class BurnConfig(
  val sourceUrl: String,
  val targetBytes: Long,
  /** null means no speed limit. */
  val maxBytesPerSecond: Long?,
  val connections: Int,
  /** Bytes already used towards the target: a speed test, or a run being resumed. */
  val initialBytes: Long = 0,
  val network: NetworkKind = NetworkKind.MOBILE,
) {
  init {
    require(sourceUrl.startsWith("https://")) { "The source link must start with https://" }
    require(targetBytes > 0) { "The target must be more than 0 bytes" }
    require(maxBytesPerSecond == null || maxBytesPerSecond > 0) { "The speed limit must be more than 0" }
    require(connections in 1..MAX_CONNECTIONS) { "Connections must be between 1 and $MAX_CONNECTIONS" }
    require(initialBytes >= 0) { "Bytes already used cannot be negative" }
  }

  companion object {
    const val MAX_CONNECTIONS = 8
  }
}

enum class Phase(val id: String) {
  IDLE("idle"),
  RUNNING("running"),
  WAITING("waiting"),
  DONE("done"),
  STOPPED("stopped"),
  FAILED("failed");

  val isFinal: Boolean get() = this == DONE || this == STOPPED || this == FAILED
}

enum class Reason(val id: String) {
  NO_MOBILE_DATA("no_mobile_data"),
  NO_WIFI("no_wifi"),
  TOO_HOT("too_hot"),
  BATTERY_LOW("battery_low"),
  NOT_A_SOURCE("not_a_source"),
  SOURCE_REJECTED("source_rejected"),
  SOURCE_UNREACHABLE("source_unreachable"),
  STOPPED_BY_USER("stopped_by_user"),
  STOPPED_BY_SYSTEM("stopped_by_system");

  /** The reason to give once the run no longer waits. What it waited for then says nothing about why it stopped. */
  fun onceStopped(): Reason =
    if (this == NO_MOBILE_DATA || this == NO_WIFI || this == TOO_HOT) STOPPED_BY_SYSTEM else this
}

/**
 * How a run ended. It exists before the engine does, so a stop is never lost. The first end wins.
 * [Phase.WAITING] means that this engine ended, but that the run will be started again by itself.
 */
class RunEnd {
  private val value = AtomicReference<Pair<Phase, Reason?>?>(null)

  val isSet: Boolean get() = value.get() != null

  fun get(): Pair<Phase, Reason?>? = value.get()

  fun set(phase: Phase, reason: Reason?) {
    value.compareAndSet(null, phase to reason)
  }
}

data class BurnStatus(
  val phase: Phase,
  val usedBytes: Long,
  val targetBytes: Long,
  val bytesPerSecond: Long,
  val reason: Reason? = null,
  val network: NetworkKind = NetworkKind.MOBILE,
) {
  /** What the notification pictures. */
  val scene: Any get() = phase to reason

  companion object {
    val IDLE = BurnStatus(Phase.IDLE, 0, 0, 0)
  }
}

/** What the device allows right now. */
sealed interface Permit {
  data object Go : Permit
  data class Wait(val reason: Reason) : Permit
  data class Stop(val reason: Reason) : Permit
}
