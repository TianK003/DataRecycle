import io.github.tiank003.datarecycle.burnengine.core.give.StartGuard
import io.github.tiank003.datarecycle.burnengine.core.give.StartRecord
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class StartGuardTest {
  /** What is on disk. It is all that is left when the app dies. */
  private var saved = StartRecord()

  /** The app begins. */
  private fun open() = StartGuard(saved) { saved = it }

  private fun dieAfterStart() = open().begin()

  @Test
  fun `asks the user after three deaths in a row`() {
    dieAfterStart()
    assertFalse(open().needsUser)
    dieAfterStart()
    assertFalse(open().needsUser)
    dieAfterStart()
    assertTrue(open().needsUser)
    // Opening the app again and again does not change that.
    assertTrue(open().needsUser)
  }

  @Test
  fun `opening the app counts one death only once`() {
    dieAfterStart()
    repeat(5) { open() }
    assertEquals(1, saved.deaths)
  }

  @Test
  fun `a start that is stopped in good order is not a death`() {
    repeat(5) { open().apply { begin(); end() } }
    assertEquals(0, open().let { saved.deaths })
    assertFalse(open().needsUser)
  }

  @Test
  fun `counts afresh after a cause that lasted`() {
    repeat(2) { dieAfterStart() }
    open().apply { begin(); lasted() }
    // Dying later, for example because Android needs the memory, does not count either.
    assertEquals(StartRecord(), saved)
    repeat(2) { dieAfterStart() }
    assertFalse(open().needsUser)
  }

  @Test
  fun `the user can try again, and one more death is then enough`() {
    repeat(3) { dieAfterStart() }
    open().accept()
    assertFalse(open().needsUser)
    dieAfterStart()
    assertTrue(open().needsUser)
  }

  @Test
  fun `a start by the user does not use up the three tries`() {
    open().accept()
    repeat(2) { dieAfterStart() }
    open().accept()
    assertFalse(open().needsUser)
    dieAfterStart()
    assertTrue(open().needsUser)
  }

  @Test
  fun `the running cause itself is not a reason to ask`() {
    repeat(2) { dieAfterStart() }
    val guard = open()
    guard.begin()
    assertFalse(guard.needsUser)
  }
}
