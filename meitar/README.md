# Form

Called Meitar until 2026-12-28; folder, storage and protocol names keep `meitar`.

Personal training and nutrition app. Hebrew first, English included. Installs on the iPhone Home Screen, works offline, and explains every suggestion. This folder is self-contained; the rest of the repository is unrelated.

## Run it locally

Needs Node 22+. No accounts, no keys.

```bash
cd meitar
npm ci
cp .dev.vars.example .dev.vars
node scripts/gen-vapid.mjs --all     # prints values for PEPPER, SETUP_CODE and push keys; paste them into .dev.vars
npm run dev                          # app on http://localhost:5173, API on :8787
```

To run the real production build with the service worker (offline, install): `npm run preview` → http://localhost:8787

**Windows:** install WSL (`wsl --install` in PowerShell, then restart), open Ubuntu, install Node 22 (for example with [nvm](https://github.com/nvm-sh/nvm)), clone the repo **inside** the Linux home folder (`~/`, not `/mnt/c`, which is slow) and run the commands above. `localhost` opens in the Windows browser as usual.

A `localhost` address works only on that computer. An iPhone or a friend needs the public address below.

## Put it online

Free tier of Cloudflare Workers + D1. This makes the site public, so it is a deliberate step, never automatic.

```bash
npx wrangler login
npx wrangler d1 create meitar        # put the printed database_id into wrangler.jsonc
npx wrangler secret put PEPPER       # required; losing it locks everyone out
npx wrangler secret put SETUP_CODE   # required once
npx wrangler secret put ANTHROPIC_API_KEY   # optional: AI coach, meal photos (paid usage)
npx wrangler secret put FDC_API_KEY         # optional: USDA foods
# optional push: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
npm run build && npm run preflight   # optional rehearsal: checks everything, publishes nothing
npm run deploy                       # builds, checks, runs migrations, publishes; prints the address
npm run smoke -- https://ADDRESS     # checks the live address, reads only
```

The first account is created at `/register` with `SETUP_CODE` and becomes the admin. After that, registration is by invite only.

**Order for the first time:** 1. everything above without `ANTHROPIC_API_KEY` ($0). 2. Register yourself with `SETUP_CODE` at once: until then anyone who has the code could become the admin. 3. The iPhone list in `docs/TEST_PLAN.md`. 4. Invite one friend. 5. AI last: set a spending limit at Anthropic, then the key, then check `AI_MONTHLY_BUDGET_USD`.

**Going back:** `npx wrangler rollback` returns the previous version of the code. The database can be returned to a point in the last 7 days with `npx wrangler d1 time-travel restore meitar --timestamp=…`; this also undoes what people logged since, so prefer the code rollback. **Taking it offline:** `npx wrangler delete` removes the app; the database stays until it is deleted separately.

## Use it

- **iPhone:** open the address in Safari → Share → Add to Home Screen. Notifications work only from the installed app.
- **Invite a friend:** Settings → Friends → create a link. It can be revoked. Every friend gets a separate, private account.
- **Share a program:** open the program → ⋯ → Share. Only exercises, sets and rep ranges are included.
- **Templates (admin):** Admin → Catalog. A new version is offered to people; it never overwrites their program.
- **Backup and restore:** Settings → Data. JSON holds everything, CSV is for spreadsheets. Importing the same file twice does not duplicate.
- **Delete:** Settings → Account. See the retention table in `docs/ARCHITECTURE.md`.

## Develop

`CLAUDE.md` has commands and rules. Docs: [product](docs/PRODUCT_SPEC.md) · [architecture](docs/ARCHITECTURE.md) · [design](docs/DESIGN_SYSTEM.md) · [science](docs/SCIENCE_POLICY.md) · [decisions](docs/DECISIONS.md) · [tests](docs/TEST_PLAN.md) · [costs](docs/COSTS.md) · [meal photos](docs/MEAL_EVAL.md) · [requirements](docs/REQUIREMENTS.md) · [progress](docs/PROGRESS.md) · [roadmap](docs/ROADMAP.md)
