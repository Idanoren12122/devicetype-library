# Architecture

Meitar is one deployable unit: a Cloudflare Worker that serves an installable PWA and a small JSON API, with D1 (SQLite) behind it.

```
iPhone / Android / desktop PWA
 ├─ React UI
 ├─ Engine (src/shared/engine)   deterministic, pure, no I/O – all training/nutrition rules
 ├─ Coach  (src/app/coach)       on-device parser first; optional Claude; tools run HERE, on local data
 ├─ Dexie / IndexedDB            the primary store; every tap is written here first
 └─ Sync                         push dirty records, pull by cursor
        │ HTTPS, same origin, HttpOnly cookie
Cloudflare Worker (src/worker, Hono)
 ├─ auth, invites, shares, catalog/admin, foods proxy, AI proxy, push
 ├─ D1: users, sessions, records, …
 └─ Durable Object per user: alarm → Web Push (rest timer / reminders)
```

## Principles

1. **Local first.** The UI never waits for the network. Server = backup + multi-device + sharing.
2. **Engine ≠ AI.** `src/shared/engine` is pure TypeScript with unit tests. The AI can only *read* engine output and *call the same actions the UI calls*.
3. **The server is a dumb, strict vault.** It validates every record against `src/shared/model.ts`, scopes every query by the session's `user_id`, and knows nothing about training.
4. **Coach tools run on the client.** The model never gets a database handle, so it cannot reach another account by construction.

## Sync

Every entity is a record `{id, type, hlc, deleted, base?, data}`.

- `id` is a client-generated UUID (or the type name for singletons), so re-sending is idempotent → no duplicates.
- `hlc` is a hybrid logical clock `ms(13)-counter(4)-device(8)`, compared as a string. Last writer wins **per record**. Sets are separate records, so two devices logging in the same workout merge instead of overwriting.
- The server stamps an increasing per-user `seq` on each accepted write. Clients pull `seq > cursor`.
- A push is one D1 transaction: sequence numbers are reserved and used inside it, so a reader never sees `n+1` before `n`. The reply omits what the request itself wrote (it may reappear when `more` forces paging; that is harmless).
- A stale write is a no-op and the winning version comes back in `changes`, possibly with a `seq` below the cursor. Clients therefore apply every returned change by comparing `hlc`.
- `rejected` codes: `invalid`, `too_large` (64 KB, `message` 256 KB), `clock_skew`, `bad_id` (singletons), `type_mismatch`, `quota` (40 MB per account; tombstones always pass). A rejected change will never succeed unchanged, except `clock_skew` and `quota`. The whole request body may be 8 MB; clients should send about 200 changes at a time to stay inside the free plan's CPU limit.
- `base` is the server version (HLC) an edit started from: `null` = new on that device, absent = the client does not know. The server stores it and returns it on every `Change`, so a device whose own unsent edit is `change.base` knows that its edit was seen and only the receipt was lost.
- **`conflicts: Change[]`** lists the versions that accepted writes replaced without their author having seen them. The write still wins; the client keeps the other version and lets the person choose. A version is reported when all of these hold: `base` was sent (`null` counts), it is not the stored `hlc`, the stored version comes from another device (last 8 characters of the HLC), and the content differs (two deletions are equal).
  - The replaced version is kept with the record. A repeated push after a lost reply therefore reports the same conflict again, and so does a newer edit from the same device that still names the old `base`. Store conflicts by `id` + `hlc` so a repeat is harmless.
  - The copy is dropped by the next edit that names the current version as its `base` (or one without a conflict), and after 30 days in any case. It does not count towards the 40 MB.
  - A write that *loses* is not in `conflicts`: its author gets the winner in `changes` and still has its own version.
  - Detection and write are one SQL statement inside the push transaction, so two devices pushing at once cannot both miss each other.
- **App versions differ between devices.** A field this version does not know, or a new choice in `profile`/`prefs`, is kept with the row (`Rec.newer`) and sent back with the next edit; other records it cannot read wait in `kv` (`later:<id>`) and are tried again on every sync. So an older app neither erases nor hides what a newer one wrote.
- The app sends deletions first (in a full account they make room), at most 200 records and about 2 million characters a request. A record over 256 KB is set aside as `too_large` without being sent.
- A reply cursor behind the one that was sent means the database was restored: the app offers everything it holds again, without a `base`.
- Deletes are tombstones. An HLC more than 5 minutes ahead of server time is rejected (a broken clock must not win forever).

## HTTP API

All under `/api`. JSON in/out. Errors: `{ "error": { "code": string, "message": string } }`; branch on `code`. 401 always means "no valid session" (or a failed login/recovery); a wrong password while signed in is 403 `bad_credentials`. The app sends `X-Meitar-Account` with the account whose data is open; if the browser's session belongs to someone else, the answer is 401 `other_account` and nothing is read or written. 429 carries `Retry-After`, except `ai_limit` and `ai_scan_limit` (see `/ai/usage`). State-changing requests require header `X-Meitar: 1` and same-origin `Origin` (CSRF), on top of `SameSite=Strict`.

| Method, path | Auth | Body → result |
|---|---|---|
| GET `/health` | – | `{ok, now, version, features:{ai, usda, push}}`; `now` = server time in epoch ms, for measuring a wrong device clock (an HLC more than 5 minutes ahead is rejected). 503 with `ok: false` when `PEPPER` is missing |
| POST `/auth/register` | – | `{username, name, key, recoveryKey, inviteCode?, setupCode?}` → `{user}` + cookie |
| POST `/auth/login` | – | `{username, key}` → `{user}` + cookie |
| POST `/auth/recover` | – | `{username, recoveryKey, newKey, newRecoveryKey}` → `{user}` + cookie, revokes other sessions |
| POST `/auth/logout` | user | – |
| GET `/auth/me` | user | `{user:{id, username, name, role}}` |
| POST `/auth/password` | user | `{key, newKey}` revokes other sessions |
| POST `/sync` | user | `{cursor, changes: Change[≤500]}` → `{cursor, changes, more, conflicts: Change[], rejected:[{id, code}]}` |
| GET `/account/export` | user | full JSON of everything the server holds on the user |
| DELETE `/account` | user | `{key}`; hard delete of all rows |
| GET `/catalog` | – | `Catalog` (ETag) |
| GET `/invites`, POST `/invites`, DELETE `/invites/:code` | user | `{invites: [{code, uses, maxUses, expiresAt}]}`; POST `{maxUses?: 1–10 = 1, days?: 1–60 = 14}` → the invite |
| GET `/invites/:code` | – | `{valid, from}` (inviter's display name only, null when invalid) |
| GET `/shares`, POST `/shares`, DELETE `/shares/:code` | user | `{shares: [{code, name, createdAt}]}`; body `SharedProgram` → `{code}`; see [Sharing](#sharing-and-templates) |
| GET `/shares/:code` | – | `{program: SharedProgram, from}` |
| GET `/foods/search?q=&lang=` | user | `{foods: (Food & {id})[], sources: ('off'\|'usda')[]}`, `sources` = databases that answered; cached 7 days; 502 `foods_unavailable`; see [Food data](#food-data) |
| GET `/foods/barcode/:code?lang=` | user | `{food: Food & {id}}` or 404 |
| GET `/research/search?q=` | user | `{studies: NewStudy[], query}` from PubMed records at Europe PMC: reviews first, then trials; withdrawn papers dropped; only topic words are sent; 12 a minute, cached 14 days; 502 `research_unavailable`. Rules: `SCIENCE_POLICY.md` |
| POST `/ai/coach` | user | `{messages, context, lang}` → SSE stream (protocol: header of `src/worker/ai.ts`) |
| POST `/ai/meal` | user | `{text, lang}` → `{items: MealItem[]}` all `estimated: true`, `amountSource` `user` (amount was stated) or `unknown` |
| POST `/ai/meal-scan` | user | `{images: [{media_type, data}] (1–2), hint?, lang}` → `MealScanResult`, a draft (protocol: header of `src/worker/meal-scan.ts`) |
| GET `/ai/usage` | user | `{used, limit, scans: {used, limit}, budgetReached, resetsAt}`; limits are 0 without an AI key |
| GET `/push/key`, POST/DELETE `/push/subscription`, PUT `/push/schedule` | user | `{key}`; `{endpoint}` (a `PushSubscription` JSON works; its keys are ignored); schedule `{at: number[≤64]}` (epoch ms, ≤ 60 days ahead) replaces the previous one, `[]` cancels |
| POST `/errors` | – | `{name, message, version, where}` scrubbed, rate limited |
| `/admin/*` | admin | `GET overview` (counts, `aiSpend: {usd, limitUsd}` for the month, audit log), `GET users`, `POST users/:id/disabled {disabled}`, `PUT catalog` (body `version` = the version being replaced, else 409; the server assigns the next, also per template), `GET errors` |

Admin endpoints return account metadata and counts only – never records, conversations or health data. No endpoint exists that would.

### Passwords

The browser stretches the password (PBKDF2-SHA256, 600k iterations, salt = `meitar|` + lowercase username) and sends only the 32-byte hex `key`. The server stores `HMAC-SHA256(pepper, salt ‖ key)` with a random per-user salt and compares in constant time. This keeps the raw password off the wire and logs and fits the free plan's CPU limit. A recovery code generated on the device (shown once) is handled the same way, since there is no e-mail provider.

### Push

Pushes carry **no payload**; the service worker decides what to show from local data. So no health information passes through Apple/Google, and the server stores only timestamps.

### AI calls

- Every feature works without AI. Without a key the endpoints answer 503 `ai_unavailable`.
- Two daily limits per user: questions and meal descriptions (`AI_DAILY_LIMIT`), photo readings (`AI_SCAN_DAILY_LIMIT`). A failed call is given back.
- One invited person can use at most `AI_USER_SHARE_PERCENT` (40) of the monthly ceiling below; the owner is not limited.
- The server picks the model by task (`src/worker/ai-models.ts`, `COSTS.md`); the app cannot ask for one.
- One monthly ceiling for the whole server (`AI_MONTHLY_BUDGET_USD`, UTC month). Before a call its worst case is reserved in one atomic statement; afterwards the reservation is replaced by the cost computed from the token counts the provider reports, per model including fallbacks. When the next worst case does not fit, the answer is 503 `ai_budget` and everything else keeps working. The figure is an estimate from the price table in `src/worker/ai-core.ts`: set a spend limit at the provider as well.
- The model gets what the request contains and nothing else. A photo request has no field for goals, targets or weight, and unknown fields are refused.
- Text in photos, hints and notes is marked as data. The answer is parsed against a schema, checked for plausibility, and becomes a draft; the model cannot write anything.

### Food data

Values are per 100 of `basis`. A value that is missing at the source is `null` (fibre) or absent (`micros`), never 0.

- **Open Food Facts** stores all weights in grams per 100 g or 100 ml; they are converted to `MICRO_UNITS`. Sodium comes from `sodium`, or from `salt` ÷ 2.5 (Regulation (EU) 1169/2011, Annex I) when only salt is given. `basis` is `ml` when the package or serving size is given as a volume, because `nutrition_data_per` says "100g" for drinks too. `sourceVersion` is the day the product was last edited.
- **USDA** nutrients are read by nutrient id *and* unit; values in IU are left out. `sourceVersion` is the publication date.
- Entries whose energy or macros are missing or impossible per 100 are dropped; ones that do not add up are `estimated: true`. Impossible details (sugars above carbohydrates, over 1 g of a trace nutrient) are dropped alone.

### Sharing and templates

A shared program is rebuilt from a list of allowed fields: names of the program and its days, kind, and per exercise the id, sets, reps, effort, rest and warm-up percentages, plus the structure of custom exercises it uses. Notes, machine ids and the free text of custom exercises are blanked, anything else a client sends is ignored. Names are shown as written, so the app should show them before sharing.

Deleting a share or an invitation takes effect with the next request: 404, or `valid: false`. Copies that others already saved are theirs.

A catalog template's `version` rises by one when its program changes and at no other time; the client's number is ignored.

## Movement drawings and wide screens

`shared/content/demos.ts` describes each movement as poses of one jointed figure plus a generic machine; `ui/Demo.tsx` draws and animates it as SVG. All 108 built-in exercises have one, custom exercises only when pattern and equipment match. The code is original, about 25 KB compressed, loaded on demand and stored for offline use. Reduced motion shows still positions.

`Page wide` puts a screen in two columns from 1100 px, the first one sticky. Below that the same markup is one column in reading order.

**Nested writes.** `write()` tells listeners only when the outermost Dexie transaction has completed. An inner one reports completion before the data can be read.

## Data ownership, retention and backup

**Photos.** Progress photos never leave the device: no endpoint accepts them. A meal photo is sent only when a reading is requested, passes through the Worker's memory to the AI provider, and is not stored, cached or logged here. The app keeps photos in IndexedDB, so they are only as safe as the device and the exported backup.

| Data on the server | Deleted |
|---|---|
| Records | content when the user deletes the record (an empty tombstone stays, so other devices delete it too); everything with the account |
| Overwritten versions kept for `conflicts` | with the next informed edit, at the latest after 30 days |
| Shares, invitations | when withdrawn; invitations also 30 days after they expire |
| Sessions, rate limits, food search cache | when they expire (daily sweep) |
| Push subscriptions and scheduled times | when turned off, or when the push service reports the subscription gone |
| Daily AI counters | after 60 days |
| Monthly AI spend (one number, no user) | after about 13 months |
| Scrubbed error reports | 30 days after the last occurrence |
| Audit log of admin actions | after 365 days; a deleted account's id is removed at once |

`DELETE /account` removes all rows of the user in one transaction.

**Backups.** D1 Time Travel keeps the database restorable to any minute of the last 7 days (Workers Free) or 30 days (Workers Paid). It is always on and cannot be switched off ([Cloudflare](https://developers.cloudflare.com/d1/reference/time-travel/), read 2026-12-27). So deleted data, whole accounts included, survives in that history for 7 or 30 days, and the privacy text should say so. After a restore, repeat account deletions made since the restore point. Restoring overwrites the database in place; devices notice a cursor from the future and sync from the start.

Time Travel does not help if the Cloudflare account itself is lost. For that: `npx wrangler d1 export meitar --remote --output=backup.sql` (contains everyone's records: encrypt it, and delete it on the same schedule), and each user's own export.

**Outside this server.** Anthropic deletes API inputs and outputs within 30 days, keeps content flagged for policy violations up to 2 years, and does not train on it without express permission ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), read 2026-12-27). Food searches reach Open Food Facts and USDA from the Worker, without any user reference.
