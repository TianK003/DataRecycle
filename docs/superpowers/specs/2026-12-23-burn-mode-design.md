# DataRecycle v1: Burn mode design

Date: 2026-12-23. Status: awaiting approval.

![Loop, the mascot](../../design/loop.png)

## Goal

An Android app that uses up a chosen amount of mobile data, up to 100 GB, as fast as the user allows. It is for the user
and friends, installed directly from GitHub. Give mode (good causes) follows as a separate project, then F-Droid.

## Not in v1

- Give mode, uploads, iOS, app stores, accounts, analytics
- Pacing a run to end at an exact time. "Finish within" only warns.

## User flow

1. First launch: Loop, the mascot, asks for a data source. The user pastes a link in Settings.
2. **Check speed** downloads for up to 8 seconds or 200 MB. The result shows the time needed for the target. The data
   used counts towards the target.
3. **Use 50 GB** starts the run. It carries on with the app closed and shows progress in a notification.
4. The run ends when the target is reached, the user stops it, or something fails. An unfinished run can be carried on
   later, even after a restart, with its original target and speed limit.

## Settings

| Setting | Choices | Default |
|---|---|---|
| How much to use | 1, 5, 10, 20, 50, 100 GB | 10 GB |
| Top speed | No limit, 5, 10, 25, 50, 100 Mbps | No limit |
| Share of your connection | 25, 50, 75, 100% of measured speed | 100% |
| Finish within | Any time, 1, 3, 6, 12, 24 h | Any time |
| Source link | An `https://` link | Empty |

The stricter of top speed and share applies. 1 GB is 1,000,000,000 bytes, as carriers count it.

## Architecture

| Part | Where | Job |
|---|---|---|
| Screens | `App.tsx`, `src/` | React Native UI. Holds no run state of its own; it shows what the engine reports. |
| Engine core | `modules/burn-engine/android/.../core` | Plain Kotlin: budget, speed limit, retries, status. No Android imports, so it is tested on a normal JVM. |
| Android wrapper | `modules/burn-engine/android/...` | Mobile network, battery, heat, background services, saved run, Expo module. |
| Source | `worker/` | Cloudflare Worker that serves one 100 MB random file from R2 to people with the key. |

Data flow: a screen calls the Expo module, which calls `BurnController`. The controller saves the run and starts a
background service. The service runs `BurnEngine`, which reports a status twice a second to the screen, the
notification and the saved run.

### Background work

- Android 14 and newer: a user-initiated data transfer job. It has no fixed time limit, unlike `dataSync` foreground
  services, which Android 15 caps at 6 hours a day.
- Android 8 to 13: a foreground service, which has no such cap there.

### Rules the engine enforces

- **Mobile data only.** It asks Android for the mobile network and binds its connections to it, even on Wi-Fi.
  Roaming counts as no network.
- **Opt-in sources only.** It refuses any server that does not send `X-DataRecycle-Source: 1`, and does not follow
  redirects. Without this, the app could be used to flood other people's websites.
- **At most 8 connections.** The app uses 4.
- **Heat:** pauses at Android's "severe" thermal level (Android 10+). **Battery:** stops below 15% unless charging.
- **Counting:** uses the larger of bytes read and Android's own counter for the app, which includes overhead. The
  carrier's count can still differ slightly.

### Errors

| Situation | Result |
|---|---|
| No mobile data, roaming, or too hot | Waits, then carries on by itself |
| HTTP 429, HTTP 5xx or a dropped connection | Retries with growing pauses, fails after 10 in a row |
| Any other HTTP status than 200 | Fails at once: the source refused the link |
| Opt-in header missing | Fails at once: not a source |
| Android ends the service | Keeps the run. Android may restart it, or the user taps **Carry on** |

## Look and feel

Loop is a round green creature with signal bars on its head. It squashes and bounces, munches falling bits of data
during a run, rests when waiting, and gets confetti when full. Tapping it gives a small vibration and a silly line. A
ring around it shows progress, and totals are put in everyday terms such as hours of HD video. Animations are switched
off when the phone asks for reduced motion.

## Choices that affect the future

- **Give mode:** the engine runs any `TrafficSource`. A relay can be added as one that blocks while the relay runs and
  reports its bytes. The Snowflake library cannot be handed a mobile connection directly, so that work will need
  `bindProcessToNetwork`.
- **F-Droid:** needs a free licence, no proprietary libraries, a build from source, and usually six months of public
  development. So: MIT licence, no Expo cloud services or Firebase in the app, public repo from day one. Expo's prebuilt
  modules will need building from source for the F-Droid recipe.
- **App ID:** `io.github.tiank003.datarecycle`. It cannot change after release without users reinstalling.
- **Signing:** APKs shared with friends must be signed with a private key, kept in GitHub secrets and backed up.

## Risks

- Cloudflare's terms do not mention this use, but ban "undue burden" and allow suspension. Use an account with nothing
  important on it. Any server that sends the header can replace it.
- Android may stop a long transfer it considers stuck or unhealthy. The run is saved, and the device test checks this.
- "Unlimited" plans may slow down after heavy use.

## Testing

- Engine core: unit tests, plus runs against a local HTTP server
- App: tests of the logic, components and full flows with a fake engine
- Worker: unit tests of access rules and headers
- Android wrapper: compiled by GitHub Actions, then checked by hand on a real phone, since it depends on real mobile
  data, heat and battery behaviour
