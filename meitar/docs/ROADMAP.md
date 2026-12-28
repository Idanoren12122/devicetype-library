# Roadmap

Nothing here is presented as available in the app.

| Next | Needs |
|---|---|
| Measure meal-photo accuracy with weighed plates (`scripts/eval-meals.mjs`) | A vision API key and about 40 weighed, consented photos |
| Real-device round on iPhone: install, push, HEIC, keyboard, timer after lock | A physical iPhone and the public address |
| Apple Health import (sleep, weight, steps, workouts) | Native app with HealthKit; per-type permission; source id on each record to prevent duplicates |
| Apple Watch set logging, Live Activity for rest | Native app |
| Import from wearables | Vendor APIs and accounts; the same source-id rule |
| Technique video review | Separate consent, storage and an accuracy study first |

## Apple Health and Watch: what each path gives

| | Now, installed from Safari | A thin native shell around this app | A full native app with a Watch app |
|---|---|---|---|
| Sleep, weight and steps from Apple Health | No. Safari gives web apps no access to HealthKit; values are typed in | Yes, read with permission per type | Yes |
| Rest alert while the phone is locked | Only by push from a published server | Yes, a local notification without a server | Yes, and on the lock screen as a Live Activity |
| Logging from the watch | No | No | Yes |
| Complexity | Done | Medium: a shell, a bridge to HealthKit, store review | High: a second interface to build and keep |
| Cost | None | Apple Developer Program, a yearly fee, and a Mac to build on | The same, and far more work |

**Suggestion:** use the app for some weeks first. If typing in sleep and weight, or missed rest alerts, turn out to be the real annoyance, a thin shell solves both. Nothing native was started; it needs the owner's decision.

**Path to native:** keep `src/shared` as is, wrap or rebuild the UI, sync through the same API.
