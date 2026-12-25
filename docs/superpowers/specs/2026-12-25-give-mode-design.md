# Give mode: donate data to a cause

Date: 2026-12-25. Status: approved. Release: 0.2.0. It adds to the [Burn mode design](2026-12-23-burn-mode-design.md) and
the [Wi-Fi and fun design](2026-12-24-wifi-and-fun-design.md), which still describe Burn mode.

**Why:** Burn mode uses up data by throwing it away. Give mode spends it on something useful. The user picks a cause, Loop
dresses for the job, and the app helps in the background for weeks within a monthly allowance. It is for the user and
friends, installed from GitHub.

Real causes use far less data than Burn mode, so Burn mode stays the way to use up large amounts. Every cause shows its
expected data before it starts.

## Not in this release

Rescued public data (SciOp), Wehe, OONI, giving mobile data while the phone is on Wi-Fi, several causes at once, iOS.

## The causes

One cause is active at a time. The daily figures are estimates.

| | Open internet relay | Internet science | Free library |
|---|---|---|---|
| Project | Snowflake (Tor) | M-Lab ndt7 speed tests | Kiwix files over BitTorrent |
| Helps | People in censored countries reach Tor | Researchers study internet quality | People get offline Wikipedia and medical guides |
| Data a day | Very uneven: from almost nothing to several GB | 0.5 GB at 60 Mbps, several GB on very fast lines | 0.05-0.5 GB |
| Built with | Own small library around Snowflake's BSD-3 code | Own Kotlin client on OkHttp (Apache-2.0) | jlibtorrent (MIT) |
| Runs as | Foreground service | Scheduled job, without a permanent notification | Foreground service |
| The agreement says | Tor's servers, the person helped, servers of Google and BlackBerry that connect the two, and the internet provider see the IP address. Websites do not. One busy person can use about 1 GB an hour | The IP address and results are published | The IP address and the shared files are public. Some carriers ban BitTorrent, even for legal files |

### Rules per cause

- **Relay:** off when the SIM or network country is IR, AF, CN, RU, BY, TM or MM, with a warning in HK. One person at a time
  on mobile data, five on Wi-Fi. A new run starts only once the library reports that the old one is really over, because
  Snowflake can crash when restarted before that. It uses only the connection that the phone is using, and the library's log is
  thrown away, because it contains the addresses of the people helped.
- **Science:** at most 4 tests in any 24 hours, after random exponential waits averaging 6 hours, between 36 minutes and 15
  hours. That is about 3 a day. A test that is due while Loop rests is skipped, and a new wait is drawn. A test is never cut
  short to save data, because M-Lab would store a wrong speed. Instead it starts only with 350 MB of allowance left, and
  the upload half runs only when 13 seconds at the measured speed fit into the rest. Nothing about the device, plan or signal
  is sent. **No badges, streaks or rewards**, because M-Lab bans incentives. The agreement links to our privacy policy and
  M-Lab's, says that the IP address, time and results are public forever, and asks for an age of 16 or more.
- **Library:** only files on a list in the app. They are downloaded on Wi-Fi only, from other people and never from Kiwix's
  own servers, then shared on both networks. The shelf holds 1, 2, 5 or 10 GB. A file stays for at least 30 days, so that the
  phone gives back more than it took. The user sees that ratio and can delete the files.

## What the user sees

The user picked these from animated drafts on 2026-12-25: **Loop's house** as the home screen, and Loop as a **lifeguard**
(relay), a **professor** (science) and a **bookworm** (library).

1. **The house** is the home screen. Every cause is a room with Loop in its outfit, what the cause does and the expected data
   a day. Burn is the ground floor. Loop has the colour of the network that the phone is using. Buttons on the roof lead to
   Statistics and to Give's settings.
2. **Agreement**, once per cause before the first start: what happens, who sees the IP address, the risks and the allowances.
3. **Allowances:** mobile data and Wi-Fi each have their own per month, "Off" included, and there is one renewal day. They are
   prefilled with 5 GB and 50 GB.
4. **On duty:** the room of the active cause opens and fills most of the house, with its animated scene, what is happening, the
   month's use and **Stop giving**. Loop is at work, "Ready to help" when nobody needs help, or asleep with the reason. Quiet
   hours must not look broken. The other rooms shrink to one line each, and tapping one leads to that cause.
5. **The Burn floor** opens today's Burn screen, unchanged, with its own Mobile data / Wi-Fi switch and settings, plus a way back
   to the house. The app opens on that screen when there is a Burn run, finished or not, and on the house otherwise.
6. **Statistics:** data given per network, people helped, tests done and the library's ratio, apart from Burn's.
7. **Notification:** Loop in its outfit and a Stop button, for the relay and the library. Science shows one only during a test.

Rejected drafts: lighthouse keeper, secret agent, scientist, astronaut, librarian, postman, a Burn / Give switch on top, and
tabs at the bottom.

## When Loop rests

Loop rests, says why and carries on by itself when it can:

no network; roaming; Wi-Fi that Android knows to be metered; a VPN; Data Saver, on mobile data; the allowance for this network
is off or used up; the phone is hot; the battery is below 30% and not charging; "only while charging" is on and it is not; a
Burn run or speed test is active; the relay is in a country where it is off; the project cannot be reached.

- **Networks:** Loop gives only over the network that the phone itself is using, against that network's allowance.
- **Phone restart:** the cause, agreement, allowances and statistics are kept, but nothing is given until the user taps
  **Carry on** in a notification or in the app. After an app update giving carries on by itself.
- **Allowance month:** it starts on the renewal day, 1 to 31, or on the last day of a shorter month. Downloads and uploads
  both count.

## How it is built

`GiveController` sits beside `BurnController` and runs one `GiveCause`. `GiveService` keeps the relay and the library alive,
`ScienceJob` runs the tests. Status flows to the screens as in Burn mode, and the UI keeps no state of its own. Everything
that needs no Android goes into `core/give/` and is tested on a normal JVM.

- **Never at the same time as Burn.** Burn counts all of the app's traffic, so Give traffic would end a run early and inflate
  its statistics. Burn runs and speed tests stop Give and wait for that before they start counting. A running science test
  may finish first, which takes up to 30 seconds.
- **Service type `specialUse`.** It has no time limit, and `dataSync` is capped at 6 hours a day on Android 15+.
- **Passive network callback.** `requestNetwork` would keep mobile data awake for days. Every change of network stops the
  cause, checks the rules and starts it again.
- **Counting:** differences of Android's own counter for the app while Give is on, saved every 10 seconds.
- **`GiveStore`** keeps Give's data through a restart. `RunStore` keeps clearing Burn's.
- **One process.** Several would isolate crashes in the native libraries, but need messaging and safe shared storage.

## Approaches considered

- **Relay library:** our own wrapper (chosen), or IPtProxy, which contains GPL-3 code and so conflicts with the app's licence.
- **Science:** our own client (chosen), M-Lab's Android client, which is from 2021, or OONI, whose engine is GPL-3.
- **BitTorrent:** jlibtorrent (chosen, current), or libtorrent4j, which is on Maven Central but lacks later security fixes.
- **Staying alive:** a `specialUse` service (chosen), a user-initiated job, which is meant for transfers that end, or
  `dataSync`, which is capped.
- **Networks:** the one in use (chosen by the user), or both at once, which costs battery and needs a patched relay.

## Risks

- **Little traffic on mobile data:** carriers often share one address between many phones, which gets in the way of relays
  and BitTorrent.
- **Bigger APK** because of two native libraries.
- **Phone makers** such as Xiaomi stop background apps whatever the app does. The app explains the battery settings once.
- **Projects can change their rules.** Each cause is separate, so one can be removed without touching the others.
- **F-Droid:** the licence already blocks it, and jlibtorrent's Maven host is not on its approved list.

## Testing

- Core logic: unit tests, including allowance months, rest rules, test times over 10,000 simulated days and ndt7 against a
  mock server
- App: full flows with a fake engine
- Relay library: Go tests, and one real client on the emulator
- The Android parts: by hand on an emulator, then on the user's phone, in `docs/device-test.md`
