# Completion report, 2026-12-28

Everything that can be built without the owner is built. The briefs are **not** complete as a whole: 10 requirements are blocked and 15 work with a limit. Each one, with its reason, is in `REQUIREMENTS.md`.

| Requirements (242) | |
|---|---|
| Done and checked | 208 |
| Work, with a stated limit | 15 |
| Blocked: need a key, a published address or a phone | 10 |
| About the way of working | 9 |

## Checks, all run again on this version

| Check | Result |
|---|---|
| Types, lint, production build | pass |
| Unit tests | 689 of 689 |
| API tests against the real Worker | 80 of 80 |
| Browser tests (Chromium, phone size) | 212 of 212, and one that only takes pictures on request. In the last full run one new test clicked faster than the double-tap guard allows; it now waits, and passed 8 of 8 |
| WebKitGTK, the engine family of Safari | 10 of 10 |
| Private copy in a sandboxed frame, iPhone width | 9 of 9 steps |
| Publishing checks (`npm run preflight`) | pass |

No test was removed or skipped to get there.

## Repair pass over the whole app

Workers with separate files, then an independent review of everything together:

- **Workout:** the chosen load and warm-up steps survive a reload and a change of exercise; skip and undo at every stage; work sets no longer hide behind the rest timer.
- **Nutrition and recovery:** portions, estimate marks and averages; no scientific number changed.
- **Reliability:** 16 defects, among them an older app erasing fields a newer one wrote.
- **iPhone flow:** the coach answers about rest and about a load that feels wrong; no rest after the last set; messages sit above the input panel; loadable swaps first; the installation hint comes before the first question.
- **Accessibility and direction:** messages reachable over open sheets; ranges in the right order in Hebrew; focus and 44 px targets.
- **Independent review:** four confirmed defects, fixed with tests: a setting lost after an update, two groups of coach phrases read as something else, long dish names that could not be logged again.

Known and left: fields from a newer version are not part of a device backup; a new field nested inside an exercise of a workout is not kept by an older app.

## Never checked

- Anything on a physical iPhone: camera and HEIC, keyboard, VoiceOver, notifications, battery.
- A real AI model: coach conversation, reading meal photos, their accuracy, speed and cost. Tests use stand-in replies.
- USDA search with a real key.
- A published server.

## State of publishing

Nothing is public. An empty database exists in the owner's Cloudflare account. One upload was tried with approval and was refused by Cloudflare ("No access to the specified resource"); the cause was not found, because the owner then asked to try the app privately first. A private copy without a server (`npm run build:private`) is what the owner tries on a phone.

## What only the owner can do

1. Try the private copy on an iPhone and say what is wrong.
2. Decide whether to publish. The refused upload has to be solved first, probably a permission of the token.
3. If wanted: a paid Anthropic key, a free USDA key, and weighed meals for measuring photo accuracy (`MEAL_EVAL.md`).
