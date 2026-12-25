package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import io.github.tiank003.datarecycle.burnengine.core.give.Cause
import io.github.tiank003.datarecycle.burnengine.core.give.GiveOptions
import io.github.tiank003.datarecycle.burnengine.core.give.GivePhase
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStats
import io.github.tiank003.datarecycle.burnengine.core.give.GiveStatus

/** The single place that starts, stops and reports on giving. Shared by the module, the service and the job. */
@Suppress("UNUSED_PARAMETER")
object GiveController {
  @Volatile var listener: ((GiveStatus) -> Unit)? = null

  fun currentStatus(context: Context) = GiveStatus(GivePhase.OFF)

  fun options(context: Context): GiveOptions? = null

  fun stats(context: Context) = GiveStats()

  fun start(context: Context, options: GiveOptions) = Unit

  fun stop(context: Context) = Unit

  /** Carries on after a phone restart. */
  fun resume(context: Context) = Unit

  fun agree(context: Context, cause: Cause) = Unit

  fun agreements(context: Context): Set<Cause> = emptySet()

  /** Stops giving for as long as [block] runs, because Burn mode counts all of the app's traffic. */
  fun <T> whileBurning(context: Context, block: () -> T): T = block()
}
