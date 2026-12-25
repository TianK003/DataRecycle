# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

DataRecycle is an Android app that uses up a chosen amount of mobile data or Wi-Fi. The local folder may still be called `DataWaste`, the project's first name.

## Commands

```bash
npm run check                                              # types, lint and app tests
npx jest -t "part of a test name"                          # one app test
npm run assets                                             # re-render icons from assets/source
npm run prebuild                                           # generate android/ (never commit it)
cd modules/burn-engine/core-tests && ./gradlew test        # engine tests, needs only a JDK
cd modules/burn-engine/core-tests && ./gradlew test --tests '*respects the speed limit*'
cd worker && npm test                                      # source tests
```

GitHub Actions compiles the Android code and builds the APK. With the secrets `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD` it signs it as `DataRecycle`, otherwise the artifact is `DataRecycle-test`. For every release, raise `version` and `versionCode` in `app.json`: Android refuses to install an older `versionCode` over a newer one. The main development machine also has an Android SDK and an
emulator in `%LOCALAPPDATA%\Android\Sdk`: set `ANDROID_HOME` to it for local builds.

## Product decisions

- v1 is **Burn mode**: use up to 100 GB as fast as the user allows, from a source they host. For the user and friends, installed directly from GitHub.
- A run uses the network picked on the home screen and never the other one. Roaming and metered Wi-Fi, such as phone hotspots, are refused. Every new run is confirmed first.
- A phone restart clears the unfinished run and all settings except the source link. Statistics stay.
- **Give mode** is 0.2.0: spend data slowly on one cause at a time, within monthly allowances for mobile data and Wi-Fi. Only
  over the network the phone is using. After a phone restart it waits for the user. Spec:
  `docs/superpowers/specs/2026-12-25-give-mode-design.md`.
- The licence is PolyForm Noncommercial 1.0.0: commercial use needs the user's permission. F-Droid will not accept it, so the user must decide on a free licence before publishing there. Do not change it without asking.
- Then publish on F-Droid as open source. iOS is not planned.

## Stack

- Expo SDK 58 (React Native, TypeScript) for the UI
- A local Expo module in Kotlin, `modules/burn-engine`, for the engine. Use Modules API 1.0: 2.0 is in beta and documented for SDK 59+.
- A Cloudflare Worker with R2, in `worker/`, as the data source
- GitHub Actions builds the APK

## Architecture

Screens call the Expo module, which calls `BurnController`. The controller saves the run and starts a background service, which runs `BurnEngine`. Status flows back twice a second to the screen and the saved run. The notification follows about every 3 seconds, because each update restarts its animation. The UI keeps no run state of its own.

`core/` inside the engine is plain Kotlin with no Android imports, so `core-tests/` can test it on a normal JVM.

The engine keeps the statistics, so they stay right while the app is closed. Loop is drawn twice: in `Mascot.tsx` for the app and by `scripts/render-assets.mjs` for the notification. Keep the two alike.

## Constraints

- **Opt-in sources only:** the app refuses servers that do not send `X-DataRecycle-Source: 1`. This stops it being used to flood other people's sites. Do not weaken it.
- **Android background work:** `dataSync` foreground services are limited to 6 hours a day on Android 15+, so Android 14+ uses a user-initiated data transfer job. It must be scheduled while the app is visible. By default Android stops such a job after 12 hours; the run then waits and Android starts it again. Older versions use a foreground service.
- **Mobile network:** `NET_CAPABILITY_NOT_ROAMING` is expected to be rejected in `requestNetwork`, so roaming is checked in the network callback.
- **Byte counting:** `TrafficStats` counters reset at reboot. Per-app counters cover all networks, not just mobile.
- **F-Droid:** free licence, no proprietary libraries (Firebase, Play Services), buildable from source, and usually six months of public development.
- **Cloudflare account:** it also runs the user's other services. Only touch the `datarecycle-source` Worker and the `datarecycle-filler` bucket.
- **Cloudflare terms:** R2 downloads are free, but the terms ban "undue burden" and allow suspension. Keep the source replaceable.

For Give mode:

- A volunteer relay is very uneven: about 0.7 GB a day on average by Tor's figures, but one busy person used 20 MB a minute in a
  test. Android counts about 2.5 times what Snowflake reports.
- `com.netzarchitekten:IPtProxy` contains GPL-3 code, which conflicts with the app's licence. The relay uses Snowflake's own
  BSD-3 proxy library instead. An app can include only one gomobile library.
- `bindProcessToNetwork` does not affect Go code, because Go does not open its connections through Android's C library.
- Burn and Give never run at the same time: Burn counts all of the app's traffic.
- M-Lab speed tests: at most 4 automated tests a day at random times, with informed consent, because the user's IP address is published. Offering incentives is banned.
- Google Play allows proxying only as an app's main purpose.
- Never use charities, research archives or public speed-test servers as filler. It costs them bandwidth.
