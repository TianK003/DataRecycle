package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import io.github.tiank003.datarecycle.burnengine.core.Permit
import io.github.tiank003.datarecycle.burnengine.core.Reason

/** Decides whether the phone is in a fit state to keep going. */
class DevicePermit(context: Context, private val connector: NetworkConnector) : () -> Permit {
  private val battery = context.getSystemService(BatteryManager::class.java)!!
  private val power = context.getSystemService(PowerManager::class.java)!!

  override fun invoke(): Permit = when {
    !battery.isCharging && batteryPercent() in 1 until MIN_BATTERY_PERCENT -> Permit.Stop(Reason.BATTERY_LOW)
    isTooHot(power) -> Permit.Wait(Reason.TOO_HOT)
    !connector.isAvailable -> Permit.Wait(connector.kind.missing)
    else -> Permit.Go
  }

  private fun batteryPercent() = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

  companion object {
    const val MIN_BATTERY_PERCENT = 15

    fun isTooHot(power: PowerManager) =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        power.currentThermalStatus >= PowerManager.THERMAL_STATUS_SEVERE
  }
}
