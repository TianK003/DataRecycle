package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.BurnStatus
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.SpeedTestException
import java.net.MalformedURLException

class StartOptions : Record {
  @Field val sourceUrl: String = ""
  @Field val targetBytes: Double = 0.0
  @Field val maxBytesPerSecond: Double? = null
  @Field val connections: Int = 4
  @Field val initialBytes: Double = 0.0
  @Field val network: String = NetworkKind.MOBILE.id
}

class BurnEngineModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BurnEngine")

    Events("onStatus")

    OnCreate {
      BurnController.listener = { sendEvent("onStatus", it.toMap()) }
    }

    OnDestroy {
      BurnController.listener = null
    }

    Function("getStatus") {
      BurnController.currentStatus(context).toMap()
    }

    Function("start") { options: StartOptions ->
      BurnController.start(
        context,
        BurnConfig(
          sourceUrl = options.sourceUrl,
          targetBytes = options.targetBytes.toLong(),
          maxBytesPerSecond = options.maxBytesPerSecond?.toLong(),
          connections = options.connections,
          initialBytes = options.initialBytes.toLong(),
          network = NetworkKind.of(options.network),
        ),
      )
    }

    Function("resume") { sourceUrl: String ->
      BurnController.resume(context, sourceUrl)
    }

    Function("stop") {
      BurnController.stop(context)
    }

    Function("discard") {
      BurnController.discard(context)
    }

    AsyncFunction("measureSpeed") { sourceUrl: String, maxBytes: Double, network: String ->
      try {
        val result = BurnController.measureSpeed(context, sourceUrl, maxBytes.toLong(), NetworkKind.of(network))
        mapOf("bytesPerSecond" to result.bytesPerSecond.toDouble(), "usedBytes" to result.usedBytes.toDouble())
      } catch (e: Exception) {
        val reason = when (e) {
          is SpeedTestException -> e.reason
          is MalformedURLException, is IllegalArgumentException -> Reason.NOT_A_SOURCE
          else -> Reason.SOURCE_UNREACHABLE
        }
        throw CodedException(reason.id, "The speed test failed: ${reason.id}", e)
      }
    }

    Function("getStats") {
      val stats = RunStore(context).stats
      mapOf(
        "mobileBytes" to stats.mobileBytes.toDouble(),
        "wifiBytes" to stats.wifiBytes.toDouble(),
        "runs" to stats.runs.toDouble(),
        "activeSeconds" to stats.activeMillis / 1000.0,
        "biggestRunBytes" to stats.biggestRunBytes.toDouble(),
      )
    }

    Function("loadSettings") {
      RunStore(context).settings
    }

    Function("saveSettings") { json: String ->
      RunStore(context).settings = json
    }
  }

  private fun BurnStatus.toMap() = mapOf(
    "phase" to phase.id,
    "usedBytes" to usedBytes.toDouble(),
    "targetBytes" to targetBytes.toDouble(),
    "bytesPerSecond" to bytesPerSecond.toDouble(),
    "reason" to reason?.id,
    "network" to network.id,
  )
}
