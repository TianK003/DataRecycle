import io.github.tiank003.datarecycle.burnengine.core.give.NextTest
import kotlin.test.Test
import kotlin.test.assertEquals

class NextTestTest {
  private var calls = 0

  @Test
  fun `plans only one test`() {
    val next = NextTest { calls++ }
    next.plan()
    next.plan()
    assertEquals(1, calls)
  }

  @Test
  fun `survives that Android refuses, and tries again when asked again`() {
    val next = NextTest { check(++calls > 1) { "Android refused to plan the test" } }
    repeat(3) { next.plan() }
    assertEquals(2, calls)
  }
}
