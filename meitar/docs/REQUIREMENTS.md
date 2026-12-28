# Requirements: one list for both briefs

All requirements of both briefs, checked again against the code on 2026-12-28: **208 done, 15 limited, 10 blocked, 9 about the way of working** (242 rows; the review of 2026-12-27 counted 224, two were split so that each has its own check).

- **done**: implemented and checked. "Check" names an automated test, or `seen` when it was read or looked at and no test can judge it.
- **limited**: works, with the limit in the note. **blocked**: needs the owner, a key or a phone; see `PROGRESS.md`. **process**: how the work was to be done, no code.
- `tests/unit/requirements.test.ts` fails when a file or test named here no longer exists. It cannot judge whether a test is a good one.
- Acceptance scenarios: `TEST_PLAN.md`.

## New brief

| § | Requirement | Status | Code | Check | Note |
|---|---|---|---|---|---|
| 0 | Main path: goal, program and food targets, one-handed logging, plate photo, weekly view | limited | `src/app/screens/Onboarding.tsx` | `e2e/core.spec.ts`: beginner and advanced users | The photo step ran only against stand-in replies |
| 1 | Read the rules and history, keep existing work | process | `CLAUDE.md` | – |  |
| 1 | Map skills, tools and AI providers | process | `docs/RESEARCH.md` | – | Sections 7 and 8 |
| 1 | Check connected providers for image support; keep development tools apart from the running app | blocked | `docs/MEAL_EVAL.md` | – | No provider key |
| 1 | Compare open-source solutions and their licences | done | `docs/RESEARCH.md` | seen |  |
| 1 | Ask before cost or publishing; document blockers | done | `docs/PROGRESS.md` | seen | Nothing was published or bought |
| 2 | Owners per module, independent critique | process | `docs/PROGRESS.md` | – | Four review rounds |
| 3 | Research platform guidance and competing apps | done | `docs/RESEARCH.md` | seen |  |
| 3 | One hand on a phone, Hebrew first | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: two quick taps log one set |  |
| 3 | English, Android, tablet, desktop | limited | `src/app/styles.css` | `e2e/core.spec.ts`: 1280 | Emulated sizes, no physical device |
| 3 | Right to left with English names, decimals and units | done | `src/app/ui/kit.tsx` | `webkit/run.mjs`: right to left |  |
| 3 | System font, clear numbers, even spacing | limited | `src/app/styles.css` | seen | Headings use Karantina on purpose |
| 3 | One accent colour | done | `src/app/styles.css` | `e2e/a11y.spec.ts`: ROUTES |  |
| 3 | High contrast, light, dark, system | done | `src/app/styles.css` | `e2e/a11y.spec.ts`: light |  |
| 3 | Glass effect in navigation only | done | `src/app/styles.css` | seen |  |
| 3 | Text enlargement, screen reader, reduced motion, signals beyond colour | done | `src/app/ui/kit.tsx` | `e2e/a11y.spec.ts`: large text does not break | VoiceOver itself needs a phone |
| 3 | Five sections; settings from the header | done | `src/app/main.tsx` | `e2e/core.spec.ts`: ROUTES |  |
| 3 | Active workout reachable from every screen | done | `src/app/main.tsx` | `e2e/core.spec.ts`: still in view after leaving |  |
| 3 | Safe areas and keyboard | limited | `src/app/coach/index.tsx` | `e2e/a11y.spec.ts`: open keyboard | Emulated keyboard |
| 3 | Today: start or continue is the main action | done | `src/app/screens/Today.tsx` | `e2e/gaps.spec.ts`: the diary comes first |  |
| 3 | Today: shortcut to photograph a meal | done | `src/app/screens/Today.tsx` | `e2e/scan.spec.ts`: servers without AI |  |
| 3 | Today: food and sleep only when on; one insight | done | `src/app/screens/Today.tsx` | `e2e/gaps.spec.ts`: food only |  |
| 3 | Sections can be hidden | done | `src/app/screens/account/Settings.tsx` | `e2e/gaps.spec.ts`: no training tab |  |
| 3 | No overload, neon, ads or slowing animation | done | `src/app/styles.css` | `e2e/progress.spec.ts`: screens open quickly |  |
| 3 | States: new, missing, offline, refused, loading, undo | done | `src/app/ui/kit.tsx` | `e2e/progress.spec.ts`: nothing logged |  |
| 3 | Short, respectful wording | done | `src/app/lib/i18n.ts` | seen |  |
| 4 | First question: what matters most now | done | `src/app/screens/Onboarding.tsx` | `e2e/core.spec.ts`: onboard |  |
| 4 | Choose and rank seven goals | done | `src/app/screens/account/Personal.tsx` | `unit/engine.test.ts`: a muscle can have its own goal |  |
| 4 | Training goal apart from food goal | done | `src/shared/model.ts` | `e2e/targets.spec.ts`: one goal active |  |
| 4 | Gradual questions: experience, days, length, equipment, priorities, limits | done | `src/app/screens/Onboarding.tsx` | `e2e/gaps.spec.ts`: food only |  |
| 4 | Gym, preferences and unwanted exercises | done | `src/app/screens/account/Personal.tsx` | `unit/engine.test.ts`: dislikes are respected | In settings, to keep the start short |
| 4 | Goals per muscle or exercise | done | `src/shared/engine/defaults.ts` | `unit/engine.test.ts`: a muscle can have its own goal |  |
| 4 | Ask for an exercise goal when it is missing and matters | done | `src/app/screens/training/index.tsx` | `e2e/gaps.spec.ts`: asks what matters there |  |
| 4 | Body, food and sleep data only when needed | done | `src/app/screens/nutrition/targets/index.tsx` | `e2e/targets.spec.ts`: asks only what is missing |  |
| 4 | End with a proposal, reasons and editing | done | `src/app/screens/Onboarding.tsx` | `e2e/gaps.spec.ts`: edited before it is saved |  |
| 4 | Changing a goal shows the difference and keeps the old program | done | `src/shared/engine/planner.ts` | `e2e/accounts.spec.ts`: changing the goal shows the difference |  |
| 5 | The owner's own data and preferences stay private | done | `src/app/lib/backup.ts` | `unit/backup.test.ts`: refused for anyone but the admin |  |
| 5 | The owner's method is available: few sets, close to failure, no fixed deload | done | `src/shared/engine/defaults.ts` | `unit/principles.test.ts`: a personal method is followed exactly |  |
| 5 | At least 48 hours between direct work by default; indirect work is separate and does not reset it | done | `src/shared/engine/planner.ts` | `unit/coach.test.ts`: respects recovery |  |
| 5 | Compound before isolation; weak points early | done | `src/shared/engine/planner.ts` | `unit/principles.test.ts`: compound work comes before isolation |  |
| 5 | A weak point is always trained directly | done | `src/shared/engine/planner.ts` | `unit/principles.test.ts`: a weak point is trained directly | Was missing in short sessions until 2026-12-28 |
| 5 | Beginners start gradually; everything can be edited | done | `src/shared/engine/planner.ts` | `e2e/core.spec.ts`: beginner and advanced users |  |
| 5 | The owner's loads never reach others | done | `src/worker/social.ts` | `e2e/accounts.spec.ts`: carries its structure only |  |
| 5 | Two days: whole body with legs; three or four: a fitting split | done | `src/shared/engine/planner.ts` | `unit/principles.test.ts`: two days train the whole body |  |
| 5 | Push, pull, legs and higher frequency | done | `src/shared/engine/planner.ts` | `e2e/gaps.spec.ts`: chosen split |  |
| 5 | A missed workout stays next; availability and recovery checked | done | `src/app/coach/week.ts` | `e2e/core.spec.ts`: a missed one does not reset it |  |
| 5 | Free workout, several programs, duplicate, reorder, once or for good, restore a version | done | `src/app/lib/training.ts` | `e2e/core.spec.ts`: a program version can be restored |  |
| 5 | The owner's template | done | `src/app/lib/backup.ts` | `unit/backup.test.ts`: goes in once for the admin account | Only in the private file |
| 6 | Exercise data: names, muscles, movement, equipment, steps, mistakes, alternatives | done | `src/shared/content/exercises.ts` | `unit/exercises.test.ts`: contains every required id |  |
| 6 | Create an exercise | done | `src/app/screens/training/index.tsx` | `e2e/review.spec.ts`: exercise of your own |  |
| 6 | Original demonstrations | limited | `src/shared/content/demos.ts` | `e2e/gaps.spec.ts`: the movement is shown | Schematic; not reviewed by a coach |
| 6 | The listed exercises | done | `src/shared/content/exercises.ts` | `unit/exercises.test.ts`: contains every required id |  |
| 6 | Active screen: target, last results, note, record, load with a reason | done | `src/app/screens/Workout.tsx` | `unit/review.test.ts`: the briefing says |  |
| 6 | Suggested values are a draft until confirmed | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: an unknown one is saved as unknown |  |
| 6 | The same set in at most two taps | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: two quick taps |  |
| 6 | Edit, undo, delete, add, swap, skip, reorder | done | `src/app/lib/training.ts` | `e2e/progress.spec.ts`: edit, add and delete sets |  |
| 6 | Every detail of a set | done | `src/shared/model.ts` | `e2e/core.spec.ts`: restMeasured |  |
| 6 | 5.5 is not 5–6 | done | `src/shared/engine/parse.ts` | `unit/coach.test.ts`: as five and a partial |  |
| 6 | Saved at once and restored after closing | done | `src/app/lib/db.ts` | `webkit/run.mjs`: survive a reload |  |
| 6 | An unknown load is a choice | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: asks for its load |  |
| 6 | Warm-up ramp, rounded, skippable, editable, not in volume | done | `src/shared/engine/warmup.ts` | `unit/engine.test.ts`: ramps below the work weight |  |
| 6 | Rest timer with pause, change and alert | done | `src/app/lib/rest-timer.ts` | `e2e/core.spec.ts`: rest timer is restored |  |
| 6 | Planned and measured rest kept apart | done | `src/shared/engine/rest.ts` | `e2e/core.spec.ts`: makes the rest measured |  |
| 7 | Fixed rules by the program version in force | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: 7/7 increases |  |
| 7 | 5/5 and 6/5 hold | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: 6 |  |
| 7 | 7/5 holds; clean 6/6 and 7/6 qualify for 2 × 4–6 | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: 7 |  |
| 7 | 6.5/6.5 records partials without an increase | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: 6.5/6.5 |  |
| 7 | 7/7 and 7/9 suggest an increase | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: 7/7 increases |  |
| 7 | Estimated load, other machine or technique: confirm or start anew | done | `src/shared/engine/history.ts` | `unit/engine.test.ts`: another machine starts a new baseline |  |
| 7 | Each side counts, nothing doubled | done | `src/shared/engine/history.ts` | `unit/engine.test.ts`: each side counts |  |
| 7 | A plateau is examined, one bad day is not | done | `src/shared/engine/analytics.ts` | `unit/engine.test.ts`: plateau needs a real stretch |  |
| 7 | One verdict per exercise everywhere | done | `src/shared/engine/analytics.ts` | `e2e/progress.spec.ts`: strength: direction |  |
| 7 | Graphs from a week to all time | done | `src/app/ui/charts.tsx` | `e2e/progress.spec.ts`: five years |  |
| 7 | Records, volume, rest, food, sleep, body measures, photos | done | `src/app/screens/progress/index.tsx` | `e2e/progress.spec.ts`: a real record is named |  |
| 7 | Gaps and equipment changes are marked | done | `src/app/ui/charts.tsx` | `unit/progress.test.ts`: machines are never mixed |  |
| 7 | Every graph answers a question | done | `src/app/screens/progress/index.tsx` | seen |  |
| 8 | Food targets reachable from onboarding, food and coach | done | `src/app/screens/Onboarding.tsx` | `e2e/gaps.spec.ts`: food only |  |
| 8 | Three goals compared; a diary without a target | done | `src/app/screens/nutrition/targets/index.tsx` | `e2e/nutrition.spec.ts`: without a target |  |
| 8.1 | Four food goals, tracking only included | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: tracking only gets no target |  |
| 8.2 | Age, height, dated weight, sex, job, movement, training | done | `src/app/screens/nutrition/targets/index.tsx` | `e2e/targets.spec.ts`: an old weigh-in |  |
| 8.2 | A realistic weekly range of training | done | `src/app/screens/nutrition/targets/inputs.tsx` | `e2e/targets.spec.ts`: from nothing to a target | Asked as 1–2, 2–3, 3–4 and so on, apart from daily movement |
| 8.3 | Trend, past intake, body fat with its source, preferences | limited | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: eating differently | Meal times come from the diary |
| 8.4 | Adults only; medical cases go to tracking and a professional | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: minors and ages outside |  |
| 8.4 | No fat loss at low weight, no extremes | done | `src/shared/engine/nutrition.ts` | `e2e/targets.spec.ts`: a crash target typed by hand |  |
| 8 | Tested functions, version, inputs and sources stored | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: stores what it was based on |  |
| 8 | Formula checked against its source | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: Mifflin |  |
| 8 | Training never counted twice; a range is shown | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: never counted twice |  |
| 8 | Personal, moderate change | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: the change is personal |  |
| 8 | Macros add up; conflicts are shown | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: flags macros |  |
| 8 | Three options, one active, explained | done | `src/app/screens/nutrition/targets/index.tsx` | `e2e/targets.spec.ts`: how it was calculated |  |
| 8 | Manual or professional target; hide calories | done | `src/app/screens/nutrition/targets/index.tsx` | `e2e/targets.spec.ts`: hidden calories |  |
| 8 | Calibration: moving average, thresholds, unlogged is not zero | done | `src/shared/engine/nutrition.ts` | `unit/nutrition.test.ts`: unlogged and partial days |  |
| 8 | A deviation is asked about, then one small step | done | `src/shared/engine/nutrition.ts` | `e2e/targets.spec.ts`: asks first |  |
| 9 | Add by photo | blocked | `src/worker/meal-scan.ts` | `e2e/scan.spec.ts`: ten taps add one meal | Needs an API key; stand-in replies only |
| 9 | Barcode, label, search, manual, favourites, copy, recipe | done | `src/app/screens/nutrition/FoodSearch.tsx` | `e2e/nutrition.spec.ts`: a recipe with a final weight |  |
| 9 | Free text in Hebrew and English | done | `src/shared/engine/parse.ts` | `unit/parse.test.ts`: food text |  |
| 9 | Local food names | done | `src/app/lib/foods.ts` | `unit/foods.test.ts`: every everyday name |  |
| 9 | Recipe by ingredients, final weight and portion | done | `src/app/lib/foods.ts` | `unit/foods.test.ts`: weight changes in cooking |  |
| 9 | Household units, grams, millilitres | done | `src/app/lib/foods.ts` | `unit/foods.test.ts`: household weights |  |
| 9 | Fibre, water, nutrients, sources, unknown values, partial sums | done | `src/shared/engine/nutrition.ts` | `e2e/nutrition.spec.ts`: what is known, what is partial |  |
| 9 | Supplements | done | `src/app/screens/nutrition/index.tsx` | `e2e/nutrition.spec.ts`: supplements |  |
| 9 | Supplement reminders | done | `src/app/lib/notify.ts` | `e2e/gaps.spec.ts`: a supplement reminder |  |
| 9 | Everything by hand without AI | done | `src/app/screens/nutrition/index.tsx` | `e2e/scan.spec.ts`: servers without AI |  |
| 9 | Totals update once, factual tone | done | `src/app/screens/nutrition/index.tsx` | `e2e/nutrition.spec.ts`: stays factual |  |
| 10 | Fast path: photo, review, approve | blocked | `src/app/screens/nutrition/Scan.tsx` | `e2e/scan.spec.ts`: ten taps | Stand-in replies only |
| 10 | Permission, retake, crop, second angle, blur, location removed | done | `src/app/lib/scan.ts` | `e2e/scan.spec.ts`: no Exif |  |
| 10 | HEIC from an iPhone | blocked | `src/app/lib/scan.ts` | – | Needs a phone |
| 10 | Recognising real food and amounts | blocked | `src/worker/meal-scan.ts` | – | Not measured |
| 10 | Alternatives, range, weighed amount wins, few questions, leftovers | done | `src/app/lib/scan.ts` | `unit/scan.test.ts`: a weight from the user removes the guess |  |
| 10 | Per 100 g basis, no volume to weight, no fake precision | done | `src/app/lib/scan.ts` | `unit/scan.test.ts`: a volume without a density |  |
| 10 | Local recalculation, added once, undo, corrections remembered privately | done | `src/app/lib/scan.ts` | `unit/scan.test.ts`: records what was corrected |  |
| 10 | Checked data contract; an error creates no meal | done | `src/worker/meal-scan.ts` | `api/ai.test.ts`: maps every failure |  |
| 11 | Israeli table, USDA, Open Food Facts | limited | `src/worker/foods.ts` | `api/foods.test.ts`: merges both databases | Open Food Facts tried live; USDA needs a free key |
| 11 | Review of recognition services and datasets | limited | `docs/MEAL_EVAL.md` | seen | None could be tried without an account |
| 11 | Review of the named skills and servers | done | `docs/RESEARCH.md` | seen |  |
| 11 | Skills for meals and targets | done | `.claude/skills/meal-analysis/SKILL.md` | seen |  |
| 11 | Test on weighed meals, or a tool and "not measured" | done | `scripts/eval-meals.mjs` | `unit/scan.test.ts`: reads the weighing table |  |
| 12 | Sleep, quality, fatigue, soreness, stress; can be skipped | done | `src/app/screens/recovery/index.tsx` | `e2e/progress.spec.ts`: sleep: across midnight |  |
| 12 | Midnight, time zones, shifts; in bed is not asleep | done | `src/shared/engine/recovery.ts` | `unit/recovery.test.ts`: daytime sleep |  |
| 12 | Unusual pain: stop and refer | done | `src/shared/engine/recovery.ts` | `e2e/progress.spec.ts`: sharp pain |  |
| 12 | Separate reminders, quiet hours, off | done | `src/app/lib/notify.ts` | `unit/account.test.ts`: plans nothing inside them |  |
| 12 | Reminders in the background on a phone | blocked | `src/worker/push.ts` | `api/push.test.ts`: wakes up on time | Delivery needs a phone |
| 12 | What needs a native app | done | `docs/ROADMAP.md` | seen |  |
| 13 | Tools with permission and checks; success only after saving | done | `src/app/coach/tools.ts` | `unit/coach.test.ts`: refuses a total |  |
| 13.1 | "115 kilos for 5" | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: with an active exercise saves |  |
| 13.2 | "The second one 5 too" | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: keeps the exercise and the verified weight |  |
| 13.3 | "6 each arm", "six again" | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: two sets of six per side |  |
| 13.4 | "No, 70 for biceps and 45 for shoulders" | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: fixes exactly those records |  |
| 13.5 | "How much last time?" | done | `src/app/coach/answers.ts` | `unit/coach.test.ts`: marks an estimate |  |
| 13.6 | "Only two days this week" | done | `src/app/coach/week.ts` | `unit/coach.test.ts`: the program is untouched |  |
| 13.7 | "Why am I stuck?" | done | `src/app/coach/answers.ts` | `unit/coach.test.ts`: separates findings from hypotheses |  |
| 13.8 | "I slept four hours" | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: gives no verdict |  |
| 13.9 | "I ate half the rice" | done | `src/app/coach/food.ts` | `unit/coach.test.ts`: updates the open draft |  |
| 13.10 | "Bulk or maintenance?" | done | `src/app/coach/answers.ts` | `unit/coach.test.ts`: never changes the goal |  |
| 13 | Move to the next exercise by message | done | `src/shared/engine/parse.ts` | `unit/parse.test.ts`: other intents |  |
| 13 | Rep-range answer fits the person's program | done | `src/app/coach/answers.ts` | `unit/coach.test.ts`: answered from the active program |  |
| 13 | Short during a set; preferences visible; nothing written twice | done | `src/app/coach/About.tsx` | `e2e/coach.spec.ts`: what the coach knows |  |
| 13 | Free conversation with a real model | blocked | `src/worker/ai.ts` | `api/ai.test.ts`: runs a tool round trip | Needs an API key |
| 14 | Evidence graded with limits, bias and disagreement | done | `src/shared/content/sources.ts` | `unit/sources.test.ts`: links disagreements |  |
| 14 | Live search when the library is not enough | done | `src/worker/research.ts` | `api/research.test.ts`: returns only checkable reviews | Added 2026-12-28; tried against the real service |
| 14 | New evidence apart from vetted rules | done | `src/app/screens/Science.tsx` | `e2e/research.spec.ts`: new studies: only on tap | New results cannot support a program change |
| 14 | Source fields and date checked | done | `src/shared/science.ts` | `unit/sources.test.ts`: identifies every source |  |
| 14 | No invented citations | done | `src/app/coach/ai.ts` | `unit/research.test.ts`: count only when the search |  |
| 14 | A recommendation shows what, why, data, sources, answer and outcome | done | `src/app/screens/Recommendations.tsx` | `e2e/accounts.spec.ts`: can be undone |  |
| 14 | Learns over time without rewriting silently | done | `src/shared/engine/learning.ts` | `unit/review.test.ts`: says nothing before there is enough |  |
| 15 | Register, sign in, recovery, revocable invitation | done | `src/worker/auth.ts` | `e2e/accounts.spec.ts`: invitation → register |  |
| 15 | Share a template, copy, fit to gear and goal | done | `src/worker/social.ts` | `e2e/gaps.spec.ts`: a friend who opens a shared program |  |
| 15 | A link holds structure only | done | `src/worker/social.ts` | `api/account.test.ts`: is structure only |  |
| 15 | A changed template is offered as a new version | done | `src/worker/catalog.ts` | `e2e/accounts.spec.ts`: publish a template |  |
| 15 | Admin edits content and rules, never sees private data | done | `src/worker/admin.ts` | `api/account.test.ts`: has no way to reach the records |  |
| 15 | Export, backup, restore, delete, retention | done | `src/app/lib/backup.ts` | `unit/backup.test.ts`: gives back exactly the same |  |
| 16 | Web app compared with alternatives | done | `docs/DECISIONS.md` | seen |  |
| 16 | All kinds of data, stable ids, history not rewritten | done | `src/shared/model.ts` | `e2e/core.spec.ts`: history stays as logged |  |
| 16 | Local save, durable queue, both versions of a conflict, accounts apart | done | `src/worker/sync.ts` | `e2e/sync.spec.ts`: accounts on one device |  |
| 16 | Server checks ownership; secrets, logs, consent | done | `src/worker/sync.ts` | `api/sync.test.ts`: refuses an app that holds the data of someone other |  |
| 16 | Timeouts, cancel, spending ceiling, quotas, cache | done | `src/worker/ai-core.ts` | `api/ai.test.ts`: stops AI and nothing else |  |
| 16 | Response time measured | limited | `src/worker/ai-core.ts` | seen | Logged per call; no live figure yet |
| 16 | Cost for 1, 10 and 100 people | done | `docs/COSTS.md` | seen |  |
| 17 | One private, correctable import, shown before approval, never twice | done | `src/app/lib/backup.ts` | `unit/backup.test.ts`: importing twice changes nothing |  |
| 17 | Unknown stays empty; ranges and estimates marked | done | `src/shared/engine/history.ts` | `unit/engine.test.ts`: unknown weight is never invented |  |
| 17 | Only after the owner's account is verified | limited | `src/app/lib/backup.ts` | `unit/backup.test.ts`: refused for anyone but the admin | The check runs in the app: against mistakes, not against someone who edits the file |
| 17 | No conclusions from one workout | done | `src/shared/engine/analytics.ts` | `unit/engine.test.ts`: trend needs four sessions |  |
| 18 | Requirement list with status and acceptance | done | `docs/REQUIREMENTS.md` | `unit/requirements.test.ts`: every row |  |
| 18 | Working rules and nine documents | done | `CLAUDE.md` | seen |  |
| 19 | Unit, integration, browser, types, lint, build, accessibility, permissions | done | `scripts/check.sh` | seen | Also in CI and in a WebKit engine |
| 19 | 18 acceptance scenarios | done | `docs/TEST_PLAN.md` | seen |  |
| 19 | Light, dark, both languages; emulated or physical stated | done | `docs/TEST_PLAN.md` | `e2e/progress.spec.ts`: both languages |  |
| 20 | No dead buttons, no fake results | done | `src/app/screens/nutrition/Scan.tsx` | `e2e/scan.spec.ts`: guests and servers without AI |  |
| 20 | Run instructions | done | `README.md` | seen | Followed from a fresh clone |
| 20 | Final report | done | `docs/PROGRESS.md` | seen | Given to the owner |
| 20 | A real address only if tested | done | `docs/PROGRESS.md` | seen | None is claimed |

## Earlier brief

| § | Requirement | Status | Code | Check | Note |
|---|---|---|---|---|---|
| O1 | A real product that learns the person | done | `src/shared/engine/learning.ts` | `unit/review.test.ts`: names what rises |  |
| O2 | Use the available tools actively | process | `docs/RESEARCH.md` | – |  |
| O3 | Several roles and mutual critique | process | `docs/PROGRESS.md` | – |  |
| O4 | Research for interface, motion, charts, sync, barcode, exercises, AI, tests | done | `docs/RESEARCH.md` | seen |  |
| O5 | The owner's profile apart from general rules | done | `src/shared/engine/defaults.ts` | `unit/engine.test.ts`: not imposed on others |  |
| O6 | Training rules, all editable | done | `src/app/screens/account/Personal.tsx` | `e2e/accounts.spec.ts`: principles |  |
| O7 | Evidence store with all fields | done | `src/shared/content/sources.ts` | `unit/sources.test.ts`: has unique ids |  |
| O7 | Search again when knowledge is old | done | `src/worker/research.ts` | `api/research.test.ts`: sends topic words only | On request; the library itself is refreshed by the procedure in SCIENCE_POLICY.md |
| O8 | Goals adapt volume, reps, effort, order, rest and warm-up | done | `src/shared/engine/defaults.ts` | `e2e/core.spec.ts`: beginner and advanced users |  |
| O8 | 4–6 to failure is not for everyone | done | `src/shared/engine/defaults.ts` | `unit/engine.test.ts`: 4–6 to failure |  |
| O9 | Onboarding follows the answers | done | `src/app/screens/Onboarding.tsx` | `e2e/gaps.spec.ts`: food only |  |
| O9 | Age, height, weight, sleep habits, food preferences | limited | `src/app/screens/nutrition/targets/index.tsx` | `e2e/targets.spec.ts`: asks only what is missing | Asked when needed; sleep comes from the log |
| O10 | Full body, upper/lower, push/pull/legs, custom | done | `src/shared/engine/planner.ts` | `e2e/gaps.spec.ts`: chosen split |  |
| O10 | Edit everything, templates, restore | done | `src/app/lib/training.ts` | `e2e/core.spec.ts`: a program version can be restored |  |
| O11 | Contents of the active screen | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: rest screen fits |  |
| O11 | Quality of execution per set | done | `src/shared/model.ts` | `unit/engine.test.ts`: poor technique |  |
| O12 | Warm-up factors and editing | done | `src/shared/engine/warmup.ts` | `unit/review.test.ts`: a barbell warm-up |  |
| O13 | Smart rest that learns; a link is not a cause | done | `src/shared/engine/rest.ts` | `unit/engine.test.ts`: rest learning stays silent |  |
| O14 | Double progression with machine steps | done | `src/shared/engine/progression.ts` | `unit/engine.test.ts`: coarse jumps |  |
| O14 | Sleep, recovery and accumulated load are weighed | limited | `src/shared/engine/recovery.ts` | `unit/engine.test.ts`: options not orders | Context and options, never a silent change of load |
| O15 | Library, own exercises, machines per gym | done | `src/shared/content/exercises.ts` | `e2e/review.spec.ts`: another machine brings its own load |  |
| O15 | Illustrations | limited | `src/shared/content/demos.ts` | `unit/demos.test.ts`: cover every built-in exercise | As above |
| O16 | Complete food module | done | `src/app/screens/nutrition/index.tsx` | `e2e/nutrition.spec.ts`: search on the device | Photo apart, see section 9 |
| O16 | Not a substitute for a doctor or dietitian | done | `src/app/screens/account/Device.tsx` | seen |  |
| O17 | Sleep and recovery linked to performance | done | `src/shared/engine/recovery.ts` | `unit/recovery.test.ts`: finds a link that is there |  |
| O17 | No score as a medical measure; native links prepared | done | `docs/ROADMAP.md` | `unit/recovery.test.ts`: one short night alone |  |
| O18 | List of coach actions | done | `src/app/coach/ops.ts` | `unit/coach.test.ts`: undo removes a logged set |  |
| O18 | "Why this rep range?" | done | `src/app/coach/answers.ts` | `unit/coach.test.ts`: separates preference, log and research |  |
| O18 | Does not agree automatically, invents nothing | done | `src/worker/coach-prompt.ts` | `unit/coach.test.ts`: invents nothing |  |
| O19 | Analytics and comparison of periods | done | `src/shared/engine/analytics.ts` | `unit/progress.test.ts`: periods compare the same machine |  |
| O20 | Its own calm, original identity | done | `docs/DESIGN_SYSTEM.md` | seen | A matter of taste; the owner decides |
| O20 | Small interactions and transitions | done | `src/app/styles.css` | seen |  |
| O20 | Home screen contents | done | `src/app/screens/Today.tsx` | seen |  |
| O20 | Workout: large numbers, last result beside, quick actions | done | `src/app/screens/Workout.tsx` | `e2e/gaps.spec.ts`: 320 px phone |  |
| O21 | Install, Android, tablet, desktop, safe areas, gestures, language | limited | `src/app/screens/Install.tsx` | `webkit/run.mjs`: what iOS needs is declared | Emulated only |
| O22 | Account, invite, share, copy, sync, backup, delete | done | `src/worker/account.ts` | `e2e/accounts.spec.ts`: empties server and device |  |
| O23 | Offline first, migrations, typed, error reports without private data | done | `src/worker/errors.ts` | `api/account.test.ts`: are scrubbed |  |
| O24 | Privacy and security list | done | `src/worker/security.ts` | `api/auth.test.ts`: sends security headers |  |
| O25 | Data model | done | `src/shared/model.ts` | `api/sync.test.ts`: round-trips |  |
| O26 | First workout marked, never a default for friends | done | `src/app/lib/backup.ts` | `e2e/core.spec.ts`: nothing personal prefilled |  |
| O27 | Development phases | process | `docs/PROGRESS.md` | – |  |
| O28 | Documents and own skills | done | `.claude/skills/nutrition-targets/SKILL.md` | seen |  |
| O29 | 21 acceptance checks | done | `docs/TEST_PLAN.md` | seen |  |
| O30 | Working principles | process | `CLAUDE.md` | – |  |
| O31 | Usable in a real workout, by a friend, premium on an iPhone | blocked | `docs/PROGRESS.md` | – | Needs publishing and a phone |
| O31 | Final report | done | `docs/PROGRESS.md` | seen | Given to the owner |
| O32 | Learns rest, rep zones and recovery | done | `src/shared/engine/learning.ts` | `unit/review.test.ts`: says nothing before |  |
| O32 | Learns suitable exercises, volume, slow muscles, program changes | done | `src/shared/engine/learning.ts` | `unit/review.test.ts`: a program change is judged |  |
| O33 | Transparent recommendations | done | `src/shared/engine/recommend.ts` | `unit/review.test.ts`: two devices that notice |  |
| O34 | Useful, optional reminders | done | `src/app/lib/notify.ts` | `unit/account.test.ts`: plans everything when they are off |  |
| O35 | Competitor review | done | `docs/RESEARCH.md` | seen |  |
| O36 | Fast with years of data; no AI for simple sums | done | `src/shared/engine/analytics.ts` | `unit/progress.test.ts`: analysed fast enough |  |
| O36 | The cheapest suitable model for each AI task | limited | `src/worker/ai-models.ts` | `unit/research.test.ts`: keeps the dear model | Added 2026-12-28; quality of the choices not measured without a key |
| O36 | Battery and memory | blocked | `src/app/ui/Demo.tsx` | – | Needs a phone |
| O37 | Independent review after each phase | process | `docs/PROGRESS.md` | – |  |
| O38 | Safety before data, function, speed and looks | done | `docs/SCIENCE_POLICY.md` | seen |  |
| O39 | Repeat until it works | process | `docs/PROGRESS.md` | – |  |

## Polish brief, 2026-12-28

| § | Requirement | Status | Code | Check | Note |
|---|---|---|---|---|---|
| P | One-hand workout screen: position, set out of planned, last time per set, copy, undo | done | `src/app/screens/Workout.tsx` | `e2e/polish.spec.ts`: last time is shown set by set | Reach by thumb was judged in emulated sizes |
| P | The input panel hides nothing important | done | `src/app/styles.css` | `e2e/polish.spec.ts`: nothing important hides behind the input panel | Four phone sizes |
| P | The navigation bar hides nothing | done | `src/app/styles.css` | `e2e/polish.spec.ts`: the last item sits above the navigation bar |  |
| P | Chest and back take turns when no muscle has priority; the same exercises and sets | done | `src/shared/engine/order.ts` | `unit/principles.test.ts`: chest | An existing program changes only from its day menu |
| P | Reorder an existing workout by the rule, with undo | done | `src/app/screens/training/index.tsx` | `e2e/polish.spec.ts`: an existing workout can be put in the chest and back order |  |
| P | One-time change or change to the program | done | `src/app/lib/training.ts` | `e2e/polish.spec.ts`: a swap and a new order stay in this workout until the person sends them to the program |  |
| P | Warm-up can be changed or skipped | done | `src/app/screens/Workout.tsx` | `e2e/polish.spec.ts`: the warm-up can be skipped, and the skip can be undone |  |
| P | Coach over a running workout, with the timer in view | done | `src/app/coach/InWorkout.tsx` | `e2e/polish.spec.ts`: the coach opens over the workout, logs, and the rest timer keeps running | Dictation is the phone keyboard’s own microphone |
| P | The phrases of the brief, word for word | done | `src/app/coach/brain.ts` | `unit/coach.test.ts`: logs, corrects and asks about the exercise in hand | Answered on the device, without AI |
| P | A set and its rest are saved together | done | `src/app/lib/rest-timer.ts` | `e2e/core.spec.ts`: rest timer is restored | 24 of 24 repeats under load |
| P | The person picks what the home screen shows | done | `src/app/screens/account/Device.tsx` | `e2e/polish.spec.ts`: the home screen shows what the person picked |  |
| P | Visible captions on the photo and barcode buttons | done | `src/app/screens/nutrition/Day.tsx` | seen |  |
| P | Lighter type on working screens | done | `src/app/styles.css` | seen |  |
| P | Lock screen, vibration, sound and VoiceOver on a real iPhone | blocked | `docs/TEST_PLAN.md` | – | Needs the owner’s phone |
