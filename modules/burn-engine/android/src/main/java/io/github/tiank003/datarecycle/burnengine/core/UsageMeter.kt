package io.github.tiank003.datarecycle.burnengine.core

import java.util.concurrent.atomic.AtomicLong

/**
 * Counts data used. The system counter includes protocol overhead, so it is closer to what the
 * carrier bills, but it can lag or be unsupported. The larger of the two counts wins.
 */
class UsageMeter(
  private val initialBytes: Long,
  private val systemCounter: () -> Long?,
) {
  private val payload = AtomicLong()
  private val systemStart = systemCounter()

  @Volatile private var systemDelta = 0L

  fun add(bytes: Int) {
    payload.addAndGet(bytes.toLong())
  }

  /** Bytes read by this run only. Steadier than [total], so use it for measuring speed. */
  fun payloadBytes(): Long = payload.get()

  /** Asks the system for its count, which is slow. Use [quickTotal] on every read. */
  fun total(): Long {
    val now = systemCounter()
    if (systemStart != null && now != null) systemDelta = now - systemStart
    return quickTotal()
  }

  /** Like [total], but with the system count from the last call to [total]. */
  fun quickTotal(): Long = initialBytes + maxOf(payload.get(), systemDelta)
}
