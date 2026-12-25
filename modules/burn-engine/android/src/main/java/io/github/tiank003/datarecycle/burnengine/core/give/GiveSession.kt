package io.github.tiank003.datarecycle.burnengine.core.give

import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.SpeedTracker
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/**
 * Runs one cause for weeks: starts and stops it as the rules allow, counts what it moves against the allowance and
 * reports the status. All of that happens on the thread that calls [run]. The other functions may be called from any
 * thread and do not wait.
 */
class GiveSession(
  options: GiveOptions,
  private val ledger: AllowanceLedger,
  private val newCause: () -> GiveCause,
  private val device: () -> DeviceState,
  /** Android's count of the app's traffic, or null when it does not keep one. */
  private val traffic: () -> Long?,
  private val onStatus: (GiveStatus) -> Unit,
  private val onStats: ((GiveStats) -> GiveStats) -> Unit,
  /** Saves the ledger. */
  private val save: () -> Unit,
  private val pauseBetweenRunsMillis: Long,
  private val clock: () -> Long,
  private val sleep: (Long) -> Unit,
  mayStartAt: Long = 0,
  private val guard: StartGuard? = null,
  /** Called at every look, so that the phone can sleep again if this session hangs. */
  private val stayAwake: (Boolean) -> Unit = {},
) {
  /** When the cause may start again. Also holds for the session after this one. */
  @Volatile var mayStartAt = mayStartAt
    private set

  /** A cause is running, or is about to. */
  @Volatile var isMoving = false
    private set

  /** What runs must not be cut short, but ends by itself soon. */
  val isFinishing: Boolean get() = run?.mustFinish == true

  @Volatile private var run: Run? = null
  @Volatile private var ended = false

  /** [end] was called, although [run] may still be stopping the cause. */
  val isEnding: Boolean get() = ended

  private val napLock = Any()
  private var napping: Thread? = null
  private var woken = false

  private val moves = AtomicInteger()
  private lateinit var state: DeviceState
  private lateinit var place: Place
  private var wasBurning = false

  private val countLock = Any()
  private var counted: Long? = null
  private var movedBytes = 0L
  private var unsaved = GiveStats()
  private var savedAt = 0L

  private var failures = 0
  private var retryAt = 0L
  private var unreachableFrom: Place? = null

  private val speed = SpeedTracker()
  private var reportedAt: Long? = null
  private var reportIsLate = false

  val cause: Cause = options.cause

  @Volatile private var options = options
  private val newOptions = AtomicReference<GiveOptions?>()

  /** Blocks until [end] is called. */
  fun run() {
    try {
      while (!ended) {
        check()
        if (!ended) nap(untilNextCheck())
      }
    } finally {
      run?.let(::stop)
      flush()
      stayAwake(false)
    }
  }

  /** Something that matters to the rules has changed, so look at once. */
  fun wake() = synchronized(napLock) {
    woken = true
    // Only while asleep, so that an interrupt never hits a cause that is starting or stopping.
    napping?.interrupt()
    Unit
  }

  /** The phone uses another network now, perhaps of the same kind. The connections over the old one are dead. */
  fun networkChanged() {
    moves.incrementAndGet()
    wake()
  }

  fun end() {
    ended = true
    wake()
  }

  /**
   * Goes on with other allowances and rules, without restarting the cause. False when that is not possible, because the
   * cause itself would be different or the session is over.
   */
  fun change(new: GiveOptions): Boolean {
    val sameWork = new.cause == cause && (cause != Cause.LIBRARY || new.shelfBytes == options.shelfBytes)
    if (ended || !sameWork) return false
    newOptions.set(new)
    wake()
    return true
  }

  /** What is left of this month's allowance, counted up to now. */
  fun bytesLeft(network: NetworkKind): Long {
    count()
    return maxOf(0, options.allowance(network) - ledger.used(network))
  }

  private fun check() {
    look()
    run?.let { if (clock() - it.startedAt >= LASTING_MILLIS) guard?.lasted() }
    run?.let { if (it.failed || it.place != place || reasonToStop(it) != null) stop(it) }
    if (run == null && !ended && mayStart()) start()
    if (run != null && clock() - savedAt >= SAVE_MILLIS) flush()
    if (ended) return
    stayAwake(mustStayAwake(run != null, run?.helping ?: 0, state.charging))
    report()
  }

  private fun look() {
    val total = count()
    newOptions.getAndSet(null)?.let {
      options = it
      ledger.renewOn(it.renewalDay)
    }
    // Read before the network itself, so that a move in between is noticed at the next look.
    val move = moves.get()
    state = device().let { if (total == null) it.copy(countsTraffic = false) else it }
    place = Place(state.network, move)
    // The last bytes of a Burn run may not be in Android's count yet.
    if (wasBurning && !state.burning) mayStartAt = maxOf(mayStartAt, clock() + COUNTER_LAG_MILLIS)
    wasBurning = state.burning
  }

  private fun reasonToRest(): RestReason? = restReason(state, options, ledger::used)
    ?: RestReason.UNAVAILABLE.takeIf { place == unreachableFrom && clock() < retryAt }

  private fun mayStart() = reasonToRest() == null && clock() >= mayStartAt

  /** Work that must not be cut short goes on for a while, unless the network itself is gone or no longer suitable. */
  private fun reasonToStop(run: Run): RestReason? {
    val reason = restReason(state, options, ledger::used) ?: return null
    if (!run.mustFinish) return reason
    val finishBy = run.finishBy ?: (clock() + FINISH_MILLIS).also { run.finishBy = it }
    if (clock() >= finishBy) return reason
    return restReason(
      state.copy(burning = false, hot = false, batteryPercent = 100, charging = true),
      options.copy(mobileBytes = Long.MAX_VALUE, wifiBytes = Long.MAX_VALUE),
    ) { 0 }
  }

  private fun start() {
    // Set before looking once more: a Burn run that begins right now is either seen here, or sees this and waits.
    isMoving = true
    look()
    if (!mayStart()) {
      isMoving = false
      return
    }
    counted = traffic()
    savedAt = clock()
    speed.reset()
    val new = Run(place)
    run = new
    guard?.begin()
    new.start()
    if (new.failed) stop(new)
  }

  private fun stop(old: Run) {
    // First, because stopping can take a while and Android may kill the app at any time.
    flush()
    works { old.cause?.stop() }
    guard?.end()
    mayStartAt = clock() + pauseBetweenRunsMillis
    if (old.failed) retryLater(old)
    // Until the last bytes are in Android's count. Otherwise the next network or a Burn run would get them.
    sleep(COUNTER_LAG_MILLIS)
    flush()
    old.isOver = true
    run = null
    isMoving = false
    look()
  }

  /** False when a cause threw. One with a native library that does not fit this phone throws a [LinkageError]. */
  private fun works(action: () -> Unit): Boolean = try {
    action()
    true
  } catch (e: Exception) {
    false
  } catch (e: LinkageError) {
    false
  }

  private fun retryLater(old: Run) {
    if (old.hasHelped || clock() - old.startedAt >= RETRY_MILLIS.last()) failures = 0
    unreachableFrom = old.place
    retryAt = clock() + RETRY_MILLIS[minOf(failures, RETRY_MILLIS.lastIndex)]
    failures++
  }

  /** Books what is new in Android's count, and returns that count. Only while a cause runs is it given data. */
  private fun count(): Long? = synchronized(countLock) {
    val total = traffic() ?: return null
    val network = run?.place?.network ?: return total
    val new = maxOf(0, total - (counted ?: total))
    counted = total
    movedBytes += new
    ledger.add(network, new)
    unsaved += if (network == NetworkKind.MOBILE) GiveStats(mobileBytes = new) else GiveStats(wifiBytes = new)
    total
  }

  /** Saves everything that has been counted up to now. */
  private fun flush() {
    count()
    savedAt = clock()
    val new = synchronized(countLock) { unsaved.also { unsaved = GiveStats() } }
    if (new != GiveStats()) onStats { it + new }
    save()
  }

  private fun report() {
    val now = clock()
    val due = reportedAt?.let { it + REPORT_MILLIS } ?: now
    reportIsLate = now < due
    if (reportIsLate) return
    reportedAt = now
    val run = run
    val helping = run?.helping ?: 0
    val reason = if (run == null) reasonToRest() else null
    onStatus(
      GiveStatus(
        phase = if (helping > 0) GivePhase.GIVING else if (reason != null) GivePhase.RESTING else GivePhase.READY,
        cause = options.cause,
        reason = reason,
        network = state.network,
        bytesPerSecond = if (run == null) 0 else speed.sample(now * 1_000_000, movedBytes),
        mobileUsed = ledger.used(NetworkKind.MOBILE),
        wifiUsed = ledger.used(NetworkKind.WIFI),
        helpingNow = helping,
      ),
    )
  }

  private fun untilNextCheck(): Long {
    val now = clock()
    var next = now + if (run == null) RESTING_TICK_MILLIS else RUNNING_TICK_MILLIS
    if (run != null) next = minOf(next, savedAt + SAVE_MILLIS)
    if (reportIsLate) next = minOf(next, reportedAt!! + REPORT_MILLIS)
    if (run == null) for (moment in listOf(mayStartAt, retryAt)) if (moment > now) next = minOf(next, moment)
    return maxOf(1, next - now)
  }

  /** Sleeps until the time is up or [wake] is called. */
  private fun nap(millis: Long) {
    synchronized(napLock) {
      if (woken) {
        woken = false
        return
      }
      napping = Thread.currentThread()
    }
    try {
      sleep(millis)
    } catch (e: InterruptedException) {
      // Woken.
    } finally {
      synchronized(napLock) {
        napping = null
        woken = false
        // A wake that came just as the time was up must not disturb what follows.
        Thread.interrupted()
      }
    }
  }

  /** The network that the phone uses, and how often it has moved to another one. */
  private data class Place(val network: NetworkKind?, val move: Int)

  /** One use of a cause. What it says after it has been stopped does not count. */
  private inner class Run(val place: Place) : CauseListener {
    val startedAt = clock()
    @Volatile var cause: GiveCause? = null
    @Volatile var helping = 0
    @Volatile var hasHelped = false
    @Volatile var failed = false
    @Volatile var isOver = false
    @Volatile private var isDone = false
    var finishBy: Long? = null

    val mustFinish: Boolean get() = !isDone && cause?.canBeCut == false

    fun start() {
      if (!works { newCause().also { cause = it }.start(place.network!!, this) }) failed = true
    }

    override fun helpingNow(count: Int) {
      if (isOver) return
      val changed = count != helping
      helping = count
      if (count > 0) hasHelped = true
      isDone = count == 0
      if (changed) wake()
    }

    override fun helped(count: Int) {
      if (isOver) return
      onStats {
        if (this@GiveSession.cause == Cause.SCIENCE) it.copy(testsDone = it.testsDone + count)
        else it.copy(peopleHelped = it.peopleHelped + count)
      }
    }

    override fun shared(downloaded: Long, uploaded: Long) {
      if (isOver) return
      onStats { it + GiveStats(libraryDownloaded = downloaded, libraryUploaded = uploaded) }
    }

    override fun unavailable() {
      if (isOver) return
      failed = true
      wake()
    }
  }

  companion object {
    /** How long work that must not be cut short may still take. */
    const val FINISH_MILLIS = 30_000L

    /** A cause that has run for this long did not crash because it was started. */
    private const val LASTING_MILLIS = 60_000L

    private const val RUNNING_TICK_MILLIS = 2_000L
    private const val RESTING_TICK_MILLIS = 60_000L
    private const val REPORT_MILLIS = 500L
    private const val SAVE_MILLIS = 10_000L

    /** Newer Android versions answer from a cache, so their count can be a second old. */
    private const val COUNTER_LAG_MILLIS = 1_500L

    private val RETRY_MILLIS = listOf(1, 2, 5, 15, 30).map { it * 60_000L }

    private operator fun GiveStats.plus(new: GiveStats) = GiveStats(
      mobileBytes = mobileBytes + new.mobileBytes,
      wifiBytes = wifiBytes + new.wifiBytes,
      peopleHelped = peopleHelped + new.peopleHelped,
      testsDone = testsDone + new.testsDone,
      libraryDownloaded = libraryDownloaded + new.libraryDownloaded,
      libraryUploaded = libraryUploaded + new.libraryUploaded,
    )
  }
}
