package io.github.tiank003.datarecycle.burnengine.core.give

/** How safe it is to run a relay in a country. */
enum class RelayCountry { OK, WARN, OFF }

/** [codes] are the countries of the SIM and the network, such as "si". */
@Suppress("UNUSED_PARAMETER")
fun relayCountry(codes: Set<String>): RelayCountry = RelayCountry.OK
