import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class GiveTypesTest {
  private fun options(mobileBytes: Long = 5, wifiBytes: Long = 50, renewalDay: Int = 1, shelfBytes: Long = 2) =
    GiveOptions(Cause.RELAY, mobileBytes, wifiBytes, renewalDay, onlyCharging = false, shelfBytes = shelfBytes)

  @Test
  fun `finds a cause by its id`() {
    assertEquals(Cause.RELAY, Cause.of("relay"))
    assertEquals(Cause.SCIENCE, Cause.of("science"))
    assertEquals(Cause.LIBRARY, Cause.of("library"))
    assertFailsWith<IllegalArgumentException> { Cause.of("x") }
  }

  @Test
  fun `accepts every day of the month and an allowance of zero`() {
    for (day in 1..31) assertEquals(day, options(renewalDay = day).renewalDay)
    assertEquals(0, options(mobileBytes = 0, wifiBytes = 0).wifiBytes)
  }

  @Test
  fun `refuses impossible options`() {
    assertFailsWith<IllegalArgumentException> { options(renewalDay = 0) }
    assertFailsWith<IllegalArgumentException> { options(renewalDay = 32) }
    assertFailsWith<IllegalArgumentException> { options(mobileBytes = -1) }
    assertFailsWith<IllegalArgumentException> { options(wifiBytes = -1) }
    assertFailsWith<IllegalArgumentException> { options(shelfBytes = -1) }
  }
}
