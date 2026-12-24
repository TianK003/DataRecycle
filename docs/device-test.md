# Device test

## On an emulator

2026-12-24, Android 16 (API 36) virtual phone with simulated 5G and Wi-Fi, using CI builds and a real Cloudflare source.

| # | Test | Result |
|---|---|---|
| 1 | Open the app for the first time | Pass. Loop moves and asks for a source |
| 2 | Paste a normal website link and check speed | Pass. "That link is not a DataRecycle source" |
| 3 | Check speed on the real source with Wi-Fi on | Pass. 40 MB over mobile data, 0 MB over Wi-Fi |
| 4 | Use 1 GB | Pass. Stops at 1.0 GB. The app counted 819 MB for the last part, Android's network counter 823 MB (0.5% apart) |
| 5 | Top speed 10 Mbps, and 50% share | Pass. 10 Mbps, and 24 of 48 Mbps |
| 6 | Screen off during a run | Pass, but only checked for a short time |
| 7 | Turn mobile data off, then on, with and without Wi-Fi | Pass. Waits, then carries on by itself |
| 8 | Swipe the app away | Pass. Carries on |
| 10 | Stop, then carry on | Pass. Same amount and speed limit |
| 11 | "Remove animations" | Pass. Loop freezes at once. Particles not checked separately |
| 12 | Notification in light and dark mode, with large text | Pass. All four eating frames play |
| 13 | Let a run finish with the app closed | Pass. A second notification says so, and the app shows confetti |
| - | Change the source's key during a run | Pass. Fails with a reason, then carries on with the new link |
| - | Update the app during a run | Pass. Carries on by itself |
| - | Overheating and battery at 14%, simulated | Pass. Pauses, and stops |
| - | Wi-Fi: check speed and run with mobile data on | Pass. 0 MB over mobile data. Loop is blue in the app and the notification |
| - | Turn Wi-Fi off during a Wi-Fi run, with 5G available | Pass. Waits, uses no mobile data, and carries on when Wi-Fi is back |
| - | Mark the Wi-Fi as metered during a run | Pass. Waits, then carries on once it is unmetered |
| - | Mobile run of 1 GB with Wi-Fi on | Pass. 1,013 MB over mobile data, 0.4 MB over Wi-Fi |
| - | Restart the phone during a run | Pass. The run and settings are gone, the link and statistics are kept |
| - | Update from the first test build with an unfinished run | Pass. The run is still there, as a mobile data run |
| - | Statistics after two runs | Pass. They match what the runs used |
| - | Kart, data rain and confetti | Pass. About 60 frames a second |

Not tested here: roaming (the emulator does not simulate it), a VPN, Android 8 to 15, runs longer than 15 minutes, and how
the carrier counts the data.

## On a phone

2026-12-24, Samsung Galaxy S24 Ultra (SM-S928B/DS), Android 17, test build of 209f95a. Tested by the owner; empty rows were
not reported. The later build of 632c927, with Wi-Fi mode and the other additions, "works as intended" according to the
owner, without results for each row.

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | Open the app for the first time | Loop bounces and asks for a source | |
| 2 | Paste a normal website link and check speed | "That link is not a DataRecycle source" | |
| 3 | Paste the real link with Wi-Fi on, check speed | A speed and time estimate. Android's data usage screen shows mobile use, not Wi-Fi | Pass. Only mobile data was used |
| 4 | Use 1 GB with the app open | Reaches 1.0 GB, then confetti. Android's own count is within 5% | Pass |
| 5 | Set the top speed to 10 Mbps and start | Speed settles near 10 Mbps | Pass |
| 6 | Start, then lock the phone for 10 minutes | Still running, notification up to date, Loop chews in it | |
| 7 | Turn mobile data off, then on | Waits, then carries on by itself | Pass |
| 8 | Start, then swipe the app away | Carries on, or can be carried on after reopening | Pass |
| 9 | Start, restart the phone, open the app | Loop is hungry again. Only the link and the statistics are left | Passes on the emulator |
| 10 | Stop, then carry on | Continues from the same amount with the same speed limit | Pass |
| 11 | Turn on "Remove animations" in Android | Loop stays still in the app and the notification, no particles | |
| 12 | Expand and collapse the notification in light and dark mode, with large text | Readable, Loop is not cut off | |
| 13 | Let a run finish with the app closed | A second notification shows Loop with confetti. Tapping it opens the app | Pass |
| 14 | Run a large target (20 GB or more) | Finishes. Note the time, heat and any pauses | Not run yet |
| 15 | Start with a VPN on | Runs, or fails with a clear reason | Not run yet |
| 16 | Switch to Wi-Fi, check speed and use 1 GB with mobile data on | Loop is blue, also in the notification. Android shows Wi-Fi use only | |
| 17 | Switch to Wi-Fi while connected to another phone's hotspot | "No Wi-Fi", unless Android does not know that it is a hotspot | |
| 18 | Turn Wi-Fi off during a Wi-Fi run, then on | Waits without using mobile data, then carries on by itself | |
| 19 | Tap "Use", then "Not now" | Nothing starts | |
| 20 | Compare the statistics before and after a run | Data, runs and time go up by what the run used | |
