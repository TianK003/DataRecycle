package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.net.TrafficStats
import android.os.Build
import android.os.Process
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnEngine
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.DownloadSource
import io.github.tiank003.datarecycle.burnengine.core.Phase
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.SpeedResult
import io.github.tiank003.datarecycle.burnengine.core.SpeedTest
import io.github.tiank003.datarecycle.burnengine.core.UsageMeter
import java.net.URL

/** The single place that starts, stops and reports on a run. Shared by the module and the services. */
object BurnController {
  private const val SPEED_TEST_MAX_BYTES = 200_000_000L
  private val runLock = Any()

  @Volatile private var engine: BurnEngine? = null
  @Volatile private var status = BurnStatus.IDLE
  @Volatile private var cancelled = false

  @Volatile var listener: ((BurnStatus) -> Unit)? = null

  fun start(context: Context, config: BurnConfig) {
    check(engine == null) { "A run is already active" }
    cancelled = false
    RunStore(context).saveRun(config)
    publish(BurnStatus(Phase.RUNNING, config.initialBytes, config.targetBytes, 0))
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        BurnJobService.schedule(context, config)
      } else {
        BurnForegroundService.start(context)
      }
    } catch (e: Exception) {
      discard(context)
      throw e
    }
  }

  /** Continues the saved run with the target and speed limit it started with. */
  fun resume(context: Context) {
    start(context, checkNotNull(RunStore(context).loadRun()) { "There is no run to continue" })
  }

  /** Stops the active run but keeps it, so it can be continued. */
  fun stop(context: Context) {
    cancelled = true
    val running = engine
    if (running != null) {
      running.stop(Reason.STOPPED_BY_USER)
    } else {
      cancelJob(context)
      RunStore(context).endReason = Reason.STOPPED_BY_USER
      publish(status.copy(phase = Phase.STOPPED, bytesPerSecond = 0, reason = Reason.STOPPED_BY_USER))
    }
  }

  /** Forgets the latest run, ready for a new one. */
  fun discard(context: Context) {
    check(engine == null) { "Stop the run first" }
    cancelled = true
    cancelJob(context)
    RunStore(context).clearRun()
    publish(BurnStatus.IDLE)
  }

  private fun cancelJob(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) BurnJobService.cancel(context)
  }

  /** The system is taking the service away. The saved run is kept so it can be continued. */
  fun interrupt() {
    engine?.stop(Reason.STOPPED_BY_SYSTEM)
  }

  /** Current status, falling back to the saved run when the app has just been reopened. */
  fun currentStatus(context: Context): BurnStatus {
    if (status.phase != Phase.IDLE) return status
    val store = RunStore(context)
    val saved = store.loadRun() ?: return status
    return BurnStatus(Phase.STOPPED, saved.initialBytes, saved.targetBytes, 0, store.endReason)
  }

  /** Runs the saved run to its end on the calling thread. Called by the services. */
  fun execute(context: Context, onStatus: (BurnStatus) -> Unit) = synchronized(runLock) {
    val store = RunStore(context)
    val config = store.loadRun()
    if (config == null || cancelled) return@synchronized
    BurnNotification.clearFinished(context)
    CellularConnector(context).use { connector ->
      val uid = Process.myUid()
      val meter = UsageMeter(config.initialBytes) {
        val received = TrafficStats.getUidRxBytes(uid)
        val sent = TrafficStats.getUidTxBytes(uid)
        if (received < 0 || sent < 0) null else received + sent
      }
      val current = BurnEngine(
        config, DownloadSource(URL(config.sourceUrl), connector), meter, DevicePermit(context, connector),
        onStatus = {
          store.saveUsedBytes(it.usedBytes)
          publish(it)
          onStatus(it)
        },
      )
      engine = current
      try {
        val result = current.run()
        val reason = result.reason
        if (reason == null) store.clearRun() else store.endReason = reason
        BurnNotification.showFinished(context, result)
      } finally {
        engine = null
      }
    }
  }

  fun measureSpeed(context: Context, sourceUrl: String, maxBytes: Long): SpeedResult {
    check(engine == null) { "A run is already active" }
    val config = BurnConfig(sourceUrl, minOf(maxBytes, SPEED_TEST_MAX_BYTES), null, connections = 4)
    return CellularConnector(context).use { connector ->
      SpeedTest(config, DownloadSource(URL(sourceUrl), connector), DevicePermit(context, connector)).run()
    }
  }

  private fun publish(new: BurnStatus) {
    status = new
    listener?.invoke(new)
  }
}
