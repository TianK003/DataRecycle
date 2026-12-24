package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import io.github.tiank003.datarecycle.burnengine.core.BurnConfig
import io.github.tiank003.datarecycle.burnengine.core.Reason
import org.json.JSONObject

/** Remembers the app settings and the latest unfinished run, so it can be continued later. */
class RunStore(context: Context) {
  private val prefs = context.getSharedPreferences("datarecycle", Context.MODE_PRIVATE)

  var settings: String?
    get() = prefs.getString("settings", null)
    set(value) = prefs.edit().putString("settings", value).apply()

  fun saveRun(config: BurnConfig) {
    val json = JSONObject()
      .put("sourceUrl", config.sourceUrl)
      .put("targetBytes", config.targetBytes)
      .put("connections", config.connections)
    config.maxBytesPerSecond?.let { json.put("maxBytesPerSecond", it) }
    prefs.edit().putString("run", json.toString()).putLong("usedBytes", config.initialBytes)
      .remove("reason").commit()
  }

  fun saveUsedBytes(bytes: Long) = prefs.edit().putLong("usedBytes", bytes).apply()

  /** Why the saved run ended. A run that never got to record a reason was ended by the system. */
  var endReason: Reason
    get() = Reason.entries.find { it.id == prefs.getString("reason", null) } ?: Reason.STOPPED_BY_SYSTEM
    set(value) = prefs.edit().putString("reason", value.id).apply()

  fun loadRun(): BurnConfig? {
    val json = JSONObject(prefs.getString("run", null) ?: return null)
    return BurnConfig(
      sourceUrl = json.getString("sourceUrl"),
      targetBytes = json.getLong("targetBytes"),
      maxBytesPerSecond = if (json.has("maxBytesPerSecond")) json.getLong("maxBytesPerSecond") else null,
      connections = json.getInt("connections"),
      initialBytes = prefs.getLong("usedBytes", 0),
    )
  }

  fun clearRun() = prefs.edit().remove("run").remove("usedBytes").remove("reason").apply()
}
