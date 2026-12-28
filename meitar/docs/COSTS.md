# Running costs

Prices were read on the linked official pages on **2026-12-27**, in US dollars without tax. Usage figures are assumptions, not measurements. Check the [Claude](https://platform.claude.com/docs/en/about-claude/pricing) and [Cloudflare](https://developers.cloudflare.com/workers/platform/pricing/) pages before relying on a number.

## In short

| Per month | 1 user | 10 users | 100 users |
|---|---|---|---|
| Everything except AI (Workers Free) | $0 | $0 | $0, or $5 on Workers Paid |
| AI with a model for each task (configured) | about $3.50 | about $35 | about $340 |
| AI with `claude-opus-5-6` for everything | about $6 | about $60 | about $600 |
| AI with `claude-haiku-5-5` for everything | about $0.20 | about $2 | about $16 |

- The app is complete without AI, so $0 is a real option.
- `AI_MONTHLY_BUDGET_USD` is **10** for the whole server. With the configured models that covers about three people with the usage below, not ten. When it is reached, AI pauses until the next month (UTC) and the rest keeps working.
- One person may use at most `AI_USER_SHARE_PERCENT` (40) of that budget; the server's owner has no share limit. Cost is booked before a call, with input at the 1.25× cache-write price, and corrected afterwards, so parallel calls cannot pass the ceiling. Set a limit at Anthropic too.
- **None of the model choices was compared live**: no key exists yet. They rest on price and on how hard the task is.

## Which model does what

Chosen in `src/worker/ai-models.ts`; one setting per task in `wrangler.jsonc` overrides it, and `COACH_MODEL` sets one model for everything.

| Task | Model | Why |
|---|---|---|
| Logging, "what did I lift last time", trends, targets, load, warm-up | none, on the device | Calculated by tested code: free, instant, offline |
| Finding new studies | none | A direct search in PubMed records |
| Ordinary coach question | `claude-sonnet-5-6` | Reads tool results and explains them |
| Building a program, a plateau, "why", research, pain | `claude-opus-5-6` | Weighs many facts; a wrong answer costs most. The conversation then stays on it, because switching back would lose the cache and the reasoning |
| Meal described in words | `claude-haiku-5-5` | Splits text into foods; the numbers come from food tables |
| Meal photo or label | `claude-sonnet-5-6` | To be measured on weighed meals first (`MEAL_EVAL.md`) |

## AI

**Free tier or trial?** Neither: "The Claude API has no free tier or self-serve trial", and the smallest credit purchase is $5 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

| $ per million tokens | Input | Cache write (5 min) | Cache read | Output |
|---|---|---|---|---|
| Claude Opus 5.6 | 4.00 | 5.00 | 0.20 | 20.00 |
| Claude Sonnet 5.6 | 2.00 | 2.50 | 0.10 | 10.00 |
| Claude Haiku 5.5 (prompts up to 100k tokens) | 0.10 | 0.125 | 0.01 | 0.50 |

Assumed for every user, every day:

| | Photo reading | Coach question |
|---|---|---|
| How often | 2 | 3 |
| Tokens | One photo of 1600 × 1200 = ⌈1600/28⌉ × ⌈1200/28⌉ = 2,494 ([formula](https://platform.claude.com/docs/en/build-with-claude/vision)); instructions and schema about 2,600; answer with thinking about 900 | Two calls (question, then tool result): 6,500 read from cache each, 3,800 written to cache in total, 500 of answer with thinking each |
| Opus 5.6 | $0.038 | $0.042 |
| Sonnet 5.6 | $0.019 | $0.021 |
| Haiku 5.5 | $0.0010 | $0.0011 |

A month is 30 days: users × 30 × (2 × reading + 3 × question). With a model for each task, one question in five is assumed to need the stronger one. A second photo adds about $0.01 with Opus. Instructions, schema and answer sizes are estimates from text length, and thinking varies a lot, so expect the real figure to be off by a factor of two either way. A question that finds no warm cache costs more. `GET /api/admin/overview` shows the estimated spend of the current month; the provider's console shows the bill.

Worst case under the limits, per user and month: 15 readings a day about $9, 40 questions a day about $50 if all of them need the stronger model. The monthly ceiling stops both.

**Response time.** Every completed call writes one log line with the model, milliseconds and output size, without a person or content (`npx wrangler tail`). No live figure exists yet, because no live call was made.

## Cloudflare

**Free tier or trial?** Workers Free is a permanent plan, not a trial. Above its limits requests fail until the daily reset at 00:00 UTC; nothing is billed.

| | Workers Free | Workers Paid, from $5 a month | 100 users need about |
|---|---|---|---|
| Requests to the API | 100,000 a day | 10 million a month, then $0.30 per million | 6,000 a day |
| CPU time | 10 ms per request | 30 million ms a month, then $0.02 per million | see below |
| Static files | free, unlimited | free, unlimited | – |
| D1 rows written | 100,000 a day | 50 million a month, then $1 per million | 25,000 a day |
| D1 rows read | 5 million a day | 25 billion a month, then $0.001 per million | well below 1 million a day |
| D1 storage | 5 GB in total | 5 GB, then $0.75 per GB-month | under 1 GB for the first year |
| Durable Objects (timers) | 100,000 requests a day | 1 million a month, then $0.15 per million | 3,000 a day |
| Point-in-time restore | 7 days | 30 days | – |

Sources: [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [limits](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

Assumed per user and day: 60 API requests, 60 changed records (two written rows each), 40 syncs that write, 30 rest timers.

**Reasons to move to Workers Paid before the limits force it:** 30 instead of 7 days of restore history, and CPU time. Handling two photos of 300 KB took about 4 ms of CPU in Node on a development machine, and about 8 ms at 700 KB, so large photos may exceed the free 10 ms. The app should send about 400 KB or less per photo.

## Free services

| Service | Terms |
|---|---|
| [Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/) | Free, permanent. 15 product and 10 search requests a minute per IP address. Data under ODbL: show the source |
| [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/) | Free key, permanent. 1,000 requests an hour. Public domain (CC0) |
| [Europe PMC](https://europepmc.org/RestfulWebService) | Free, no key. Carries the PubMed records; used only when someone taps "search PubMed". Results cached for 14 days |
| Web Push | No charge from this app's side; no account needed |

All users share the Worker's outgoing addresses, so the Open Food Facts limit applies to the server as a whole. Results are cached for 7 to 30 days.

## Not verified

- Real token counts and CPU times: no call to a live model and no deployment was made.
- The price of Workers Logs beyond the included amount, and whether 100 active users fit the free plan's CPU limit.
- How Open Food Facts counts requests from Cloudflare addresses shared with other customers.
- A custom domain is optional and not included; `workers.dev` addresses are free.
