package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.provider.Settings
import io.github.tiank003.datarecycle.burnengine.core.give.AllowanceLedger
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStats
import io.github.tiank003.datarecycle.burnengine.core.give.LedgerState
import io.github.tiank003.datarecycle.burnengine.core.give.StartGuard
import io.github.tiank003.datarecycle.burnengine.core.give.StartRecord
import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Remembers everything about Give mode. Unlike [RunStore], it keeps all of it through a phone restart. */
class GiveStore(context: Context) {
  private val prefs = context.getSharedPreferences("give", Context.MODE_PRIVATE)
  private val bootCount = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)

  /** The latest choices, also while Give mode is off. null before the first start, or when they cannot be read. */
  val options: GiveOptions?
    get() {
      val saved = prefs.getString("options", null) ?: return null
      return try {
        val json = JSONObject(saved)
        GiveOptions(
          cause = Cause.of(json.getString("cause")),
          mobileBytes = json.getLong("mobileBytes"),
          wifiBytes = json.getLong("wifiBytes"),
          renewalDay = json.getInt("renewalDay"),
          onlyCharging = json.getBoolean("onlyCharging"),
          shelfBytes = json.getLong("shelfBytes"),
        )
      } catch (e: JSONException) {
        null
      } catch (e: IllegalArgumentException) {
        null
      }
    }

  /** The options while Give mode is on, otherwise null. A cause is never active without the user's agreement. */
  val active: GiveOptions?
    get() = if (prefs.getBoolean("on", false)) options?.takeIf { it.cause in agreements } else null

  /** The phone has restarted since the user last decided to give, or giving keeps ending the app. */
  val needsUser: Boolean get() = prefs.getInt("bootCount", bootCount) != bootCount || startGuard.needsUser

  /** The same one for as long as the app lives. */
  val startGuard: StartGuard
    get() = synchronized(lock) {
      guard ?: StartGuard(
        StartRecord(
          prefs.getBoolean("start.isOpen", false), prefs.getInt("start.deaths", 0), prefs.getInt("start.acceptedDeaths", 0),
        ),
        ::saveStart,
      ).also { guard = it }
    }

  /** Waits until it is on disk, because the app may die right after. */
  private fun saveStart(record: StartRecord) {
    prefs.edit()
      .putBoolean("start.isOpen", record.isOpen)
      .putInt("start.deaths", record.deaths)
      .putInt("start.acceptedDeaths", record.acceptedDeaths)
      .commit()
  }

  fun saveOptions(options: GiveOptions) {
    val json = JSONObject()
      .put("cause", options.cause.id)
      .put("mobileBytes", options.mobileBytes)
      .put("wifiBytes", options.wifiBytes)
      .put("renewalDay", options.renewalDay)
      .put("onlyCharging", options.onlyCharging)
      .put("shelfBytes", options.shelfBytes)
    prefs.edit().putString("options", json.toString()).commit()
  }

  fun turnOn(options: GiveOptions) {
    saveOptions(options)
    prefs.edit().putBoolean("on", true).commit()
    accept()
  }

  fun turnOff() {
    prefs.edit().putBoolean("on", false).remove("nextTestAt").commit()
  }

  /** The user has decided to give, so [needsUser] is false until something happens again. */
  fun accept() {
    prefs.edit().putInt("bootCount", bootCount).commit()
    startGuard.accept()
  }

  val agreements: Set<Cause>
    get() = prefs.getStringSet("agreements", emptySet())!!.let { ids -> Cause.entries.filter { it.id in ids }.toSet() }

  fun agree(cause: Cause) = synchronized(lock) {
    prefs.edit().putStringSet("agreements", (agreements + cause).map { it.id }.toSet()).apply()
  }

  /** This month's use up to the last [saveLedger], for a month that renews on [renewalDay] from now on. */
  fun ledger(renewalDay: Int): AllowanceLedger {
    val state = LedgerState(
      LocalDate.ofEpochDay(prefs.getLong("ledger.month", 0)),
      prefs.getLong("ledger.mobileUsed", 0),
      prefs.getLong("ledger.wifiUsed", 0),
      if (prefs.contains("ledger.laterStart")) LocalDate.ofEpochDay(prefs.getLong("ledger.laterStart", 0)) else null,
    )
    return AllowanceLedger(state, prefs.getInt("ledger.renewalDay", renewalDay), LocalDate::now)
      .apply { renewOn(renewalDay) }
  }

  /** Waits until the ledger is on disk, along with any statistics, so that a crash right after loses nothing. */
  fun saveLedger(ledger: AllowanceLedger) {
    val state = ledger.state
    val edit = prefs.edit()
    if (state.laterStart == null) edit.remove("ledger.laterStart")
    else edit.putLong("ledger.laterStart", state.laterStart.toEpochDay())
    edit
      .putLong("ledger.month", state.monthStart.toEpochDay())
      .putLong("ledger.mobileUsed", state.mobileUsed)
      .putLong("ledger.wifiUsed", state.wifiUsed)
      .putInt("ledger.renewalDay", ledger.renewalDay)
      .commit()
  }

  val stats: GiveStats
    get() = GiveStats(
      mobileBytes = prefs.getLong("stats.mobileBytes", 0),
      wifiBytes = prefs.getLong("stats.wifiBytes", 0),
      peopleHelped = prefs.getLong("stats.peopleHelped", 0),
      testsDone = prefs.getLong("stats.testsDone", 0),
      libraryDownloaded = prefs.getLong("stats.libraryDownloaded", 0),
      libraryUploaded = prefs.getLong("stats.libraryUploaded", 0),
    )

  /** The session and the causes change these from different threads, so only one change is made at once. */
  fun changeStats(change: (GiveStats) -> GiveStats) = synchronized(lock) {
    val new = change(stats)
    prefs.edit()
      .putLong("stats.mobileBytes", new.mobileBytes)
      .putLong("stats.wifiBytes", new.wifiBytes)
      .putLong("stats.peopleHelped", new.peopleHelped)
      .putLong("stats.testsDone", new.testsDone)
      .putLong("stats.libraryDownloaded", new.libraryDownloaded)
      .putLong("stats.libraryUploaded", new.libraryUploaded)
      .apply()
  }

  /** When the latest science tests started, in milliseconds since 1970, oldest first. */
  val testTimes: List<Long>
    get() = try {
      val saved = JSONArray(prefs.getString("testTimes", "[]"))
      List(saved.length()) { saved.getLong(it) }
    } catch (e: JSONException) {
      emptyList()
    }

  /** Saved before it returns, because M-Lab's limit of tests a day must hold even if the app is killed right after. */
  fun addTestTime(millis: Long) {
    synchronized(lock) {
      val times = (testTimes + millis).takeLast(KEPT_TEST_TIMES)
      prefs.edit().putString("testTimes", JSONArray(times).toString()).commit()
    }
  }

  /** When the next science test is due, in milliseconds since 1970. Set by [ScienceJob]. */
  var nextTestAt: Long?
    get() = prefs.getLong("nextTestAt", 0).takeIf { it > 0 }
    set(value) = prefs.edit().putLong("nextTestAt", value ?: 0).apply()

  private companion object {
    const val KEPT_TEST_TIMES = 20
    val lock = Any()
    var guard: StartGuard? = null
  }
}
