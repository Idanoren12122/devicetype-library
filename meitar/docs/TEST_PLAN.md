# Test plan

How each acceptance scenario is checked, and where. Names in quotes are test titles, so `grep -r "title" tests` finds them.

| Suite | Command | Runs against |
|---|---|---|
| Unit | `npm test` | Pure rules, device storage (fake IndexedDB), sync client, coach |
| API | `npm run test:api` | A real `wrangler dev` with a local D1 database; the AI provider, Open Food Facts and USDA are local stand-ins |
| Browser | `npm run build`, then `npx playwright test --trace off` | The production build in Chromium with a phone profile, and the real Worker for accounts and sync |
| WebKit | `npm run build`, then `npm run test:webkit` (Linux: `apt-get install webkit2gtk-driver xvfb`) | The production build in WebKitGTK 2.52, the engine family of Safari |
| Private copy | `npm run build:private`, then `node tests/private/private.mjs` | The copy for one person, with no server: opened in a folder, in a sandboxed frame, under a strict policy, at iPhone width |
| Types, lint, build | `npm run typecheck` · `npm run lint` · `npm run build` | |

`PW_BASE=http://localhost:<port>` points the browser suite at a server that already runs.

## Acceptance scenarios

| # | Scenario | Checked by |
|---|---|---|
| 1 | Beginner and advanced friend with different goals | core "beginner and advanced users get different programs, with nothing personal prefilled"; engine "4–6 to failure is not imposed on others" |
| 2 | Goal change and a missed workout | core "a finished workout moves the queue on; a missed one does not reset it…"; accounts "changing the goal shows the difference first…"; engine "missing workouts does not reset the queue", "goal change keeps exercises" |
| 3 | Closed mid-workout offline, then two reconnects | core "sets survive closing the app offline; the rest timer is restored"; sync "offline edits upload once, however often the connection returns"; unit sync "a lost reply and a double reconnect store each record once…"; API "is idempotent when a push is repeated" |
| 4 | Warm-up, partials, sides, another machine | core "warm-up sets are saved apart from work sets"; engine "partials never count as full reps", "each side counts…", "another machine starts a new baseline", "different machines are never mixed" |
| 5 | Every row of the progression table | engine "double progression 4–6" and "spec table: 4–6 reps, two sets" |
| 6 | Missing body data, or a person the formula does not fit | targets "from nothing to a target…", "tracking and a referral, no numbers", "low weight for height: no fat-loss option"; nutrition "eligibility" |
| 7 | Three goals for the same adult | targets "three goals fit…"; nutrition "worked example: maintain 2,810, lose 2,400, gain 3,020", "the active target is one…" |
| 8 | Training already inside the activity factor | nutrition "training is one explicit part and is never counted twice" |
| 9 | Missing day, odd weigh-in, photo-only log | nutrition "calibration"; targets "a yes holds the target, photos alone never change it", "photo-only logging collects, never proposes" |
| 10 | 200 kcal and 10 g protein per 100 g, half of 150 g | nutrition "half of 150 g…is 150 kcal and 7.5 g"; foods "200 kcal and 10 g protein per 100 g, half of 150 g" |
| 11 | Two photos of one plate, unclear sauce | scan "two angles go in one request and are counted once"; unit scan "two angles of one plate are one food…", "the range is the sum of the item ranges plus a stated tablespoon of oil…" |
| 12 | Hebrew label per 100 ml without iron | scan "a Hebrew label per 100 ml: missing iron stays missing" |
| 13 | Corrected amount, double approval | scan "corrections recalculate locally; ten taps add one meal; undo brings the review back" |
| 14 | Photo offline, provider failure, denied camera | scan "offline: the photo waits only on this device…", "failures explain themselves and never touch the diary", "denied camera: typed digits still work…" |
| 15 | Shared program, account switch, cancelled invitation | accounts "a shared program carries its structure only…", "invitations: create, copy, cancel"; sync "accounts on one device never see each other"; API "what a shared program can carry", "stops working the moment an invitation or share is withdrawn" |
| 16 | Missing study, AI off | coach unit "evidence comes only from the library", "citations outside the library are flagged"; core "the core works with every network call failing"; API "without optional secrets" |
| 17 | Export, restore, delete | unit backup; accounts "backup: preview first, nothing twice, damaged file refused", "deleting the account needs the password and empties server and device"; API "exports everything and then removes it" |
| 18 | iPhone with an open keyboard and large text | a11y "enlarged text and an open keyboard: save stays reachable…", "large text does not break any screen". **Emulated only** |
| 19 | Two users cannot read each other's data | API "keeps two accounts apart even when they use the same ids", "has no way to reach the records of a person" |
| 20 | A program change keeps history | core "a program version can be restored"; accounts "changing the goal … keeps the old program and can be undone" |
| 21 | The coach never invents a load | coach unit "a missing weight stays unknown and is asked for, never guessed", "logs only numbers the user said, once per call id" |
| 22 | Nutrition without AI | nutrition e2e (whole file), scan "guests and servers without AI get another way" |
| 23 | Estimates are marked | unit scan "a visual amount stays marked as an estimate with its range"; engine "estimated weight is flagged" |
| 24 | RTL, no sideways scroll | core "no sideways overflow at 320 / 390 / 768 / 1280 px", both languages, every main route |
| 25 | Accessibility | a11y "no WCAG A/AA violations" in both themes, "sheets trap focus…" |
| 26 | Text from outside is never an instruction | coach unit "instructions inside data cannot log, approve or change anything"; coach e2e "text inside a food name cannot log, approve or run markup" |

`scripts/check.sh all` runs everything with one line per suite. Browser tests for later additions are in `gaps.spec.ts`: movement drawings offline, food-only path, choosing a split, a shared program for a new friend, supplement reminder, the weight sheet and double taps at 320 px.

## Continuous integration

`.github/workflows/meitar.yml` runs on pull requests that touch `meitar/`: first types, lint, unit, API and a look for private files; only when these pass, both browser engines and the publishing dry run. A newer push cancels the older run. No secret, no paid service: standard runners are free for public repositories. First full run on GitHub: 2026-12-28, passed, both browser engines included.

## WebKit, 2026-12-28

Ten scenarios passed in three runs in a row: onboarding; right to left and no sideways scroll on 13 screens; a set and the rest timer after a reload; numbers, Hebrew typing and the coach; keyboard order; barcode screen without a camera; photos; what iOS needs for installing; accessibility in both themes; the opening page.

- **Found:** when a page is reloaded while it writes, WebKitGTK sometimes stops answering storage calls until the app is closed. A minimal page without any of our code does the same (3 of 3), so it is the engine. Saved data stayed intact. The app now says what happened after 8 seconds instead of staying empty. Whether iPhones do this is unknown.
- **Found:** in a private window WebKit refuses to store photos; the app says so.
- WebKitGTK is not iOS Safari: same engine family, different storage, camera, keyboard and notification code.

### To try on a real iPhone, about 15 minutes

1. Open the address in Safari, add it to the home screen, open it from there.
2. Log three sets, lock the phone during a rest, return: the timer is right and it alerts.
3. Swipe the app away right after a tap on "done", reopen it: the set is there. Repeat five times.
4. Airplane mode: log a set, reconnect, check that it says synced.
5. Take a meal photo (HEIC) and a progress photo; scan a barcode.
6. Type in the coach: the field stays above the keyboard.
7. Turn on reminders and wait for one with the app closed.
8. Workout with one hand: copy the previous set, undo it, open the coach during a rest and say "תעלה את המשקל בחמישה קילו" with the keyboard's microphone. The timer keeps running and the next set shows the new load.
9. VoiceOver: start a workout and log one set.

## Loading, measured 2026-12-28

Chromium phone profile, first visit with an empty cache, 1.6 Mbit/s, 150 ms latency, processor slowed 4×, half a year of invented training data. Later visits load from the device.

| Screen | First content | Largest content | Layout shift | Blocking |
|---|---|---|---|---|
| Today, training, nutrition, progress, exercise | 2.2–2.3 s | 2.5–2.8 s | 0 | 0–30 ms |
| Coach | 2.3 s | 3.2 s | 0 | 0 |
| Opening page, 3D / still | 2.9 / 2.8 s | 2.9 / 2.8 s | 0 | 494 / 85 ms |

## Emulated, stand-in or not tested

- **iPhone:** everything ran in Chromium with a phone profile and in WebKitGTK. Not tested on a physical iPhone or in Safari: installing to the home screen, storage limits, the camera with HEIC photos, the real keyboard, notifications, the share sheet, VoiceOver.
- **AI:** the coach and meal photos ran against hand-written replies, never against a live model, because no key is configured. The error of portion estimates is therefore **unknown**; `MEAL_EVAL.md` is the protocol for measuring it.
- **Push:** signatures and scheduling are tested; delivery to a real phone is not.
- **Food search online:** automated tests use stored replies. On 2026-12-28 the server's own Open Food Facts code was also run once against the live service: a Hebrew search, an English search and three barcodes, two of them Israeli, returned correct names and values per 100 g in 0.1–0.6 s. USDA answered but refused the shared demo key (429), so reading a live USDA reply is **not verified**.
- **Deployment:** everything ran locally. The product has never been deployed.
