# Wi-Fi mode, statistics and more fun

Approved by the user on 2026-12-24 after the first phone test. It adds to the
[Burn mode design](2026-12-23-burn-mode-design.md) and replaces it where they differ.

**Why:** the app should be more fun to watch, impossible to start by accident, and able to use Wi-Fi, which Give mode will
need later.

## What it does

- **Network switch.** A big switch at the top of the home screen picks mobile data or Wi-Fi. A run keeps the network it
  started with, and the switch is locked while there is a run. The app never moves between networks by itself.
- **Wi-Fi rules.** Same source link. Wi-Fi that Android knows to be metered, such as most phone hotspots, is refused: the run
  waits, like mobile data does while roaming. The question before a run warns about hotspots, because Android does not
  recognise all of them.
- **Wi-Fi Loop.** Pastel blue with pink cheeks, and Wi-Fi waves instead of signal bars. Also in the notification.
- **Question before a run.** It names the amount and the network, and says that the data is thrown away. **Carry on** does
  not ask again, because the user already agreed to that run.
- **Statistics.** Total data, split into mobile data and Wi-Fi, number of runs, time spent downloading and the biggest run.
  Speed tests count towards data and time, but not as runs. Continuing a run does not count as a new one.
- **Phone restart.** The unfinished run is forgotten and all settings except the source link go back to their defaults.
  Statistics are kept. Closing the app, an app update or Android ending the service does not reset anything.
- **Speed test.** Loop races a go-kart. **Skip the test** goes straight to the question. The top speed still applies, but
  a share of the connection cannot be left free without knowing its speed, and the question says so.
- **Eating.** Data rain, varied: drizzle, downpour, big chunks and rain from the sides, all at one
  steady pace. Showers overlap, and nothing holds still or starts again when progress comes in.
- **Confetti.** Two cannons fire from the bottom corners of the screen, twice. Poking a full Loop fires them again.

With "Remove animations" on, Loop and the kart stay still and nothing flies around.

Stop, Carry on and the buttons below them keep their place. During a run, Start over, Settings and Statistics are hidden
but still take up their space, so the screen does not move when it stops.

## How it is built

- `NetworkKind` is part of `BurnConfig` and `BurnStatus`. `NetworkConnector` replaces `CellularConnector`.
- The engine keeps the statistics, so they are right even when the app is closed. The counting is plain Kotlin in `core/`.
- `RunStore` remembers Android's boot count. When it has changed, it forgets the run and the settings.

## Approaches considered

- **Networks:** one connector that takes the network (chosen), or a separate Wi-Fi connector. They would differ in two
  lines.
- **Statistics:** counted by the engine (chosen), or by the screens, which would miss everything while the app is closed.
- **Animations:** the user chose from animated previews. Rejected: sprint, time tunnel, hamster wheel and clock for the
  speed test; cookie, noodles, catching and vacuum for eating; bursts, falling icons and fireworks for confetti; a cloud
  and a router for Wi-Fi Loop.
