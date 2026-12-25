package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions

object GiveCauses {
  @Suppress("UNUSED_PARAMETER")
  fun create(context: Context, options: GiveOptions): GiveCause = when (options.cause) {
    Cause.RELAY -> NotBuiltYet

    Cause.SCIENCE -> NotBuiltYet

    Cause.LIBRARY -> NotBuiltYet
  }

  private object NotBuiltYet : GiveCause {
    override fun start(network: NetworkKind, listener: CauseListener) = listener.unavailable()
    override fun stop() = Unit
  }
}
