package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.CauseListener
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions

object GiveCauses {
  /** [bytesLeft] tells how much of this month's allowance is left for a network. */
  @Suppress("UNUSED_PARAMETER")
  fun create(context: Context, options: GiveOptions, bytesLeft: (NetworkKind) -> Long): GiveCause = when (options.cause) {
    Cause.RELAY -> NotBuiltYet

    Cause.SCIENCE -> scienceCause(context, bytesLeft)

    Cause.LIBRARY -> NotBuiltYet
  }

  private object NotBuiltYet : GiveCause {
    override fun start(network: NetworkKind, listener: CauseListener) = listener.unavailable()
    override fun stop() = Unit
  }
}
