package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus

class GiveStartOptions : Record {
  @Field val cause: String = ""
  @Field val mobileBytes: Double = 0.0
  @Field val wifiBytes: Double = 0.0
  @Field val renewalDay: Int = 1
  @Field val onlyCharging: Boolean = false
  @Field val shelfBytes: Double = 0.0
}

class GiveModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("GiveEngine")

    Events("onGiveStatus")

    OnCreate {
      GiveController.listener = { sendEvent("onGiveStatus", it.toMap()) }
    }

    OnActivityEntersForeground {
      GiveController.appOpened(context)
    }

    OnActivityEntersBackground {
      GiveController.appClosed()
    }

    OnDestroy {
      GiveController.listener = null
      GiveController.appClosed()
    }

    Function("getStatus") {
      GiveController.currentStatus(context).toMap()
    }

    Function("getOptions") {
      GiveController.options(context)?.let {
        mapOf(
          "cause" to it.cause.id,
          "mobileBytes" to it.mobileBytes.toDouble(),
          "wifiBytes" to it.wifiBytes.toDouble(),
          "renewalDay" to it.renewalDay,
          "onlyCharging" to it.onlyCharging,
          "shelfBytes" to it.shelfBytes.toDouble(),
        )
      }
    }

    Function("getStats") {
      val stats = GiveController.stats(context)
      mapOf(
        "mobileBytes" to stats.mobileBytes.toDouble(),
        "wifiBytes" to stats.wifiBytes.toDouble(),
        "peopleHelped" to stats.peopleHelped.toDouble(),
        "testsDone" to stats.testsDone.toDouble(),
        "libraryDownloaded" to stats.libraryDownloaded.toDouble(),
        "libraryUploaded" to stats.libraryUploaded.toDouble(),
      )
    }

    Function("saveOptions") { options: GiveStartOptions ->
      GiveController.saveOptions(context, options.toOptions())
    }

    Function("start") { options: GiveStartOptions ->
      GiveController.start(context, options.toOptions())
    }

    Function("stop") {
      GiveController.stop(context)
    }

    Function("resume") {
      GiveController.resume(context)
    }

    Function("agree") { cause: String ->
      GiveController.agree(context, Cause.of(cause))
    }

    Function("getAgreements") {
      GiveController.agreements(context).map { it.id }
    }

    Function("relayCountry") {
      "ok"
    }

    Function("libraryBytes") {
      0.0
    }

    AsyncFunction("deleteLibrary") {
    }

    Function("isBatteryExempt") {
      GiveDevice.isBatteryExempt(context)
    }

    Function("askBatteryExemption") {
      GiveDevice.askBatteryExemption(context)
    }
  }

  private fun GiveStartOptions.toOptions() = GiveOptions(
    cause = Cause.of(cause),
    mobileBytes = mobileBytes.toLong(),
    wifiBytes = wifiBytes.toLong(),
    renewalDay = renewalDay,
    onlyCharging = onlyCharging,
    shelfBytes = shelfBytes.toLong(),
  )

  private fun GiveStatus.toMap() = mapOf(
    "phase" to phase.id,
    "cause" to cause?.id,
    "reason" to reason?.id,
    "network" to network?.id,
    "bytesPerSecond" to bytesPerSecond.toDouble(),
    "mobileUsed" to mobileUsed.toDouble(),
    "wifiUsed" to wifiUsed.toDouble(),
    "helpingNow" to helpingNow,
    "nextTestAt" to nextTestAt?.toDouble(),
  )
}
