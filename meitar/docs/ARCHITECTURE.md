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

Every entity is a record `{id, type, hlc, deleted, data}`.

- `id` is a client-generated UUID (or the type name for singletons), so re-sending is idempotent → no duplicates.
- `hlc` is a hybrid logical clock `ms(13)-counter(4)-device(8)`, compared as a string. Last writer wins **per record**. Sets are separate records, so two devices logging in the same workout merge instead of overwriting.
- The server stamps an increasing per-user `seq` on each accepted write. Clients pull `seq > cursor`.
- A push is one D1 transaction: sequence numbers are reserved and used inside it, so a reader never sees `n+1` before `n`. The reply omits what the request itself wrote (it may reappear when `more` forces paging; that is harmless).
- A stale write is a no-op and the winning version comes back in `changes`, possibly with a `seq` below the cursor. Clients therefore apply every returned change by comparing `hlc`.
- `rejected` codes: `invalid`, `too_large` (64 KB, `message` 256 KB), `clock_skew`, `bad_id` (singletons), `type_mismatch`, `quota` (40 MB per account; tombstones always pass). A rejected change will never succeed unchanged, except `clock_skew` and `quota`. The whole request body may be 8 MB; clients should send about 200 changes at a time to stay inside the free plan's CPU limit.
- Deletes are tombstones. An HLC more than 5 minutes ahead of server time is rejected (a broken clock must not win forever).

## HTTP API

All under `/api`. JSON in/out. Errors: `{ "error": { "code": string, "message": string } }`; branch on `code`. 401 always means "no valid session" (or a failed login/recovery); a wrong password while signed in is 403 `bad_credentials`. 429 carries `Retry-After`, except `ai_limit` (see `/ai/usage`). State-changing requests require header `X-Meitar: 1` and same-origin `Origin` (CSRF), on top of `SameSite=Strict`.

| Method, path | Auth | Body → result |
|---|---|---|
| GET `/health` | – | `{ok, version, features:{ai, usda, push}}` |
| POST `/auth/register` | – | `{username, name, key, recoveryKey, inviteCode?, setupCode?}` → `{user}` + cookie |
| POST `/auth/login` | – | `{username, key}` → `{user}` + cookie |
| POST `/auth/recover` | – | `{username, recoveryKey, newKey, newRecoveryKey}` → `{user}` + cookie, revokes other sessions |
| POST `/auth/logout` | user | – |
| GET `/auth/me` | user | `{user:{id, username, name, role}}` |
| POST `/auth/password` | user | `{key, newKey}` revokes other sessions |
| POST `/sync` | user | `{cursor, changes: Change[≤500]}` → `{cursor, changes, more, rejected:[{id, code}]}` |
| GET `/account/export` | user | full JSON of everything the server holds on the user |
| DELETE `/account` | user | `{key}`; hard delete of all rows |
| GET `/catalog` | – | `Catalog` (ETag) |
| GET `/invites`, POST `/invites`, DELETE `/invites/:code` | user | `{invites: [{code, uses, maxUses, expiresAt}]}`; POST `{maxUses?: 1–10 = 1, days?: 1–60 = 14}` → the invite |
| GET `/invites/:code` | – | `{valid, from}` (inviter's display name only, null when invalid) |
| GET `/shares`, POST `/shares`, DELETE `/shares/:code` | user | `{shares: [{code, name, createdAt}]}`; body `SharedProgram` → `{code}`; the server blanks item notes and machine ids |
| GET `/shares/:code` | – | `{program: SharedProgram, from}` |
| GET `/foods/search?q=&lang=` | user | `{foods: (Food & {id})[], sources: ('off'\|'usda')[]}`, `sources` = databases that answered; cached; 502 `foods_unavailable` |
| GET `/foods/barcode/:code?lang=` | user | `{food: Food & {id}}` or 404 |
| POST `/ai/coach` | user | `{messages, context, lang}` → SSE stream (protocol: header of `src/worker/ai.ts`) |
| POST `/ai/meal` | user | `{text?, image?:{media_type,data}, lang}` → `{items: MealItem[]}` all `estimated: true` |
| GET `/ai/usage` | user | `{used, limit, resetsAt}` |
| GET `/push/key`, POST/DELETE `/push/subscription`, PUT `/push/schedule` | user | `{key}`; `{endpoint}` (a `PushSubscription` JSON works; its keys are ignored); schedule `{at: number[≤64]}` (epoch ms, ≤ 60 days ahead) replaces the previous one, `[]` cancels |
| POST `/errors` | – | `{name, message, version, where}` scrubbed, rate limited |
| `/admin/*` | admin | `GET overview`, `GET users`, `POST users/:id/disabled {disabled}`, `PUT catalog` (body `version` = the version being replaced, else 409; the server assigns the next), `GET errors` |

Admin endpoints return account metadata and counts only – never records, conversations or health data. No endpoint exists that would.

### Passwords

The browser stretches the password (PBKDF2-SHA256, 600k iterations, salt = `meitar|` + lowercase username) and sends only the 32-byte hex `key`. The server stores `HMAC-SHA256(pepper, salt ‖ key)` with a random per-user salt and compares in constant time. This keeps the raw password off the wire and logs and fits the free plan's CPU limit. A recovery code generated on the device (shown once) is handled the same way, since there is no e-mail provider.

### Push

Pushes carry **no payload**; the service worker decides what to show from local data. So no health information passes through Apple/Google, and the server stores only timestamps.
