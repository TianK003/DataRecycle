package io.github.tiank003.datarecycle.burnengine

import android.app.Service
import android.content.Intent
import android.os.IBinder

/** Keeps the relay and the library going while the app is closed. */
class GiveService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null
}
