package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import org.json.JSONArray
import org.json.JSONException

/** Remembers everything about Give mode. Unlike [RunStore], it keeps all of it through a phone restart. */
class GiveStore(context: Context) {
  private val prefs = context.getSharedPreferences("give", Context.MODE_PRIVATE)

  /** When the latest science tests started, in milliseconds since 1970, oldest first. */
  val testTimes: List<Long>
    get() = try {
      val saved = JSONArray(prefs.getString("testTimes", "[]"))
      List(saved.length()) { saved.getLong(it) }
    } catch (e: JSONException) {
      emptyList()
    }

  /** Saved before it returns, because M-Lab's limit of tests a day must hold even if the app is killed right after. */
  fun addTestTime(millis: Long) = synchronized(lock) {
    val times = (testTimes + millis).takeLast(KEPT_TEST_TIMES)
    prefs.edit().putString("testTimes", JSONArray(times).toString()).commit()
  }

  /** When the next science test is due, in milliseconds since 1970. Set by [ScienceJob]. */
  var nextTestAt: Long?
    get() = prefs.getLong("nextTestAt", 0).takeIf { it > 0 }
    set(value) = prefs.edit().putLong("nextTestAt", value ?: 0).apply()

  private companion object {
    const val KEPT_TEST_TIMES = 20
    val lock = Any()
  }
}
