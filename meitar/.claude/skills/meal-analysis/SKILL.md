---
name: meal-analysis
description: Use when changing, reviewing or debugging how Meitar turns a meal photo, label, barcode or text into diary lines - recognition prompt, matching to food tables, portions, ranges, corrections, consent, privacy, or measuring accuracy.
---

# Meal analysis

The model names foods and amounts; a database gives the numbers; a person approves. The app never depends on this skill.

| Step | Where |
|---|---|
| Photo preparation, quality, sending, saving | `src/app/lib/scan.ts` |
| Prompt, schema, limits | `src/worker/meal-scan.ts`, `src/worker/coach-prompt.ts`, `src/shared/meal-scan.ts` |
| Reading to draft, totals, corrections | `src/shared/food/scan.ts` |
| Food matching and way of cooking | `src/shared/food/match.ts`, `text.ts`, `staples.ts` |
| Tables, own foods, search | `src/app/lib/foods.ts`, `scripts/build-foods-il.mjs` |
| Screens | `src/app/screens/nutrition/` |
| Evaluation | `scripts/eval-meals.mjs`, `docs/MEAL_EVAL.md` |

## Rules that must survive any change
- Nothing is sent without `photoConsent` (photo) or `aiConsent` (text), asked where it is needed. Photos are re-encoded first: upright, no metadata. No photo is stored on the server or in a synced record.
- The request never contains a calorie target. A reading must not bend towards one.
- Numbers come from a table row that fits the preparation. `estimate_per100` is a fallback and stays marked as an estimate.
- A wrong row is worse than no row. When only a food with a similar name is left, `matchFood` returns null and the person chooses.
- A whole dish and its parts are never both counted. Two angles are one plate.
- Unknown is null, never 0. No millilitres to grams without a density. kJ is converted once.
- The range comes from stated amounts and unknown oil. No confidence percentages, no allergen or safety claims, no boxes without coordinates.
- Corrections recalculate on the device, with no second upload. Approval writes one meal, however often it is tapped (`meal-<scanId>`), and can be undone.
- Repeated corrections are only offered as a suggestion.

## When a food is matched wrongly
1. Reproduce it in `tests/unit/foods.test.ts` with both names and the preparation the model gave.
2. Look for the right row in `public/data/foods-il.json`. If it is there, find out why it lost: `prepOf` misread the name, or a longer name won.
3. Fix the rule, not the one food. Add to `staples.ts` only for a common food whose official name nobody would type.
4. Print the matches of 20 to 30 common foods with each preparation before and after. Fixes here often break a neighbour.

## Edge cases to try
Glass of milk (ml against a table per 100 g); cooked apple (not potato); cauliflower (not cabbage); "brown rice, cooked" (not raw); soup with visible vegetables; label per serving without a serving size; label without iron; two equal cutlets; leftovers; ten quick taps; cancel while waiting; offline.

## Verify
`npx vitest run tests/unit/foods.test.ts tests/unit/scan.test.ts`, then `npx playwright test nutrition scan --trace off` on a build. Prompt or model changes also need `scripts/eval-meals.mjs` on weighed meals: tune on `dev`, report `test`, and state n. Without that, accuracy is unmeasured and must be described so.
