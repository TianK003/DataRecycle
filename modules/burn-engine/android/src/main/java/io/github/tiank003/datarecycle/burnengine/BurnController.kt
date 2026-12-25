package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.net.ConnectivityManager
import android.net.TrafficStats
import android.os.Build
import android.os.Process
import android.util.Log
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnEngine
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.DownloadSource
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.RunEnd
import io.github.tiank003.datarecycle.burnengine.core.RunTally
import io.github.tiank003.datarecycle.burnengine.core.SpeedResult
import io.github.tiank003.datarecycle.burnengine.core.SpeedTest
import io.github.tiank003.datarecycle.burnengine.core.Usage
import io.github.tiank003.datarecycle.burnengine.core.UsageMeter
import java.net.MalformedURLException
import java.net.URL

/** The single place that starts, stops and reports on a run. Shared by the module and the services. */
object BurnController {
  private const val SPEED_TEST_MAX_BYTES = 200_000_000L
  private val runLock = Any()

  /** The end of the run that a service is working on, or null while no service is. */
  @Volatile private var active: RunEnd? = null
  @Volatile private var status = BurnStatus.IDLE
  @Volatile private var cancelled = false

  @Volatile var listener: ((BurnStatus) -> Unit)? = null

  @Synchronized
  fun start(context: Context, config: BurnConfig) {
    launch(context, config, onFailure = { discard(context) })
    RunStore(context).changeStats { it.copy(runs = it.runs + 1) }
  }

  /** Continues the saved run from [sourceUrl], with the target and speed limit it started with. */
  @Synchronized
  fun resume(context: Context, sourceUrl: String) {
    val store = RunStore(context)
    val saved = checkNotNull(store.loadRun()) { "There is no run to continue" }
    val reason = store.endReason.onceStopped()
    launch(context, saved.copy(sourceUrl = sourceUrl), onFailure = {
      settle(context, saved.status(Phase.STOPPED, reason))
    })
  }

  private fun launch(context: Context, config: BurnConfig, onFailure: () -> Unit) {
    check(active == null) { "A run is already active" }
    cancelled = false
    RunStore(context).saveRun(config)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        // Without any network, Android does not start the job until there is one.
        if (context.getSystemService(ConnectivityManager::class.java)!!.activeNetwork == null) {
          settle(context, config.status(Phase.WAITING, config.network.missing))
        } else {
          publish(config.status(Phase.RUNNING))
        }
        BurnJobService.schedule(context)
      } else {
        publish(config.status(Phase.RUNNING))
        BurnForegroundService.start(context)
      }
    } catch (e: Exception) {
      onFailure()
      throw e
    }
  }

  /** Stops the run but keeps it, so it can be continued. */
  @Synchronized
  fun stop(context: Context) {
    val current = currentStatus(context)
    cancelled = true
    active?.set(Phase.STOPPED, Reason.STOPPED_BY_USER)
    cancelJob(context)
    // With an active run, the service reports the end.
    if (active == null && (current.phase == Phase.RUNNING || current.phase == Phase.WAITING)) {
      settle(context, current.copy(phase = Phase.STOPPED, bytesPerSecond = 0, reason = Reason.STOPPED_BY_USER))
    }
  }

  /** Forgets the latest run, ready for a new one. */
  @Synchronized
  fun discard(context: Context) {
    check(active == null) { "Stop the run first" }
    cancelled = true
    cancelJob(context)
    RunStore(context).clearRun()
    publish(BurnStatus.IDLE)
  }

  private fun cancelJob(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) BurnJobService.cancel(context)
  }

  /** Current status, falling back to the saved run when the app has just been reopened. */
  fun currentStatus(context: Context): BurnStatus {
    if (status.phase != Phase.IDLE) return status
    val store = RunStore(context)
    val saved = store.loadRun() ?: return status
    // A run whose job is still queued starts again by itself.
    val queued = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && BurnJobService.isQueued(context)
    return if (queued) saved.status(Phase.WAITING, store.endReason)
    else saved.status(Phase.STOPPED, store.endReason.onceStopped())
  }

  /** Runs the saved run on the calling thread until it ends or [end] is set. Called by the services. */
  fun execute(context: Context, end: RunEnd, onStatus: (BurnStatus) -> Unit) {
    synchronized(runLock) {
      val store = RunStore(context)
      val config = synchronized(this) {
        store.loadRun()?.takeUnless { cancelled }?.also { active = end }
      } ?: return
      // Stands if Android kills the app before the run can record how it ended.
      store.endReason = Reason.STOPPED_BY_SYSTEM
      val result = try {
        burn(context, config, end, onStatus).also { BurnNotification.showFinished(context, it) }
      } catch (e: Exception) {
        Log.e("BurnEngine", "The run crashed", e)
        end.set(Phase.STOPPED, Reason.STOPPED_BY_SYSTEM)
        val (phase, reason) = end.get()!!
        (store.loadRun() ?: config).status(phase, reason)
      }
      synchronized(this) {
        active = null
        // The user may have stopped the run just after Android decided to start it again later.
        val stopped = cancelled && result.phase == Phase.WAITING
        settle(context, if (stopped) result.copy(phase = Phase.STOPPED, reason = Reason.STOPPED_BY_USER) else result)
      }
    }
  }

  private fun burn(
    context: Context, config: BurnConfig, end: RunEnd, onStatus: (BurnStatus) -> Unit,
  ): BurnStatus {
    val store = RunStore(context)
    BurnNotification.clearFinished(context)
    val url = try {
      URL(config.sourceUrl)
    } catch (e: MalformedURLException) {
      end.set(Phase.FAILED, Reason.NOT_A_SOURCE)
      val (phase, reason) = end.get()!!
      return config.status(phase, reason)
    }
    val tally = RunTally(config.initialBytes)
    return GiveController.whileBurning(context, isWanted = { !end.isSet }) {
      NetworkConnector(context, config.network).use { connector ->
        BurnEngine(
          config, DownloadSource(url, connector), UsageMeter(config.initialBytes, ::appTraffic),
          DevicePermit(context, connector),
          onStatus = {
            store.saveUsedBytes(it.usedBytes)
            val usage = tally.next(it)
            store.changeStats { stats -> stats.plus(config.network, usage, runBytes = it.usedBytes) }
            // The end is reported when the service is done with the run, so that it can be continued at once.
            if (!end.isSet) {
              publish(it)
              onStatus(it)
            }
          },
          end = end,
        ).run()
      }
    }
  }

  fun measureSpeed(context: Context, sourceUrl: String, maxBytes: Long, network: NetworkKind): SpeedResult {
    check(active == null) { "A run is already active" }
    val config = BurnConfig(sourceUrl, minOf(maxBytes, SPEED_TEST_MAX_BYTES), null, connections = 4, network = network)
    return GiveController.whileBurning(context) {
      val started = System.nanoTime()
      val result = NetworkConnector(context, network).use { connector ->
        SpeedTest(config, DownloadSource(URL(sourceUrl), connector), DevicePermit(context, connector), ::appTraffic).run()
      }
      val usage = Usage(result.usedBytes, (System.nanoTime() - started) / 1_000_000)
      RunStore(context).changeStats { it.plus(network, usage) }
      result
    }
  }

  /** Android's own count of the app's traffic, or null when the phone does not keep one. */
  fun appTraffic(): Long? {
    val received = TrafficStats.getUidRxBytes(Process.myUid())
    val sent = TrafficStats.getUidTxBytes(Process.myUid())
    return if (received < 0 || sent < 0) null else received + sent
  }

  private fun BurnConfig.status(phase: Phase, reason: Reason? = null) =
    BurnStatus(phase, initialBytes, targetBytes, 0, reason, network)

  /** Saves and reports how the run ended, or what it is waiting for. */
  private fun settle(context: Context, new: BurnStatus) {
    val store = RunStore(context)
    val reason = new.reason
    if (reason == null) store.clearRun() else store.endReason = reason
    publish(new)
  }

  private fun publish(new: BurnStatus) {
    status = new
    listener?.invoke(new)
  }
}
