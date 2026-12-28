# Progress

Checked = implemented **and** verified by a test or in a running browser. How each was checked: `TEST_PLAN.md`.

- [x] Data model, sync protocol, engine (progression, warm-up, rest, plateau, planner, nutrition, recovery)
- [x] Exercise library (108) with muscle map and original movement drawings; Israeli food table (4,444 foods)
- [x] Evidence library: 87 sources, checked against PubMed / Crossref
- [x] Server: accounts, invites, sync, shares, catalog, food proxy, AI proxy, push
- [x] App shell, service worker, offline use, update flow
- [x] Onboarding (training or food only), Today, active workout, programs, split choice, library
- [x] Nutrition: targets, diary, search, barcode, recipes, supplements and reminders, weekly calibration
- [x] Recovery, progress, "what the log has taught us", photos on the device, export, backup and restore
- [x] Coach on the device; AI coach and meal photos against stand-in replies
- [x] Accounts, settings, friends, shares, admin
- [x] Opening page and design, phone and wide screens, light and dark, Hebrew and English
- [x] Automated accessibility check, layouts from 320 px, loading speed
- [x] Independent code, QA, security, design and requirement reviews; findings fixed with regression tests
- [x] Search for new studies, a model for each AI task, publishing checks
- [x] Ten scenarios in a WebKit engine
- [x] All requirements checked again, with a table that a test keeps true (`REQUIREMENTS.md`)
- [x] The GitHub workflow passed on the pull request
- [x] README followed from a fresh clone; documents brought up to date
- [x] Polish round: workout screen for one hand, coach over the workout, chest and back order, a home screen each person arranges
- [x] A private copy without a server, for trying on a phone; completion report (`FINAL_REPORT.md`)
- [x] Repair pass over the whole app by separate workers, then an independent review of the combined change (`FINAL_REPORT.md`)
- [x] Opening page in seven approved scenes with one 3D string

## Blocked: needs the owner

| What | Missing |
|---|---|
| Public address, and with it use on a phone and by friends | Approval to deploy, and a Cloudflare token that may upload a Worker (the first try was refused) |
| AI answers, reading meal photos, measuring their accuracy | Anthropic API key (paid), weighed meals (`MEAL_EVAL.md`) |
| USDA foods (the service answers; the shared demo key is over its limit) | Free FDC key |
| Installing, camera (HEIC), notifications, keyboard and VoiceOver on an iPhone | A physical iPhone and the public address |

## Known limits, accepted

- Registering with an invitation reveals whether a username is taken.
- The admin-only check on private imports runs in the app: it prevents mistakes, not a person who edits the file.
- `npm audit`: none in what ships; 4 moderate ones in the build tool chain (workbox-build).
- Movement drawings are schematic and were not reviewed by a coach.
