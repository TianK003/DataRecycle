import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.End
import io.github.tiank003.datarecycle.burnengine.core.give.MIN_TEST_BYTES
import io.github.tiank003.datarecycle.burnengine.core.give.Measured
import io.github.tiank003.datarecycle.burnengine.core.give.Ndt7
import io.github.tiank003.datarecycle.burnengine.core.give.ScienceCause
import io.github.tiank003.datarecycle.burnengine.core.give.uploadLimit
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import okhttp3.mockwebserver.MockResponse

class ScienceCauseTest {
  private val megabyte = 1_000_000L
  private val gigabyte = 1_000 * megabyte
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
  fun `lets an upload send what is left when 13 seconds of it fit`() {
    // 25 MB a second.
    val download = Measured(250 * megabyte, 10_000_000_000, End.SERVER_CLOSED)
    assertEquals(325 * megabyte, uploadLimit(download, left = 575 * megabyte, leftNow = 1_000 * megabyte))
    assertEquals(325 * megabyte, uploadLimit(download, left = 1_000 * megabyte, leftNow = 325 * megabyte))
    assertEquals(0, uploadLimit(download, left = 574 * megabyte, leftNow = 1_000 * megabyte))
    assertEquals(0, uploadLimit(download, left = 1_000 * megabyte, leftNow = 324 * megabyte))
  }

  @Test
  fun `allows no upload after a broken download`() {
    for (download in listOf(
      Measured(0, 0, End.SERVER_CLOSED),
      Measured(megabyte, 10_000_000_000, End.CONNECTION_LOST),
      Measured(megabyte, 10_000_000_000, End.TIME_LIMIT),
      Measured(megabyte, 10_000_000_000, End.STOPPED),
    )) assertEquals(0, uploadLimit(download, left = gigabyte, leftNow = gigabyte), "$download")
  }

  @Test
  fun `does not upload after a download that broke at once`() =
    FakeMLab(runMillis = 0, downloadEnding = Ending.DROP).use { mlab ->
      assertEquals(listOf("helping 1", "helping 0"), mlab.cause(bytesLeft = { MIN_TEST_BYTES }).report())
      assertEquals(1, mlab.requestsTo("download").size)
      assertEquals(0, mlab.requestsTo("upload").size)
    }

  @Test
  fun `does not upload when the allowance is used up meanwhile`() = FakeMLab().use { mlab ->
    val left = ArrayDeque(listOf(gigabyte, 0))
    assertEquals(listOf("helping 1", "helping 0"), mlab.cause(bytesLeft = { left.removeFirst() }).report())
    assertEquals(0, mlab.requestsTo("upload").size)
  }

  @Test
  fun `ends an upload that is much faster than the download at the allowance`() {
    // The download gets at most 64 KB every 100 ms, so the upload is expected to need under 9 MB.
    FakeMLab(downloadPauseMillis = 100, uploadEnding = Ending.NEVER).use { mlab ->
      val left = ArrayDeque(listOf(gigabyte, 20 * megabyte))
      assertEquals(listOf("helping 1", "helping 0"), mlab.cause(bytesLeft = { left.removeFirst() }).report())
      assertTrue(mlab.uploadReceived.get() in 1..20 * megabyte, "${mlab.uploadReceived}")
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
