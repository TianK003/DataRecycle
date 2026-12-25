package io.github.tiank003.datarecycle.burnengine

import android.app.job.JobScheduler
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.BurnGate
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.GiveSession
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStats
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus
import io.github.tiank003.datarecycle.burnengine.core.give.OneTestRun
import io.github.tiank003.datarecycle.burnengine.core.give.idleStatus
import kotlin.concurrent.thread

/**
 * The single place that starts, stops and reports on giving. Shared by the module, the service and the job. For the relay
 * and the library, [GiveService] runs one long session. For science, [ScienceJob] runs a short one per test.
 */
object GiveController {
  /** Snowflake can crash when it restarts quickly. */
  private const val RELAY_PAUSE_MILLIS = 30_000L

  /** Held while a session runs, so that one cause has stopped completely before the next one starts. */
  private val runLock = Any()

  @Volatile private var session: GiveSession? = null

  /** The service has a session, or will make a new one when that ends. */
  private var serving = false
  private var relayMayStartAt = 0L

  /** The latest science test, also when it is over. */
  @Volatile private var latestTest: OneTestRun? = null

  @Volatile private var status: GiveStatus? = null

  /** Follows the phone while the app is open, otherwise null. */
  @Volatile private var screenDevice: GiveDevice? = null

  private val gate = BurnGate(SystemClock::elapsedRealtime, SystemClock::sleep) { session }

  /** A Burn run or a speed test is active, or waits for giving to stop. */
  val isBurning: Boolean get() = gate.isBurning

  @Volatile var listener: ((GiveStatus) -> Unit)? = null

  /** Current status. Worked out afresh while no session is active, such as between two science tests. */
  fun currentStatus(context: Context): GiveStatus = status.takeIf { session != null } ?: statusWithoutSession(context)

  fun options(context: Context): GiveOptions? = GiveStore(context).options

  fun stats(context: Context): GiveStats = GiveStore(context).stats

  fun agree(context: Context, cause: Cause) = GiveStore(context).agree(cause)

  fun agreements(context: Context): Set<Cause> = GiveStore(context).agreements

  /** Keeps new choices without starting anything. A lower allowance also counts for what is running already. */
  @Synchronized
  fun saveOptions(context: Context, options: GiveOptions) {
    GiveStore(context).saveOptions(options)
    session?.change(options)
    publishWithoutSession(context)
  }

  @Synchronized
  fun start(context: Context, options: GiveOptions) {
    val store = GiveStore(context)
    check(options.cause in store.agreements) { "The user has not agreed to this cause: ${options.cause.id}" }
    store.turnOn(options)
    try {
      launch(context, options)
    } catch (e: Exception) {
      stop(context)
      throw e
    }
  }

  @Synchronized
  fun stop(context: Context) {
    GiveStore(context).turnOff()
    ScienceJob.cancel(context)
    GiveNotification.clearRestarted(context)
    session?.end()
    publish(statusWithoutSession(context))
  }

  /** Carries on after a phone restart. */
  @Synchronized
  fun resume(context: Context) {
    val store = GiveStore(context)
    val options = store.active ?: return
    if (!store.needsUser) return carryOn(context)
    store.accept()
    launch(context, options)
  }

  /** Makes sure that Give mode runs if it is on, such as after an app update, unless the user has to decide first. */
  @Synchronized
  fun carryOn(context: Context) {
    val store = GiveStore(context)
    val options = store.active
    if (options == null || store.needsUser || serving || session != null) return
    try {
      if (options.cause != Cause.SCIENCE) GiveService.start(context) else if (!isTestScheduled(context)) scheduleTest(context)
    } catch (e: IllegalStateException) {
      Log.w("GiveEngine", "Android does not let Give mode start right now", e)
    }
  }

  private fun launch(context: Context, options: GiveOptions) {
    GiveNotification.clearRestarted(context)
    // Restarting would cost the relay its pause and cut a science test short, so that only happens when it has to.
    val goesOn = session?.change(options) ?: false
    // If the service has a session, it makes a new one with the new options as soon as this one has stopped.
    if (!goesOn) session?.end()
    if (options.cause == Cause.SCIENCE) {
      // Scheduling again would also end a job that is running a test. The next test is scheduled after it.
      if (!isTestScheduled(context)) ScienceJob.schedule(context)
    } else {
      ScienceJob.cancel(context)
      GiveStore(context).nextTestAt = null
      if (!serving) GiveService.start(context)
    }
    if (!goesOn) publish(statusWithoutSession(context))
  }

  /** Gives on the calling thread until the user stops it, picks science, or the service is gone. Called by [GiveService]. */
  fun serve(
    context: Context, isAlive: () -> Boolean, onStatus: (GiveStatus) -> Unit, stayAwake: (Boolean) -> Unit,
  ) = synchronized(runLock) {
    fun pick(store: GiveStore) =
      store.active?.takeIf { isAlive() && it.cause != Cause.SCIENCE && !store.needsUser }
    while (true) {
      try {
        if (!runSession(context, onStatus, stayAwake) { store -> pick(store).also { serving = it != null } }) break
      } catch (e: Exception) {
        Log.e("GiveEngine", "Giving crashed", e)
        // Not again at once, in case the same thing happens again.
        for (second in 1..60) if (pick(GiveStore(context)) != null) SystemClock.sleep(1_000)
      }
    }
    // Android also starts the service again after a crash, when nobody may be looking at the app.
    val store = GiveStore(context)
    if (store.active != null && store.needsUser) GiveNotification.showRestarted(context)
  }

  /** Android has ended the service. */
  @Synchronized
  fun serviceDestroyed() {
    serving = false
    session?.takeIf { it.cause != Cause.SCIENCE }?.end()
  }

  /**
   * Runs one science test on its own thread. [onDone] is called exactly once, on any thread: when the test ends by
   * itself, when it is stopped, or at once when Loop rests and the test is skipped.
   */
  fun runOneTest(context: Context, onDone: () -> Unit) {
    val app = context.applicationContext
    val test = OneTestRun().also { latestTest = it }
    fun pick(store: GiveStore) = store.active?.takeIf { it.cause == Cause.SCIENCE }
    thread(name = "give-test") {
      try {
        // Asked before waiting for the lock, which another cause can hold for weeks.
        if (pick(GiveStore(app)) != null) synchronized(runLock) {
          runSession(app, onStatus = {}, onSession = test::attach) { store ->
            pick(store)?.takeIf { statusWithoutSession(app).phase == GivePhase.READY }
          }
        }
      } catch (e: Exception) {
        Log.e("GiveEngine", "The science test crashed", e)
      } finally {
        onDone()
      }
    }
  }

  /** Cuts off the science test that was asked for last, because Android ends its job. Harmless when it is over. */
  fun stopTest() {
    latestTest?.stop()
  }

  /** Plans the next science test, unless Give mode is off or is for another cause by now. */
  @Synchronized
  fun scheduleTest(context: Context) {
    val store = GiveStore(context)
    if (store.active?.cause != Cause.SCIENCE || store.needsUser) return
    ScienceJob.schedule(context)
    publishWithoutSession(context)
  }

  private fun isTestScheduled(context: Context) =
    context.getSystemService(JobScheduler::class.java)!!.allPendingJobs
      .any { it.service.className == ScienceJob::class.java.name }

  /** From now on the screen hears about every change, whether a session is active or not. */
  @Synchronized
  fun appOpened(context: Context) {
    carryOn(context)
    if (screenDevice != null) return
    val main = Handler(Looper.getMainLooper())
    // Later, because the device must not be asked from within a callback.
    val update: () -> Unit = { main.post { publishWithoutSession(context) } }
    screenDevice = GiveDevice(context).also { it.watch(onChange = update, onOtherNetwork = update) }
    // What happened while the app was closed was not sent.
    status?.takeIf { session != null }?.let(::publish) ?: publishWithoutSession(context)
  }

  @Synchronized
  fun appClosed() {
    screenDevice?.close()
    screenDevice = null
  }

  /**
   * Stops giving for as long as [block] runs, because Burn mode counts all of the app's traffic. This can wait for half a
   * minute, so never call it on the main thread. Once [isWanted] is false, it goes on at once.
   */
  fun <T> whileBurning(context: Context, isWanted: () -> Boolean = { true }, block: () -> T): T = try {
    gate.whileBurning(isWanted) {
      publishWithoutSession(context)
      block()
    }
  } finally {
    publishWithoutSession(context)
  }

  /** Runs one session with the options that [pick] returns. False when it returns none. */
  private fun runSession(
    context: Context, onStatus: (GiveStatus) -> Unit, stayAwake: (Boolean) -> Unit = {},
    onSession: (GiveSession) -> Unit = {}, pick: (GiveStore) -> GiveOptions?,
  ): Boolean = GiveDevice(context).use { device ->
    // In one step, so that a start or stop either comes before the options are read or finds the session to end.
    val current = synchronized(this) {
      val options = pick(GiveStore(context)) ?: return false
      newSession(context, options, device, onStatus, stayAwake).also { session = it }
    }
    onSession(current)
    try {
      device.watch(onChange = current::wake, onOtherNetwork = current::networkChanged)
      current.run()
    } finally {
      synchronized(this) {
        if (current.cause == Cause.RELAY) relayMayStartAt = current.mayStartAt
        session = null
        publishWithoutSession(context)
      }
    }
    true
  }

  private fun newSession(
    context: Context, options: GiveOptions, device: GiveDevice, onStatus: (GiveStatus) -> Unit,
    stayAwake: (Boolean) -> Unit,
  ): GiveSession {
    val store = GiveStore(context)
    val ledger = store.ledger(options.renewalDay)
    val relay = options.cause == Cause.RELAY
    val oneTest = options.cause == Cause.SCIENCE
    lateinit var new: GiveSession
    new = GiveSession(
      options, ledger,
      newCause = {
        val cause = GiveCauses.create(context, options, new::bytesLeft)
        if (oneTest) OneTest(cause, new::end) else cause
      },
      device = device::state,
      traffic = BurnController::appTraffic,
      onStatus = {
        report(new, it)
        onStatus(it)
        // A test is not made up for later. The next one has its own random time.
        if (oneTest && it.phase == GivePhase.RESTING) new.end()
      },
      onStats = store::changeStats,
      save = { store.saveLedger(ledger) },
      pauseBetweenRunsMillis = if (relay) RELAY_PAUSE_MILLIS else 0,
      clock = SystemClock::elapsedRealtime,
      sleep = Thread::sleep,
      mayStartAt = if (relay) relayMayStartAt else 0,
      // Science brings no native code, and Android may well end the app right after a test.
      guard = if (oneTest) null else store.startGuard,
      stayAwake = stayAwake,
    )
    return new
  }

  /** Ends the session as soon as its only test has ended, for whatever reason. */
  private class OneTest(private val test: GiveCause, private val endSession: () -> Unit) : GiveCause by test {
    override fun start(network: NetworkKind, listener: CauseListener) =
      test.start(network, object : CauseListener by listener {
        override fun helpingNow(count: Int) {
          listener.helpingNow(count)
          if (count == 0) endSession()
        }
      })

    override fun stop() {
      endSession()
      test.stop()
    }
  }

  private fun statusWithoutSession(context: Context): GiveStatus {
    val store = GiveStore(context)
    // The open one has been told what changed. Asking again could give an older answer.
    val device = (screenDevice ?: GiveDevice(context)).state()
    val options = store.options ?: return GiveStatus(GivePhase.OFF, network = device.network)
    val ledger = store.ledger(options.renewalDay)
    if (store.active != null) return idleStatus(options, device, ledger::used, store.nextTestAt)
    return GiveStatus(
      GivePhase.OFF, network = device.network,
      mobileUsed = ledger.used(NetworkKind.MOBILE), wifiUsed = ledger.used(NetworkKind.WIFI),
    )
  }

  /** What a session says after it was told to end is out of date. */
  @Synchronized
  private fun report(from: GiveSession, new: GiveStatus) {
    if (!from.isEnding) publish(new)
  }

  /** Only for the screen, so it must never disturb whoever calls this, such as a Burn run. */
  @Synchronized
  private fun publishWithoutSession(context: Context) {
    if (session != null || screenDevice == null) return
    try {
      publish(statusWithoutSession(context))
    } catch (e: RuntimeException) {
      Log.w("GiveEngine", "The status could not be worked out", e)
    }
  }

  /** The screen only hears about it while the app is open. When it opens again, it gets the latest status. */
  private fun publish(new: GiveStatus) {
    status = new
    if (screenDevice != null) listener?.invoke(new)
  }
}
