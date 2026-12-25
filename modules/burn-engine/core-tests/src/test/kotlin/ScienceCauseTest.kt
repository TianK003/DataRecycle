import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.MIN_TEST_BYTES
import io.github.tiank003.datarecycle.burnengine.core.give.Ndt7
import io.github.tiank003.datarecycle.burnengine.core.give.ScienceCause
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import okhttp3.mockwebserver.MockResponse

class ScienceCauseTest {
  private val gigabyte = 1_000_000_000L
  private var begun = 0

  /** Writes down what the cause reports. */
  private class Heard : CauseListener {
    val calls = LinkedBlockingQueue<String>()
    override fun helpingNow(count: Int) = calls.put("helping $count")
    override fun helped(count: Int) = calls.put("helped $count")
    override fun shared(downloaded: Long, uploaded: Long) = calls.put("shared")
    override fun unavailable() = calls.put("unavailable")

    /** Everything up to the last call. */
    fun untilEnd() = generateSequence { calls.poll(20, TimeUnit.SECONDS) ?: error("The cause never ended") }
      .takeWhile { it != "helping 0" }.toList() + "helping 0"
  }

  private fun FakeMLab.cause(bytesLeft: (NetworkKind) -> Long = { 1_000 * gigabyte }, mayBegin: Boolean = true) =
    ScienceCause({ Ndt7(client(), "1.2.3", locateUrl) }, bytesLeft, { mayBegin.also { if (it) begun++ } })

  private fun ScienceCause.report() = Heard().also { start(NetworkKind.WIFI, it) }.untilEnd()

  @Test
  fun `counts a test when both halves finished`() = FakeMLab().use { mlab ->
    val cause = mlab.cause()
    assertFalse(cause.canBeCut)
    assertEquals(listOf("helping 1", "helped 1", "helping 0"), cause.report())
    assertEquals(1, begun)
  }

  @Test
  fun `does not count half a test`() {
    FakeMLab(uploadEnding = Ending.DROP).use {
      assertEquals(listOf("helping 1", "helping 0"), it.cause().report())
    }
    FakeMLab(downloadEnding = Ending.DROP).use {
      assertEquals(listOf("helping 1", "helping 0"), it.cause().report())
    }
  }

  @Test
  fun `asks nobody when a download does not fit into the allowance`() = FakeMLab().use { mlab ->
    var asked: NetworkKind? = null
    val cause = mlab.cause(bytesLeft = { asked = it; MIN_TEST_BYTES - 1 })
    assertEquals(listOf("helping 1", "helping 0"), cause.report())
    assertEquals(NetworkKind.WIFI, asked)
    assertEquals(0, mlab.requests.size)
    assertEquals(0, begun)
  }

  @Test
  fun `skips the upload when it does not fit into the allowance`() {
    // The fake server sends far more than 350 MB in 13 seconds.
    FakeMLab().use { mlab ->
      assertEquals(listOf("helping 1", "helping 0"), mlab.cause(bytesLeft = { MIN_TEST_BYTES }).report())
      assertEquals(1, mlab.requestsTo("download").size)
      assertEquals(0, mlab.requestsTo("upload").size)
    }
    // The allowance may shrink meanwhile, or be lowered by the user.
    FakeMLab().use { mlab ->
      val left = ArrayDeque(listOf(1_000 * gigabyte, 0))
      assertEquals(listOf("helping 1", "helping 0"), mlab.cause(bytesLeft = { left.removeFirst() }).report())
      assertEquals(0, mlab.requestsTo("upload").size)
    }
  }

  @Test
  fun `asks nobody when it is too soon for a test`() = FakeMLab().use { mlab ->
    assertEquals(listOf("helping 1", "helping 0"), mlab.cause(mayBegin = false).report())
    assertEquals(0, mlab.requests.size)
  }

  @Test
  fun `says when M-Lab cannot be reached`() {
    val unavailable = listOf("helping 1", "unavailable", "helping 0")
    FakeMLab(locate = { MockResponse().setResponseCode(204) }).use { assertEquals(unavailable, it.cause().report()) }
    FakeMLab(replies = listOf(Reply.REFUSE)).use { assertEquals(unavailable, it.cause().report()) }
    assertEquals(unavailable, ScienceCause({ null }, { gigabyte }, { true }).report())
    assertEquals(unavailable, ScienceCause({ error("broken") }, { gigabyte }, { true }).report())
  }

  @Test
  fun `stops at once and moves no more data`() = FakeMLab(downloadEnding = Ending.NEVER).use { mlab ->
    val heard = Heard()
    val cause = mlab.cause()
    cause.start(NetworkKind.WIFI, heard)
    while (mlab.downloadSent.get() == 0L) Thread.sleep(5)
    val startedAt = System.nanoTime()
    cause.stop()
    assertTrue(System.nanoTime() - startedAt < 1_000_000_000)
    assertEquals(listOf("helping 1", "helping 0"), heard.untilEnd())
    assertEquals(0, mlab.requestsTo("upload").size)
    // A second stop does nothing.
    cause.stop()
  }

  @Test
  fun `can be stopped before it starts`() = ScienceCause({ null }, { 0 }, { true }).stop()
}
