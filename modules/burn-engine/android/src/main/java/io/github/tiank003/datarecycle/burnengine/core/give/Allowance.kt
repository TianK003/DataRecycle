package io.github.tiank003.datarecycle.burnengine.core.give

import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import java.time.LocalDate
import java.time.YearMonth

/** The latest renewal day up to [today]. In a shorter month, that is its last day. */
fun monthStart(today: LocalDate, renewalDay: Int): LocalDate {
  fun renewal(month: YearMonth) = month.atDay(minOf(renewalDay, month.lengthOfMonth()))
  val thisMonth = YearMonth.from(today)
  return renewal(thisMonth).takeIf { it <= today } ?: renewal(thisMonth.minusMonths(1))
}

/** What was given in the allowance month that began on [monthStart]. */
data class LedgerState(
  val monthStart: LocalDate,
  val mobileUsed: Long,
  val wifiUsed: Long,
  /** The start of a later month that the clock had reached before it went back. The use belongs to that month too. */
  val laterStart: LocalDate? = null,
)

/** Counts what is given in each allowance month. */
class AllowanceLedger(state: LedgerState, renewalDay: Int, private val today: () -> LocalDate) {
  var state = state
    @Synchronized get
    private set

  var renewalDay = renewalDay
    @Synchronized get
    private set

  @Synchronized
  fun add(network: NetworkKind, bytes: Long) {
    renew()
    if (bytes <= 0) return
    state = when (network) {
      NetworkKind.MOBILE -> state.copy(mobileUsed = state.mobileUsed + bytes)
      NetworkKind.WIFI -> state.copy(wifiUsed = state.wifiUsed + bytes)
    }
  }

  @Synchronized
  fun used(network: NetworkKind): Long {
    renew()
    return if (network == NetworkKind.MOBILE) state.mobileUsed else state.wifiUsed
  }

  /** Keeps this month's use, so that changing the renewal day does not hand out a second allowance. */
  @Synchronized
  fun renewOn(day: Int) {
    renew()
    state = state.copy(monthStart = maxOf(state.monthStart, monthStart(today(), day)))
    renewalDay = day
  }

  /** Only a month that has not been seen yet starts at zero. A clock that goes back and forth does not renew anything. */
  private fun renew() {
    val today = today()
    val start = monthStart(today, renewalDay)
    val later = state.laterStart
    state = when {
      later != null && later in start..today -> state.copy(monthStart = start, laterStart = null)
      start > state.monthStart -> LedgerState(start, 0, 0)
      // The clock was wrong before or is wrong now. Without this, one wrong year would block every renewal until then.
      state.monthStart > today.plusDays(CLOCK_SLACK_DAYS) ->
        state.copy(monthStart = start, laterStart = later ?: state.monthStart)
      else -> return
    }
  }

  private companion object {
    /** Time zones alone can move the date back by this much. */
    const val CLOCK_SLACK_DAYS = 2L
  }
}
