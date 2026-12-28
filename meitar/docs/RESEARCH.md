# Product & platform research

Checked 27 Dec 2026. **[V]** read in a primary source (vendor doc, licence file, App Store data) · **[S]** secondary source or search summary · **[?]** not verified / judgement.

**Limits of this research.** Reddit returned 403. TikTok pages load without content, so no video was watched. Community evidence is therefore mostly US App Store reviews (Apple's public review feed), which are individual anecdotes, not statistics. No competitor app was used hands-on, so there are **no measured taps-per-set numbers**: measure them on a device.

## 1. Competitors

| App | Price (US) | Loved | Hated / lesson |
|---|---|---|---|
| [Hevy](https://apps.apple.com/us/app/id1458862350) | $2.99/mo, $23.99/yr, $74.99 lifetime [V] | Simple logging, previous values beside each set, set types, supersets, generous free plan | Dec 2026 reviews: generated programme can't be edited; "more features, none work quite right"; plate calculator works only target→plates, user wants plates→weight. Free plan: 4 routines, 7 custom exercises, 3 months of stats [S] |
| [Strong](https://apps.apple.com/us/app/id464254577) | $4.99/mo, $29.99/yr; free = 3 routines [V] | "Best thing since paper": stable and minimal | No iPhone Duo layout (many Nov–Dec reviews), lost logins, features removed in updates, no rep ranges in templates |
| [Fitbod](https://apps.apple.com/us/app/id1041517543) | $15.99/mo, $95.99/yr; older tiers listed too [V] | Decides for you; equipment profiles per gym | Paywall before use, charges after cancelling, redesign hid history, watch sync, rest chime only while app is open, injury handled badly |
| [Alpha Progression](https://apps.apple.com/us/app/id1462277793) | not checked | *Explains* weight/rep advice, periodisation, deload | Auto-jump to the next exercise after the last set annoys |
| [MacroFactor](https://macrofactor.com/workouts/price/) | Workouts $71.99/yr; [bundle $89.99](https://help.macrofactorapp.com/en/articles/393-how-macrofactor-subscriptions-and-bundles-work); no free tier [S] | Adaptive targets from real intake and weight | Food gaps, wrong barcode data, slow to learn expenditure, check-in kept cutting calories below goal weight, offers an 800 kcal floor |
| [MyFitnessPal](https://apps.apple.com/us/app/id341232718) | ~$79.99/yr [S] | Database size, habit | Barcode paywall since [2022](https://news.slashdot.org/story/22/08/25/1955238/) (top named feature in [202 negative reviews](https://unstar.app/blog/is-myfitnesspal-premium-worth-it-paywall-app-reviews-2026) [S]), ads, wrong entries, redesign added taps, wants "copy a full day" |
| [Athlytic](https://apps.apple.com/us/app/id1543571755) | prices conflict across sources | Whoop-style score on a watch you own | Needs HealthKit; "in the weeds" |
| WHOOP | ~$239/yr [S] | Recovery coaching | Price; one report of heart rate under-reading while lifting |
| **Apple Fitness+ Gym Strength** | $9.99/mo [S] | [New in iOS 27.3, Dec 2026](https://9to5mac.com/2026/12/11/apple-fitness-plus-gym-strength-ios-27-3/): adaptive 4-week plans, sets/reps/weight, swaps, watch logging | **Fitness+ is not offered in Israel** ([Apple's list](https://www.apple.com/watchos/feature-availability/)) [V] |

**The gap is Hebrew.** None of the eight third-party apps lists Hebrew as an App Store language, checked on the Israeli store [V, `itunes.apple.com/lookup?country=il`].

**UX rules drawn from the above**
- **Logging:** prefill weight and reps from last time or the plan, so an unchanged set takes **one tap**. Target ≤3 taps for a changed set. "Next" on the keypad moves weight → reps → done.
- **Previous value** sits in the same row, always visible, and one tap copies it.
- **Rest timer** starts on set completion, survives navigation, ±15 s inline. It must alert outside the app: a repeated complaint for both Hevy and Fitbod.
- **Plate calculator both ways** (weight → plates, plates → weight), with bar and available plates saved per gym.
- **Never auto-advance** without undo. **Never move or remove** a core control in an update.
- **Every plan is editable** and each recommendation shows its reason in one line.
- **Injury/break is a normal state:** no broken-streak shaming; ramp back in.
- **Nutrition safety:** hard calorie floor, no automatic cuts at or below goal weight, no weight-loss praise for underweight users.
- **Trust:** barcode, export and history are never paywalled; no trial traps.

**TikTok (indirect evidence, low confidence).** Search shows [creator reviews of Hevy](https://www.tiktok.com/@jdoodyfitness/video/7503640132809985302) (~6.3k likes) centred on "is free enough?", comparing with friends and visible progress. New apps such as [SÜPAFIT](https://apps.apple.com/us/app/id6757427931) turn a pasted TikTok/Instagram link into a workout. No reliable 2026 trend data was found. Worth taking: a good-looking share card, and "paste a workout" text → editable routine.

## 2. Open source

Licences were read from each repo; activity from shields.io on 27 Dec 2026.

| Project | Licence | Activity | Use |
|---|---|---|---|
| [wger](https://github.com/wger-project/wger) (7.5k★) | AGPL-3.0 | this week | Ideas only. Exercise content has its own CC licences, check per item [?] |
| [Liftosaur](https://github.com/astashov/liftosaur) (822★) | AGPL-3.0 | today | **Closest precedent:** a PWA inside thin iOS/Android shells. Learn progression model; copy no code |
| [LiftLog](https://github.com/LiamMorrow/LiftLog) (632★) | AGPL-3.0 | this week | Ideas only |
| [OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) (3.3k★) | GPL-3.0 | Nov | Ideas only |
| [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) (7.6k★) | **Custom, non-commercial** | today | Avoid the code |
| [Flexify](https://github.com/brandonp2412/Flexify), [workout-cool](https://github.com/Snouzy/workout-cool) (8.8k★) | MIT | yesterday / Dec | Code reusable with notice; check media separately |
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (2.3k★) | Unlicense for **JSON only** | Dec | 800+ exercises: use the data. README warns image ownership is unclear: **don't ship the images** |
| [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | MIT code, **GIFs © Gym visual** | not checked | Don't ship the media without a licence |
| [openfoodfacts-server](https://github.com/openfoodfacts/openfoodfacts-server) | AGPL-3.0 | not checked | Use the API/data, not the code |

Rule: AGPL code served over a network triggers source disclosure, so copy none of it. Learning from behaviour is fine. npm packages checked: `barcode-detector` 3.2.6 MIT, `@zxing/library` Apache-2.0, `dexie` Apache-2.0.

## 3. iOS PWA reality (Safari 27.3, 14 Dec 2026)

Support flags come from [MDN compat data 8.1.14](https://www.npmjs.com/package/@mdn/browser-compat-data) unless linked.

| Capability | Status | Consequence |
|---|---|---|
| Storage | Installed apps have their own use counter and [aren't expected to be wiped](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) by the 7-day Safari rule. Still best-effort: storage pressure can evict **a whole origin**. [`persist()`](https://webkit.org/blog/14403/updates-to-storage-policy/) is granted by heuristics that include Home Screen install [V] | Call `persist()`, show sync state, always sync. Safari and the installed app reportedly don't share storage [S]: get users to install *before* they log data |
| Web push | Installed only, after a tap. [**Subscription is revoked if a push shows no notification**](https://webkit.org/blog/16535/meet-declarative-web-push/). Declarative Web Push has no such penalty and needs no service-worker JS [V] | See note 1 |
| Background timers | No Background Sync, Periodic Sync or Background Fetch. No scheduled local notifications found [S] | Store the end *timestamp*, recompute on `visibilitychange`; server push for the alert |
| Wake lock | Works in installed apps **since 18.4** (broken 16.4–18.3) | Primary rest-timer strategy: keep the screen on; re-acquire on return |
| Haptics | `vibrate()` unsupported. The hidden-switch trick was [**patched in iOS 26.5**](https://unpkg.com/ios-haptics@3.1.1/README.md) [S] | No web haptics on current iOS. Confirm sets with motion, colour and optional sound |
| Audio | Web Audio is muted by the silent switch ([251532](https://bugs.webkit.org/show_bug.cgi?id=251532)) and can stay silent after returning from background ([291892](https://bugs.webkit.org/show_bug.cgi?id=291892), open). `navigator.audioSession` exists since 16.4; its effect with the switch on is [?] | Never rely on sound. Create a fresh AudioContext on return; device-test |
| Barcode | `BarcodeDetector` is behind a flag, i.e. absent. Camera itself works | Lazy-load a WASM/JS decoder; manual digits as fallback |
| Badge | Yes, installed only | Use sparingly |
| Manifest shortcuts, share target, install prompt | None | In-app "paste" import; illustrated install guide |
| HealthKit, Watch, Live Activities, widgets, Bluetooth | None from the web | Manual entry or file import now; native later |
| IndexedDB | [27.3 fixed](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes.md) a failed `put()` on a unique index **deleting the existing record** [V] | Avoid unique secondary indexes on user data in Dexie: older iOS still has it |
| iPhone Duo | Foldable: a wider, shorter outer display, 7.6″ inner; insets can be asymmetric ([HIG](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)) | Fluid layout, per-side `safe-area-inset`, two columns when wide |

**Note 1, affects ARCHITECTURE "Push".** Payload-less push depends on the service worker showing something every time. If IndexedDB is slow or empty it must still show a generic text, or the subscription dies. Safer: send a generic declarative payload ("המנוחה הסתיימה"). It contains no health data, and Web Push payloads are encrypted in transit through Apple. Delivery time is not guaranteed, so treat push as backup to the on-screen timer.

**Native path: Capacitor.** It reuses the React UI, engine and Dexie. [Capacitor](https://registry.npmjs.org/@capacitor/core) 9.2.1 is current; community plugins updated this month cover [health](https://registry.npmjs.org/@capgo/capacitor-health), [Live Activities](https://registry.npmjs.org/@capgo/capacitor-live-activities) and [watch messaging](https://registry.npmjs.org/@capgo/capacitor-watch) (all MPL-2.0, third-party). The widget extension and watch app remain SwiftUI work. Expo ([`expo-widgets`](https://docs.expo.dev/versions/latest/sdk/widgets/) is good for Live Activities) means rewriting the UI; full Swift means a second product. [App Review](https://developer.apple.com/app-store/review/guidelines/) 4.2 rejects "repackaged websites", so ship HealthKit, Live Activity and haptics in v1. The guidelines also require explicit permission before sharing personal data with third-party AI, and ban personal health data in iCloud [V]. Local data won't carry over from the PWA; sync is the migration.

## 4. Design

- **Liquid Glass** is for the navigation/control layer: ["Don't use Liquid Glass in the content layer… use sparingly"](https://developer.apple.com/design/human-interface-guidelines/materials) [V]. So glass on tab bar, sheets' toolbars and the floating timer only; set rows and cards are solid. [NN/g](https://nngroup.com/articles/liquid-glass) faults it for low legibility, crowded targets, controls that move and purposeless motion. Honour `prefers-reduced-transparency`, `prefers-contrast` and `prefers-reduced-motion`, with an opaque fallback.
- **Workout screen:** the HIG asks for [large type, high contrast and a distinct look for an active session](https://developer.apple.com/design/human-interface-guidelines/workouts) [V]. Targets ≥44 pt, 56+ for "done" [?]. Keep the main action at the bottom, full-width, reachable by either hand.
- **Numbers:** `font-variant-numeric: tabular-nums` on weights, reps and timers.
- **Dynamic Type:** `html { font: -apple-system-body }` inside `@supports` and `(hover: none)`, then `rem`. It is [WebKit-only and makes macOS text 13px](https://furbo.org/2024/07/04/dynamic-type-on-the-web/) [S]. Set the font family again afterwards; reflow the set row to two lines at large sizes.
- **RTL** ([HIG](https://developer.apple.com/design/human-interface-guidelines/right-to-left)) [V]:
  - *Mirror:* back/next arrows, progress bars and sliders with their end labels, text-line icons, speaker waves, order of ordered images and number sequences.
  - *Don't mirror:* digits inside a number, ✓, clocks, logos, photos, exercise demos, real-world objects, "right/left" body-side controls.
  - Hebrew uses Western digits. Isolate mixed runs with `<bdi>`/`dir="ltr"` (`80 kg × 8`, `8–12`, `-2.5`).
  - Hebrew beside all-caps Latin looks small: about +2 pt.
  - *Charts:* the HIG text gives no explicit rule for time axes [?]. Recommendation: time runs right→left in Hebrew with "today" on the left, clearly labelled; test it with users. Play icons: keep unflipped [?].

## 5. Hosting

**Cloudflare free** ([pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [DO](https://developers.cloudflare.com/durable-objects/platform/pricing/)) [V]:
- Workers 100k requests/day, **10 ms CPU** per request; static assets unlimited.
- D1: 5M rows read and **100k rows written/day** ([each touched index adds a row](https://developers.cloudflare.com/d1/platform/pricing/)), 500 MB per database, 5 GB total, 7-day Time Travel. 100 bound parameters per query, so chunk the 500-change sync.
- Durable Objects: 100k requests/day, 13k GB-s/day, SQLite only; `setAlarm` is one row written. Past the daily row limit, **objects can't start** until 00:00 UTC, so push stops while the app must keep working.
- Rough capacity: a 25-set workout at ~3 rows per write, edited once ≈150 rows → ~650 workouts/day. Paid starts at $5/mo.

| Alternative | Free tier | Pauses? | Offline | Lock-in |
|---|---|---|---|---|
| [Supabase](https://supabase.com/pricing) | 500 MB DB, 50k MAU, 2 projects | **Yes, after 1 week idle** | Bring your own | Low (Postgres) |
| [Firebase](https://firebase.google.com/docs/firestore/quotas) | 1 GiB, 50k reads / 20k writes per day | No [?] | **Built in** | High |
| [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) + [Netlify](https://www.netlify.com/pricing/) | 1 GB, 100 CU-h; 300 credits/mo, 15 per deploy | Sleeps after 5 min; Netlify stops when credits end | Bring your own | Low / medium |
| [PocketBase](https://pocketbase.io/docs/) | Free, needs a server | No | Bring your own | Low; authors advise against critical production before v1.0 |

Verdict: stay on Cloudflare. No idle pause, unlimited static traffic, and the own sync protocol plus SQLite keep the exit open. (Alternatives' figures are [S], except Supabase's pause and PocketBase's warning [V].)

## 6. Food data

- **Israeli national DB** ([data.gov.il](https://data.gov.il/dataset/nutrition-database), Ministry of Health) [V]: 4,624 rows with Hebrew names, 74 nutrients per 100 g, ~1,400 recipes, plus household measures (cup, spoon). Licence field is only **"Other (Open)"** with no licence URL: credit the Ministry and the date; seek written confirmation before charging money. Main file last changed Oct 2022; about a third derives from USDA. Small enough to ship as an offline asset.
- **Open Food Facts** ([API](https://openfoodfacts.github.io/openfoodfacts-server/api/), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)) [V]: visible credit and licence notice required. A publicly used *derivative* database must be offered under ODbL; an unmodified one kept independent inside a collection does not infect the rest. So **store OFF rows in their own table, never merge or "correct" them in place**; user corrections are separate records. Images are CC BY-SA. Limits: **15 product reads/min and 10 searches/min per IP**, no search-as-you-type, custom User-Agent. All users behind our Worker proxy may count together: cache hard, consider the bulk export. (Not legal advice.)
- **USDA FDC** ([guide](https://fdc.nal.usda.gov/api-guide/)) [V]: public domain (CC0), credit requested. 1,000 requests/hour per IP, then blocked for an hour; `DEMO_KEY` is 30/hour and 50/day, so use our own key server-side.
- Search order: own foods and recents → Israeli DB offline → OFF for barcodes → USDA. Always show the source and make values editable: wrong data is the top food complaint.

## 7. Charts, motion and exercise data

Versions, licences and unpacked sizes from the npm registry, 27 Dec 2026. Unpacked size is not what a visitor downloads.

| Option | Licence, size | Verdict |
|---|---|---|
| Recharts 3.11 | MIT, 9.0 MB | Quick to start; heavy, and right-to-left axes and gaps need overrides |
| Chart.js 4.6 | MIT, 6.7 MB | Canvas: text is invisible to screen readers without a second version |
| uPlot 1.6 | MIT, 0.5 MB | Fast; canvas too |
| **Own SVG (chosen)** | – | Few chart types, full control of gaps, estimates, direction and text summaries |
| Motion 15 | MIT, 1.1 MB | Not needed: CSS covers the app, GSAP runs only on the opening page |
| Exercise pictures | see section 2 | Rights unclear or restricted, so drawings are our own |

## 8. Development tools examined

Read as text only; none was installed or run.

| Tool | Finding | Decision |
|---|---|---|
| Design, testing, review and API skills in the session | Available | Used for charts, debugging, reviews and the AI integration |
| [nutritional-specialist](https://github.com/ailabs-393/ai-labs-claude-skills) | MIT, last change Nov 2025. Asks for preferences and stores them in a file; no formulas, sources, food data or image reading | Not used. The app keeps preferences itself; our own `nutrition-targets` skill covers formulas and sources |
| [USDA MCP](https://github.com/seraphinerenard/usda-fdc-mcp) | **PolyForm Noncommercial**, Jul 2026. Careful: scales from 100 g and knows that some records hold energy under ids 2047/2048 | No code taken. Our adapter was compared with it and already reads all three energy ids |
| [Open Food Facts MCP](https://github.com/AiAgentKarl/openfoodfacts-mcp-server) | No licence file, Apr 2026. Thin wrapper with German field names, looks up barcodes and searches | Not used. Gives nothing the direct API lacks |
| Direct API against MCP | An MCP server helps a developer's assistant; people using the deployed app cannot reach it. Neither recognises food in a photo | The Worker calls both databases directly, with cache, limits and source labels |
| [OmniRoute](https://github.com/diegosouzapw/OmniRoute) | Self-hosted router; no instance or key was reachable from the development environment, so image support, speed and privacy could not be tried | Not used. A local router could not serve friends anyway |
| [claude-token-skills](https://github.com/faizanOckto/claude-token-skills) | MIT, two text files, no code | Useful habits summarised in `CLAUDE.md`; most overlap with existing ones |
| [rtk](https://github.com/rtk-ai/rtk) | Apache-2.0. Shortens command output, telemetry off by default, exit codes kept according to its README. Needs a downloaded binary and a global hook that rewrites every shell command | Not added: commands here are already trimmed, and hidden test output is a risk |
| [context-mode](https://github.com/mksglu/context-mode) | Elastic License 2.0. Hooks around every tool call, local index. Needs Node 24.15; this environment has 22 | Not added |

## Top 15 decisions for Meitar

1. **One tap logs an unchanged set**, prefilled from last time: it is the action repeated 25 times per workout.
2. **Hebrew and RTL as the core advantage:** no competitor checked offers Hebrew, and Fitness+ isn't sold in Israel.
3. **Previous value, target and a one-line reason in the set row:** users praise both, and distrust unexplained advice.
4. **Rest timer = timestamp + wake lock + on-screen alert, push as backup:** iOS suspends the app and offers no local scheduling.
5. **Local-first with visible sync and `persist()`:** gyms have bad reception, and iOS can still evict everything.
6. **Install guide before the first log:** push, badge and durable storage need installation, and data may not move over.
7. **Everything the engine generates is editable**, with undo and no auto-jump: a direct Hevy/Alpha Progression complaint.
8. **Ship the Israeli food DB offline**, with household measures: instant Hebrew search at no cost.
9. **Free barcode with JS decoder, source label and quick correction:** the paywall and bad data are MyFitnessPal's sorest points.
10. **"Copy yesterday / copy meal" and recents first:** repeated meals are most of the logging work.
11. **Nutrition guardrails and an injury/break mode in the engine:** rivals were criticised for harmful or demotivating behaviour.
12. **Plate calculator both ways, equipment per gym:** a cheap feature with explicit unmet demand.
13. **Glass only on navigation, solid content, large tabular numbers, Dynamic Type:** legible mid-set, and matches Apple's rule.
14. **Always-visible push notification, preferably declarative; no unique secondary indexes; fluid layout for iPhone Duo:** avoids three silent iOS failures.
15. **PWA first, then Capacitor with HealthKit + Live Activity + haptics together:** reuses the code and clears App Review 4.2.
