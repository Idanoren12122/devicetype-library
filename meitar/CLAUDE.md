# Meitar – working notes

Local-first fitness PWA. Read `docs/ARCHITECTURE.md` before touching sync, auth or AI; `docs/SCIENCE_POLICY.md` before changing any training or nutrition number.

## Commands
`npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` (unit) · `npm run test:api` (real wrangler) · `npm run build` · `npx playwright test --trace off` (needs a build)

## Map
- `src/shared/model.ts` every entity. `src/shared/engine/` pure, deterministic rules, no I/O. `src/shared/content/` exercises, sources.
- `src/app/lib/db.ts` the only way to write (`put/patch/remove/write`); `useLiveQuery` / `useAll` / `useOne` / `useByA` to read. `lib/training.ts` workout + program actions.
- `src/app/ui/kit.tsx`, `ui/charts.tsx`, `styles.css` the design system. `src/worker/` API.

## Rules
- Both languages inline: `t('עברית', 'English')`, `tl(l10n)`. Everyday Hebrew, gender-neutral (infinitives, no "לחץ/לחצי"). Logical CSS only (`inset-inline`, `margin-inline`), numbers inside `<Num>`.
- Writes go to IndexedDB first; the UI never waits for the network. No feature may require AI.
- Weights are kg in storage; show through `w()/wNum()`, input through `WeightStepper`.
- Never guess data: unknown = `null` / absent key, estimates carry `estimated` / `certainty` and are visibly marked. A prefilled value is not data until confirmed.
- Suggestions never change a program, target or preference without a tap; accepted changes are undoable; past sessions and meals are never rewritten.
- Destructive actions: toast with undo, or `Confirm` when undo is impossible.
- CSP forbids `<style>` tags, inline scripts and third-party hosts. React `style={}` is fine.
- Touch targets ≥ 44 px, inputs ≥ 16 px, no horizontal page scroll at 320 px, colour never the only signal.
- This repo is public: no personal data, no names of real users, no secrets, no real user numbers in fixtures.

## Working economically
- Search first, read only the lines needed, never re-read an unchanged file. Limit output at the source (`| tail`, `| grep -E "FAIL|passed"`), but on a failure read the full error.
- Send independent calls together. Edit instead of rewriting. State conclusions, do not paste results back.
- Strongest model: load, nutrition, sync, auth and AI rules, and reviews. Cheaper model: lookups, summaries, mechanical edits. A subagent only when its reading would flood the main context; one reviewer at a time.
- Checks: `scripts/check.sh` (types, lint, unit) or `scripts/check.sh all`. One line each, real errors on failure, full logs in a file.
- Many files, one fact: the `reader` agent (cheap model).
- Test in rings: the touched file, then the unit suite, then the browser suite once per milestone. Never skip the last ring before saying "done".
- Progress lives in `docs/PROGRESS.md`. Commit and push at every green milestone, because a usage limit can stop work at any moment.
- Budget check in cloud sessions: `get_session` returns `rate_limit_info` (status and reset time) and an estimated cost, but no remaining percentage. When the status is not `allowed`: commit, push, start no agent.
