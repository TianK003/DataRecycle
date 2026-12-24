package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.provider.Settings
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.Reason
import io.github.tiank003.datarecycle.burnengine.core.Stats
import org.json.JSONException
import org.json.JSONObject

/**
 * Remembers the app settings, the statistics and the latest unfinished run, so it can be continued later. A phone restart
 * clears all of it except the source link and the statistics.
 */
class RunStore(context: Context) {
  private val prefs = context.getSharedPreferences("datarecycle", Context.MODE_PRIVATE)

  init {
    synchronized(lock) {
      if (!restartChecked) forgetAfterRestart(Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0))
      restartChecked = true
    }
  }

  private fun forgetAfterRestart(bootCount: Int) {
    val known = prefs.getInt("bootCount", bootCount)
    val edit = prefs.edit().putInt("bootCount", bootCount)
    if (known != bootCount) {
      edit.remove("run").remove("usedBytes").remove("reason")
      val link = try {
        JSONObject(settings ?: "{}").optString("sourceUrl")
      } catch (e: JSONException) {
        ""
      }
      edit.putString("settings", JSONObject().put("sourceUrl", link).toString())
    }
    edit.commit()
  }

  var settings: String?
    get() = prefs.getString("settings", null)
    set(value) = prefs.edit().putString("settings", value).apply()

  fun saveRun(config: BurnConfig) {
    val json = JSONObject()
      .put("sourceUrl", config.sourceUrl)
      .put("targetBytes", config.targetBytes)
      .put("connections", config.connections)
      .put("network", config.network.id)
    config.maxBytesPerSecond?.let { json.put("maxBytesPerSecond", it) }
    prefs.edit().putString("run", json.toString()).putLong("usedBytes", config.initialBytes)
      .remove("reason").commit()
  }

  fun saveUsedBytes(bytes: Long) = prefs.edit().putLong("usedBytes", bytes).apply()

  /** Why the saved run ended, or what it waits for. A run that never recorded a reason was ended by the system. */
  var endReason: Reason
    get() = Reason.entries.find { it.id == prefs.getString("reason", null) } ?: Reason.STOPPED_BY_SYSTEM
    set(value) = prefs.edit().putString("reason", value.id).apply()

  /** The saved run, or null when there is none or it cannot be read. */
  fun loadRun(): BurnConfig? {
    val saved = prefs.getString("run", null) ?: return null
    return try {
      val json = JSONObject(saved)
      BurnConfig(
        sourceUrl = json.getString("sourceUrl"),
        targetBytes = json.getLong("targetBytes"),
        maxBytesPerSecond = if (json.has("maxBytesPerSecond")) json.getLong("maxBytesPerSecond") else null,
        connections = json.getInt("connections"),
        initialBytes = prefs.getLong("usedBytes", 0),
        // Runs saved before Wi-Fi was added have no network.
        network = NetworkKind.of(json.optString("network", NetworkKind.MOBILE.id)),
      )
    } catch (e: JSONException) {
      null
    } catch (e: IllegalArgumentException) {
      null
    }
  }

  fun clearRun() = prefs.edit().remove("run").remove("usedBytes").remove("reason").apply()

  val stats: Stats
    get() = Stats(
      mobileBytes = prefs.getLong("stats.mobileBytes", 0),
      wifiBytes = prefs.getLong("stats.wifiBytes", 0),
      runs = prefs.getLong("stats.runs", 0),
      activeMillis = prefs.getLong("stats.activeMillis", 0),
      biggestRunBytes = prefs.getLong("stats.biggestRunBytes", 0),
    )

  /** The app and the service change these at the same time, so only one change is made at once. */
  fun changeStats(change: (Stats) -> Stats) = synchronized(lock) {
    val new = change(stats)
    prefs.edit()
      .putLong("stats.mobileBytes", new.mobileBytes)
      .putLong("stats.wifiBytes", new.wifiBytes)
      .putLong("stats.runs", new.runs)
      .putLong("stats.activeMillis", new.activeMillis)
      .putLong("stats.biggestRunBytes", new.biggestRunBytes)
      .apply()
  }

  private companion object {
    val lock = Any()

    /** A restart also ends the app, so one check is enough for as long as the app lives. */
    var restartChecked = false
  }
}
