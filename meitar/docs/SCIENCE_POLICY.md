# Science policy

Sources live in `src/shared/content/sources.ts`. Every recommendation shown to a user cites source ids from there, or is labelled as a practical default (**J** = our judgement).

## Rules
- **Grading** is for the practical claim, not the paper. *High*: consistent pooled evidence or an established guideline. *Moderate*: pooled evidence that is small, mixed or indirect, or a solid trial in trained people. *Low*: few or small studies, acute outcomes, expert opinion. Findings are written from the abstract; what it omits is `null` or stated as missing.
- **Conflicts**: `disagreesWith` is symmetric. When a cited source has an entry there, the UI shows both sides and the lower certainty. Declared competing interests are shown; `null` means none were stated in the record, not that none exist.
- **Personal data beats averages** for load, rest and expenditure once the minimum observations below are met. Explicit user preferences beat defaults; the app explains the trade-off once and does not nag.
- **Search again**: every 6 months; at once for a retraction or a new position stand; before adding a rule or raising a certainty. Run `node scripts/verify-sources.mjs` before each release (title, year, DOI, retraction flag).
- **New studies are not rules.** When the library has too little, the app can search PubMed records on a tap (`src/worker/research.ts`). What it finds:
  - is shown apart, marked "not reviewed by us", with the authors' own conclusion quoted, never summarised or graded;
  - comes only from the database: a citation counts only when that search returned its number, so none can be invented;
  - prefers meta-analyses and systematic reviews, then trials, and leaves out withdrawn papers and expressions of concern;
  - can be discussed by the coach as new and unreviewed, but cannot support a program change and never changes an engine number.
  - Becoming a rule needs a person: read it, grade it, add it to `sources.ts` with its limits, then change the rule and its tests.
- **Never claimed**: diagnosis, treatment, injury prediction or prevention; an "optimal" set number for an individual; cause from a user's own logs; muscle gained from scale, BIA or photos; exact calories burned; that soreness means growth; that missing a session or a short night ruins progress.

## Engine defaults
Weekly = direct sets + 0.5 × indirect sets, per muscle. Rest = compound/isolation seconds. Freq = exposures per muscle per week. No source tests these exact cells: they are **J** choices placed inside the cited findings, and the experience steps are mostly **J**.

| Goal | Level | Weekly | Sets/ex | Reps | RIR | Rest | Freq | Certainty |
|---|---|---|---|---|---|---|---|---|
| Hypertrophy | beg | 4–10 | 2 | 8–12 | 2 | 120/90 | 2 | moderate |
| | int | 8–16 | 3 | 6–12 | 1 | 150/90 | 2 | moderate |
| | adv | 10–20 | 3 | 5–12 | 1 | 180/120 | 2–3 | moderate (upper bound low) |
| Strength | beg | 4–10 | 3 | 5–8 | 3 | 180/120 | 2 | moderate |
| | int | 5–12 | 3 | 3–6 | 2 | 210/120 | 2 | high for load, moderate for rest |
| | adv | 5–15 | 3 | 2–5 | 2 | 240/150 | 2–3 | moderate |
| Endurance (local) | beg | 4–10 | 2 | 15–20 | 3 | 75/60 | 2 | low |
| | int | 6–14 | 3 | 15–25 | 2 | 75/60 | 2 | low |
| | adv | 6–16 | 3 | 15–30 | 2 | 75/60 | 2–3 | low |
| Performance | beg | 4–10 | 2 | 5–8 | 3 | 150/90 | 2 | low |
| | int | 5–12 | 3 | 4–6 | 3 | 180/120 | 2 | moderate |
| | adv | 5–12 | 3 | 3–6 | 3 | 210/120 | 2 | moderate |
| Recomposition | beg | 4–10 | 2 | 8–12 | 2 | 120/90 | 2 | moderate |
| | int | 8–14 | 3 | 6–12 | 1 | 150/90 | 2 | moderate |
| | adv | 8–16 | 3 | 5–12 | 1 | 180/120 | 2 | low |
| Health | beg | 2–8 | 2 | 8–12 | 3 | 90/60 | 2 | moderate |
| | int / adv | 4–10 / 4–12 | 2 | 8–12 / 6–12 | 2 | 120/75–90 | 2 | moderate |
| Mobility | beg / int | 2–8 | 2 | 10–15 / 8–15 | 3 | 90/60 | 2 | moderate |
| | adv | 2–10 | 3 | 8–15 | 2 | 90/60 | 2 | moderate |

**Sources by variable**
- Volume: `pelland-2026-dose-response`, `acsm-2026-position` (≥10/week), `baz-valle-2022-volume` (12–20), `iversen-2021-time-efficient` (floor of 4), `androulakis-2020-minimum-dose`, `androulakis-2021-powerlifters`. Cap per muscle per session ≈11 fractional sets: `remmert-2026-per-session`.
- Reps/load: `lopez-2021-load`, `cumming-2025-load-trained`, `schoenfeld-2021-continuum`. RIR: `robinson-2024-proximity`, `refalo-2023-proximity`, `grgic-2022-failure`, `halperin-2022-rir-accuracy`.
- Rest: `singer-2024-rest`, `schoenfeld-2016-rest`, `grgic-2018-rest-strength`. Frequency: `schoenfeld-2019-frequency`, `pelland-2026-dose-response`.
- Endurance: the high-rep range follows task specificity (**J**); our sources give no pooled estimate for local endurance by load (`schoenfeld-2021-continuum` questions the classic split). Aerobic work is compatible with lifting; separate it by ≥3 h when explosive strength matters: `schumann-2022-concurrent`. Performance adds explosive work at 30–70% 1RM, ≤24 total reps: `acsm-2026-position`.
- Mobility: loaded full-range work, controlled eccentrics (ankle), and stretching up to 10 min/week per area: `alizadeh-2023-rom`, `afonso-2021-strength-vs-stretch`, `kay-2023-eccentric-rom`, `ingram-2025-stretch-dose`. Health adds 150–300 min/week moderate activity: `who-2020-activity`, `momma-2022-strengthening`.
- Order: priority lift first (`nunes-2021-order`). Progress by load or reps: `plotkin-2022-progression`, `chaves-2024-progression`, `kassiano-2026-overload`. Machine or free weight, one or two limbs: preference (`haugen-2023-machines`, `kassiano-2025-unilateral`). Isolation work defaults to 8–12+ reps for coarse load jumps and comfort (**J**), not superior growth.
- After a break: restart 10–20% lighter (**J**); lost gains return quickly (`halonen-2024-break`). Busy period: 1 heavy set, 1×/week maintains (`spiering-2021-maintenance`).

## The low-volume, heavy, to-failure preset
2 hard sets per exercise, 4–6 reps to technical failure, ≥48 h between direct work, no scheduled deload. Offered as a preference, not as the best method.

| Element | Verdict | Why |
|---|---|---|
| 2 sets per exercise | Supported as efficient; **conflicts** with maximal growth if weekly volume ends up low | Even one set twice a week worked in trained people (`hermann-2025-single-set`), but growth rises with volume (`pelland-2026-dose-response`, `schoenfeld-2019-volume`). Judge weekly fractional sets: below ~8–10, say that more sets would probably add growth. |
| 4–6 reps, compounds | Supported for strength; neutral for growth | `lopez-2021-load`, `acsm-2026-position` |
| 4–6 reps, isolation | Neutral for growth, limited evidence | 3–5 reps matched 20–25 for growth and beat them for single-joint strength, in 14 people, legs only (`cumming-2025-load-trained`). Joint tolerance was not assessed in the abstract. Suggest 8–12 if there is discomfort or load jumps are too big. |
| Failure, hypertrophy | Neutral to slightly positive | `grgic-2022-failure` (trained: +0.15), `robinson-2024-proximity` vs `refalo-2023-proximity`. More defensible at low volume. |
| Failure, strength | **Not supported** as an advantage | Similar gains across RIR, more fatigue: `robinson-2024-proximity`, `refalo-2024-failure-trained`. Suggest 1–3 RIR on heavy compounds. |
| ≥48 h | Reasonable, not proven | Failure slows recovery up to 24–48 h (`moran-navarro-2017-recovery`); with equal volume, spacing barely affects growth (`schoenfeld-2019-frequency`). Warn, never block. |
| No scheduled deload | Supported as a default | A week off did not help and cost some strength (`coleman-2024-deload`); coaches still use reduced-load weeks (`bell-2023-deload`). Offer one on repeated decline plus high fatigue (**J**). |

## Nutrition defaults
| Item | Default | Bounds | Sources |
|---|---|---|---|
| Protein, g/kg/day | hypertrophy/strength 1.8; performance/endurance 1.6; health/mobility 1.4; recomposition or deficit 2.0 | 1.2–2.4; up to 3.1 only by user choice when lean and in a deficit. Use an adjusted weight in obesity (**J**) | `morton-2018-protein`, `nunes-2022-protein`, `jager-2017-issn-protein`, `aragon-2026-issn-diets`, `naddafha-2026-recomposition` |
| Protein per meal | total first; 3+ meals, ~0.3–0.5 g/kg | no upper "waste" limit | `naddafha-2026-recomposition`, `trommelen-2023-meal`, `reis-2021-presleep` |
| Fat | 25% kcal | floor: the higher of 20% kcal and 0.6 g/kg (**J**) | `helms-2014-contest-prep`, `whittaker-2021-low-fat` (low certainty) |
| Fibre | 14 g/1,000 kcal | | `dahl-2015-fiber` |
| Resting energy and whole day | see "Energy method" below | | `mifflin-1990-ree`, `frankenfield-2005-equations` |
| Deficit | 10–20% by body size, see below | max 500 kcal/day; never below resting energy (**J**) | `murphy-2022-deficit`, `naddafha-2026-recomposition` |
| Loss rate, body weight/week | planned at most 0.7% | above 1% the calibration suggests eating more | `garthe-2011-loss-rate`, `helms-2014-contest-prep` |
| Surplus | 5–10% by experience, see below | gain at most 0.25–0.5%/week (**J**) | `helms-2023-surplus` |
| Total water, food included | 2.0 L women, 2.5 L men | more in heat and training, by thirst and sweat; never push excess | `efsa-2010-water`, `savoie-2015-hypohydration` |
| Creatine / caffeine (adults, info only) | 3–5 g/day (**J** dose) / 2–3 mg/kg, ≥9 h before bed | ≤6 mg/kg; pre-workout ≥13 h | `kreider-2017-creatine`, `desai-2024-creatine`, `burke-2023-creatine`, `guest-2021-caffeine`, `gardiner-2023-caffeine-sleep` |

**Minors (<18), hard rule**: no calculated target of any kind, no weight-loss praise or supplement advice; diary only, and referral to a doctor or dietitian. Training is encouraged with supervision, technique first, ≥2 RIR (**J**). `golden-2016-aap-eating`, `carl-2017-aap-weight`, `mountjoy-2023-reds`, `stricker-2020-aap-youth`, `lesinski-2016-youth`. Mifflin–St Jeor was not built on under-19s. Adults with BMI <20 also get no deficit (**J**).

### Energy method `meitar-energy-1`
Code: `src/shared/engine/nutrition.ts`. In force from 2026-12-27. Any change to a number here needs a new method id; stored targets keep the id, inputs, range and goal they were made with. kcal/day, kg, cm, years.

**Order**: eligibility → resting energy → whole day → goal change → macros → (weeks later) calibration.

| Step | Value | Basis |
|---|---|---|
| Resting energy | `10·kg + 6.25·cm − 5·age + 5` (men), `− 161` (women) | Checked against the abstract of PMID 2305711: 498 healthy adults aged 19–78, R² 0.71 |
| Sex not stated | constant −78 (midpoint), wider range | **J** |
| Ordinary day | 21.5 PAR-hours for 15 h of sleep, care, meals, chores, driving and leisure; 3.2 for 1 h of walking; 8 h of work by job on 5 of 7 days, 1.5 on days off; divided by 24 | FAO/WHO/UNU 2001, [table 5.1](https://www.fao.org/4/y5686e/y5686e07.htm); 5 of 7 is **J** |
| Work, PAR | sitting 1.5, standing 1.8, on the feet 2.2, physical 3.3, heavy 4.1 | 1.5, 2.2, 4.1 FAO table 5.1; 1.8 and 3.3 [Compendium](https://pacompendium.com/occupation/) codes 11600, 11610 |
| Steps | (steps − steps already in the day) / 6,000 h × (3.2 − 1.4) / 24. Already in the day: 6,000 / 7,500 / 10,000 / 12,000 / 12,000 by job | 5,000–7,499 is a typical day without sport (PMID 14715035); 6,000 steps an hour and the job values are **J** |
| Strength training | weekly hours / 7 × (3.5 − 1.4) / 24 | Compendium 02054, whole session including rests (PMID 38242596) |
| Other activity | weekly hours / 7 × (4.5 − 1.4) / 24 | middle of the moderate band, 3.0–5.9 (**J**) |
| Limits of the total factor | 1.4–2.4 | FAO sustainable range |
| Range | ± √(10%² + (0.15 or 0.2 / factor)² + sex 83 kcal + 3% for a weigh-in older than 14 days), rounded to 50; the low end of a target never goes below its floor | 10% is the accuracy band in `frankenfield-2005-equations`; the rest **J** |
| Fat loss | 10% at BMI 20, +1 point per BMI unit, 20% from BMI 30; at most 12% when measured fat is ≤12% (men) or ≤20% (women); at most 10% from age 65 | inside the cited 15–20% and below; steps are **J** |
| Fat-loss caps | 500 kcal; 0.7% of body weight a week; never below the higher of resting energy and 1,200 | `murphy-2022-deficit`, `garthe-2011-loss-rate`; floor **J** |
| Muscle gain | 10% beginner, 7.5% intermediate, 5% advanced or without strength training; at most 0.5 / 0.35 / 0.25% of body weight a week | `helms-2023-surplus` (5% vs 15%); steps **J** |
| kcal per kg | 7,700, for the pace of the first weeks only | **J**; weight change slows, half-time about a year (PMID 21872751) |
| Protein and fat weight | actual, at most the weight at BMI 27.5 | **J** |
| Macros | protein by goal, fat 25% of energy, carbs the rest; 4/4/9 kcal per g; sum within 2 kcal | whole-gram rounding |
| Conflict | carbs under 130 g: fat to its floor, then protein to 1.6 g/kg, then a warning | **J** |

**No double counting.** The job answer describes work only and never training. An hour of exercise replaces an hour of leisure, so only the difference is added. Steps already part of the day or job are subtracted. Watch calories are never added. The usual single multiplier (1.2–1.9) was rejected because it mixes job and training, so four workouts would also raise the assumption about the rest of the day.

**NIDDK Body Weight Planner, evaluated and not embedded.** [It is for adults](https://www.niddk.nih.gov/health-information/weight-management/body-weight-planner/) aged 18 and over, not for pregnancy or breastfeeding, and we adopt the same limits. It simulates the path to a goal weight over months, is tuned to population averages and gives no macros. Its appendix uses 1.5 as a sedentary factor, close to our 1.53. We take one lesson from it, that early pace slows, and use the person's own data instead of a long simulation.

**Eligibility.** Track only with a referral: under 18, over 78 (outside the studied ages), pregnancy, breastfeeding, eating-disorder concern, medical condition. A professional's target can be typed in and is never changed. Ask first: missing birth date, height or weight, a weigh-in older than 60 days, or a BMI outside 12–75. No deficit below BMI 20. Self-set targets below the floor or with macros off by more than 2% are stopped.

**Calibration (thresholds J).** Window 28 days. Needs a target in use for 21 days, 8 weigh-in days spanning 18 days with one in the last week, 16 days marked complete across 3 weeks, at most 40% of energy judged from photos, and a 95% half-width of the weekly rate of at most 0.35 kg. Unmarked and partial days are unknown, never zero.
- Trend: median of pairwise slopes (Theil–Sen). Expenditure = mean complete-day intake − slope × 7,700.
- In range, no change: fat loss −1.0 to −0.2% of body weight a week, maintenance ±0.25%, gain +0.05 to +0.5%, plus half the uncertainty. The last two weeks must also be out of range.
- Intake that differs from a sound target keeps the target. Nothing is "made up for".
- Then four questions (activity, fluids, unlogged food, portions by eye). Any yes holds for 14 days.
- Then one step of at most 5% of the target, never below the floor, with old, new, reason and a review in 28 days. The approved correction (at most 20%) is stored in `inputs.calibration` and stays when the goal changes.

**Known limits.** The method as a whole has not been validated against measured expenditure. Formula studies under-represent older people and some ethnic groups. The factor for sport is one average for all kinds.

## Sleep and recovery rules
- Sleep target: 7–9 h adults, 8–10 h teenagers (`hirshkowitz-2015-sleep-duration`). One short night adds context but never changes load by itself; several in a row may suggest a shorter session (`craven-2022-sleep-loss`, `knowles-2018-sleep-strength`). `lamon-2021-sleep-mps` tested a full night awake: do not cite it for ordinary short nights.
- Readiness uses self-report first (`saw-2016-self-report`). Wearable sleep and calories are estimates and never drive targets alone (`doherty-2024-wearables`). Soreness is information, not a growth score (`damas-2016-damage`).
- **Minimum observations (J, statistical caution)**: sleep–performance association ≥14 workouts with sleep data, both short and long nights present, and a rank correlation beyond its ~95% threshold; learned rest ≥12 comparable set pairs; weight trend ≥14 days; body-composition change ≥2 measurements on the same device under the same conditions, ≥4 weeks apart (`tinsley-2022-body-composition`). Below the minimum, show the count and "too early to say". Above it, say "association", never "because".

## Load and trend rules in code
All thresholds here are **J**: cautious choices, not findings.
- **Increase** only when every planned set beats the top of the range on the same, verified load with good technique and full range. Extra sets beyond the plan never cancel it.
- **Coarse jump**: when the smallest step is large for the load, the target rises (at most 13 reps) until the estimate says the new load still allows the bottom of the range.
- **No lighter load exists**: hold, with fewer reps or an easier variation. A cut never rounds down to an empty bar.
- **Units**: people who use pounds get pound steps; storage stays in kg.
- **One trend verdict everywhere**: the last 90 days on the machine in use now, at least 4 sessions over 14 days. Up or down needs a slope outside its 95% interval (Student’s t, so few sessions need a clearer trend) and a change worth one rep (about 2.5% of estimated max). A plateau also needs 5 sessions over 21 days.
- **Beginners** start with stable exercises; heavy hinges and free squats come later unless marked as favourites. The split can be chosen; "automatic" follows days and experience.
- **"What the log has taught us"**: exercises need 3 with a verdict; a muscle needs 2 exercises; suitable volume needs 12 separate four-week periods, because a good month lifts all exercises together, each compared with its own average; exercises left more than six weeks ago are not described as "now"; a program change needs three weeks after it and two shared exercises; sessions without a load give no trend on a loaded exercise; sleep and food need 14 workouts, a real spread between low and high days, and a rank correlation past its ~95% threshold. Food counts only days marked complete. All are associations and change nothing by themselves.
- **Movement drawings** are generic and original. No coach has reviewed them.
