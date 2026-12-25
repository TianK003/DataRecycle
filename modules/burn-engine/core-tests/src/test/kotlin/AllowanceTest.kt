import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.MOBILE
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind.WIFI
import io.github.tiank003.datarecycle.burnengine.core.give.AllowanceLedger
import io.github.tiank003.datarecycle.burnengine.core.give.LedgerState
import io.github.tiank003.datarecycle.burnengine.core.give.monthStart
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class AllowanceTest {
  private fun day(text: String): LocalDate = LocalDate.parse(text)

  private var today = day("2027-03-15")

  private fun ledger(monthStart: String, renewalDay: Int = 1, mobile: Long = 0, wifi: Long = 0) =
    AllowanceLedger(LedgerState(day(monthStart), mobile, wifi), renewalDay) { today }

  @Test
  fun `a month starts on the latest renewal day`() {
    assertEquals(day("2027-02-20"), monthStart(day("2027-03-15"), 20))
    assertEquals(day("2027-03-20"), monthStart(day("2027-03-20"), 20))
    assertEquals(day("2026-12-20"), monthStart(day("2027-01-19"), 20))
  }

  @Test
  fun `a shorter month renews on its last day`() {
    assertEquals(day("2027-02-28"), monthStart(day("2027-02-28"), 31))
    assertEquals(day("2027-01-31"), monthStart(day("2027-02-27"), 31))
    assertEquals(day("2028-02-29"), monthStart(day("2028-02-29"), 30))
    assertEquals(day("2027-04-30"), monthStart(day("2027-05-30"), 31))
  }

  @Test
  fun `every day belongs to a month that has started and is not over`() {
    for (renewalDay in 1..31) {
      for (offset in 0L..800L) {
        val date = day("2027-01-01").plusDays(offset)
        val start = monthStart(date, renewalDay)
        assertEquals(true, start <= date && start > date.minusDays(31), "$date, renews on $renewalDay: $start")
      }
    }
  }

  @Test
  fun `counts mobile data and Wi-Fi apart`() {
    val ledger = ledger("2027-03-01", mobile = 5, wifi = 50)
    ledger.add(MOBILE, 1)
    ledger.add(WIFI, 2)
    assertEquals(6, ledger.used(MOBILE))
    assertEquals(52, ledger.used(WIFI))
    assertEquals(LedgerState(day("2027-03-01"), 6, 52), ledger.state)
  }

  @Test
  fun `ignores negative bytes`() {
    val ledger = ledger("2027-03-01", mobile = 5)
    ledger.add(MOBILE, -3)
    assertEquals(5, ledger.used(MOBILE))
  }

  @Test
  fun `a new month starts at zero`() {
    val ledger = ledger("2027-03-01", mobile = 5, wifi = 50)
    today = day("2027-03-31")
    assertEquals(5, ledger.used(MOBILE))
    today = day("2027-04-01")
    assertEquals(0, ledger.used(MOBILE))
    assertEquals(0, ledger.used(WIFI))
    ledger.add(MOBILE, 7)
    assertEquals(LedgerState(day("2027-04-01"), 7, 0), ledger.state)
  }

  @Test
  fun `the first bytes of a new month do not add to the old one`() {
    val ledger = ledger("2027-03-01", mobile = 5)
    today = day("2027-04-01")
    ledger.add(MOBILE, 7)
    assertEquals(7, ledger.used(MOBILE))
  }

  @Test
  fun `keeps the use when the clock goes back over the renewal day and forward again`() {
    val ledger = ledger("2027-03-15", renewalDay = 15, mobile = 5)
    today = day("2027-03-14")
    assertEquals(5, ledger.used(MOBILE))
    ledger.add(MOBILE, 1)
    today = day("2027-03-15")
    assertEquals(6, ledger.used(MOBILE))
    today = day("2027-04-15")
    assertEquals(0, ledger.used(MOBILE))
  }

  @Test
  fun `a clock that was far ahead once does not block the months until then`() {
    val ledger = ledger("2027-03-01", mobile = 5)
    today = day("2029-06-10")
    ledger.add(MOBILE, 6)
    today = day("2027-03-15")
    assertEquals(6, ledger.used(MOBILE))
    assertEquals(day("2027-03-01"), ledger.state.monthStart)
    ledger.add(MOBILE, 1)
    today = day("2027-03-31")
    assertEquals(7, ledger.used(MOBILE))
    today = day("2027-04-01")
    assertEquals(0, ledger.used(MOBILE))
  }

  @Test
  fun `a clock that is behind for a while and then right again does not hand out a second allowance`() {
    // A phone can start in 1970 after its battery was empty.
    for (wrong in listOf("1970-01-01", "2027-02-10", "2027-03-05", "2027-03-13", "2027-03-14")) {
      val ledger = ledger("2027-03-15", renewalDay = 15, mobile = 5)
      today = day(wrong)
      ledger.add(MOBILE, 1)
      assertEquals(6, ledger.used(MOBILE), wrong)
      // Saved and loaded in between, as when the app is restarted.
      val loaded = AllowanceLedger(ledger.state, 15) { today }
      today = day("2027-03-20")
      assertEquals(6, loaded.used(MOBILE), wrong)
      today = day("2027-04-15")
      assertEquals(0, loaded.used(MOBILE), wrong)
    }
  }

  @Test
  fun `a clock that jumps back twice still remembers the month`() {
    val ledger = ledger("2027-03-15", renewalDay = 15, mobile = 5)
    for (moment in listOf("2027-02-10", "1970-01-01", "2027-03-15")) {
      today = day(moment)
      assertEquals(5, ledger.used(MOBILE), moment)
    }
  }

  @Test
  fun `a new renewal day in the middle of a month keeps the use`() {
    today = day("2027-03-15")
    // The 10th has passed already, so starting that month from zero would give a second allowance.
    val earlier = ledger("2027-03-01", renewalDay = 1, mobile = 5).apply { renewOn(10) }
    assertEquals(10, earlier.renewalDay)
    assertEquals(5, earlier.used(MOBILE))
    today = day("2027-04-09")
    assertEquals(5, earlier.used(MOBILE))
    today = day("2027-04-10")
    assertEquals(0, earlier.used(MOBILE))

    today = day("2027-03-15")
    val later = ledger("2027-03-01", renewalDay = 1, mobile = 5).apply { renewOn(20) }
    assertEquals(5, later.used(MOBILE))
    today = day("2027-03-20")
    assertEquals(0, later.used(MOBILE))
  }

  @Test
  fun `a new renewal day does not carry over the use of a month that is over`() {
    assertEquals(0, ledger("2027-02-01", renewalDay = 1, mobile = 5).apply { renewOn(10) }.used(MOBILE))
  }
}
