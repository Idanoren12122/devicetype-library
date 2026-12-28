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
| Unit tests | 633 of 633 |
| API tests against the real Worker | 75 of 75 |
| Browser tests (Chromium, phone size) | 140 of 140 |
| WebKitGTK, the engine family of Safari | 10 of 10 |
| Private copy in a sandboxed frame, iPhone width | 9 of 9 steps |
| Publishing checks (`npm run preflight`) | pass |

No test was removed or skipped to get there.

## Found and fixed last

The target check showed "give it two weeks" a moment before the answer was saved, so closing the app right then lost it. The GitHub run on the previous commit caught it. The answer is now saved first; the test that failed passed 20 times in a row.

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
