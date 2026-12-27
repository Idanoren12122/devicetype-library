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
