package io.github.tiank003.datarecycle.burnengine

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import io.github.tiank003.datarecycle.burnengine.core.NetworkKind
import io.github.tiank003.datarecycle.burnengine.core.give.GiveCause
import io.github.tiank003.datarecycle.burnengine.core.give.Ndt7
import io.github.tiank003.datarecycle.burnengine.core.give.ScienceCause
import io.github.tiank003.datarecycle.burnengine.core.give.isTestAllowed
import java.net.InetAddress
import okhttp3.Dns
import okhttp3.OkHttpClient

/** Connects [ScienceCause] to Android. */
fun scienceCause(context: Context, bytesLeft: (NetworkKind) -> Long): GiveCause {
  val store = GiveStore(context)
  return ScienceCause(
    connect = { context.getSystemService(ConnectivityManager::class.java)!!.activeNetwork?.let { ndt7(context, it) } },
    bytesLeft = bytesLeft,
    begin = {
      val now = System.currentTimeMillis()
      isTestAllowed(now, store.testTimes).also { if (it) store.addTestTime(now) }
    },
  )
}

/** Stays on [network], so that the upload never starts on mobile data when Wi-Fi is lost after the download. */
private fun ndt7(context: Context, network: Network): Ndt7 {
  val client = OkHttpClient.Builder()
    .socketFactory(network.socketFactory)
    .dns(object : Dns {
      override fun lookup(hostname: String): List<InetAddress> = network.getAllByName(hostname).toList()
    })
    .build()
  return Ndt7(client, context.packageManager.getPackageInfo(context.packageName, 0).versionName!!)
}
