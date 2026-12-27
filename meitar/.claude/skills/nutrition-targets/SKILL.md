---
name: nutrition-targets
description: Use when changing, reviewing or debugging daily calorie and macro targets in Meitar - resting energy, activity, goal change, macros, eligibility, calibration, manual targets, or their sources and texts.
---

# Nutrition targets

Runtime code is `src/shared/engine/nutrition.ts` (pure, no I/O, no AI). Coefficients, limits and exceptions are in `docs/SCIENCE_POLICY.md`, "Energy method". The app never depends on this skill.

## Before changing a number
1. Find it in the policy table. If it is not there, it may not be in the code.
2. Check the source itself (PubMed record or official report), not a summary. Coefficients of Mifflin-St Jeor are in the abstract of PMID 2305711: `10 x kg + 6.25 x cm - 5 x age + 5` (men), `- 161` (women), kcal/day.
3. Ask: who was studied, what unit, resting or whole day, does activity already include training? State "abstract only" when true. Mark our own choices **J**.
4. Update code, policy table and tests together, and raise `METHOD` (`meitar-energy-N`). Stored targets keep the method they were made with. Never rewrite them.

## Rules that must survive any change
- Resting energy is not maintenance. Each kind of activity enters once: job, steps beyond the job's own, training, other. Exercise adds only its cost above leisure. Never add watch calories.
- A change is a share of the person's own expenditure, capped by pace. Never one fixed number.
- Track only, no number: under 18, over 78, pregnancy, breastfeeding, eating-disorder concern, medical condition. No deficit below BMI 20. Never below the higher of resting energy and 1,200 kcal. No fasting, no compensation for a meal or a day.
- Missing data is asked for. A weigh-in older than 60 days is not used; older than 14 widens the range.
- `4P + 4C + 9F` equals the target within 2 kcal. Conflicts are returned as data with a safe suggestion.
- Calibration needs `evidence()` with no open needs. Unmarked or partial days are unknown, never zero. Photo-judged energy above 40% blocks it. First keep, then ask four questions, then one step of at most 5%, with old, new, reason and next review. Only a tap applies it, and it can be undone.
- One active target: `activeTarget()` everywhere. `compareGoals()` is the only calculation for screens and coach, and it writes nothing.

## Edge cases to try
Birthday today; sex not stated; height and weight that do not fit; BMI 19.9 and 20; age 65 and 79; physical job plus 12,000 steps plus daily training; no training with a gain goal; 28 days with half unmarked; one weigh-in 5 kg off; intake far from target while the target is right; correction carried across a goal change; hidden calories; pounds.

## Verify
`npx vitest run tests/unit/nutrition.test.ts tests/unit/sources.test.ts`, then `npx playwright test targets --trace off` on a build. Work out at least one new case by hand and put the arithmetic in the test. Use invented people only.
