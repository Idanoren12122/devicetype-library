import type { Food, Macros, MealItem } from '../model';
import { portion, scale, sum } from '../engine/nutrition';

/** The part of a food needed to log it. Works for own foods, table rows, online products and recipes alike. */
export type FoodRef = Pick<Food, 'name' | 'per100' | 'basis' | 'density' | 'preparation' | 'servings' | 'source' | 'sourceId' | 'sourceVersion' | 'estimated'> & { id: string; brand?: string; barcode?: string | null; official?: string };
export const KJ = 4.184;
export const kjToKcal = (kj: number) => kj / KJ;
/** A tablespoon of oil as weighed in the Israeli table (its row for olive oil: 10 g). Used only as a stated assumption. */
export const SPOON_OIL_G = 10;
export const OIL_KCAL = 8.84;

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
/** Converts between g and ml only when the density is known. null = cannot be converted honestly. */
export function toBasis(f: Pick<FoodRef, 'basis' | 'density'>, amount: number, unit: 'g' | 'ml'): number | null {
  if (unit === f.basis) return amount; if (!f.density) return null; return unit === 'ml' ? amount * f.density : amount / f.density;
}

export interface Amount { amount: number; from: MealItem['amountSource']; fraction?: number; range?: MealItem['range'] }
export function makeItem(f: FoodRef, a: Amount): MealItem {
  const fraction = a.fraction ?? 1;
  return { name: f.name, foodId: f.id, grams: r4(a.amount), macros: portion(f.per100, a.amount, fraction), source: f.source, estimated: f.estimated || a.from === 'visual' || a.from === 'unknown', unit: f.basis, per100: f.per100,
    sourceId: f.sourceId, sourceVersion: f.sourceVersion, amountSource: a.from, range: a.range ?? null, fraction, preparation: f.preparation ?? '' };
}
/** Is the food itself an estimate, apart from how its amount was judged? An amount judged by eye marks a table food too, and that mark goes once the amount is known. */
export const foodEstimated = (i: Pick<MealItem, 'estimated' | 'source' | 'amountSource'>) => i.estimated && (i.source === 'ai' || i.source === 'quick' || (i.amountSource !== 'visual' && i.amountSource !== 'unknown'));
/** Changes the amount of a logged item from its own snapshot, so it works offline and long after the food itself was edited. */
export function editAmount(i: MealItem, c: { amount?: number; fraction?: number; factor?: number }): MealItem {
  const fraction = c.fraction ?? i.fraction; const changed = c.amount !== undefined && c.amount !== i.grams;
  const from = changed ? { amountSource: 'user' as const, range: null, estimated: foodEstimated(i) } : {};
  if (c.factor !== undefined) return { ...i, macros: scale(i.macros, c.factor), grams: i.grams === null ? null : r4(i.grams * c.factor), range: null };
  const grams = c.amount ?? i.grams;
  if (i.per100 && grams !== null) return { ...i, ...from, grams, fraction, macros: portion(i.per100, grams, fraction) };
  const k = (i.grams && grams !== null ? grams / i.grams : 1) * (i.fraction ? fraction / i.fraction : 1);
  return { ...i, ...from, grams, fraction, macros: scale(i.macros, k) };
}
/** A quick entry may give only some of the macros. One that was left empty is unknown, not zero, when the energy given is clearly more than the rest explains. */
export const macroMissing = (i: MealItem, k: 'protein' | 'carbs' | 'fat') => i.source === 'quick' && i.macros[k] === 0 && i.macros.kcal > 5 && 4 * i.macros.protein + 4 * i.macros.carbs + 9 * i.macros.fat < i.macros.kcal * 0.85;
export const macrosUnknown = (i: MealItem) => macroMissing(i, 'protein') && macroMissing(i, 'carbs') && macroMissing(i, 'fat');

/* --------------------------------------------------------- household units */
/** Words people say → unit names in the Israeli table, best first. */
const UNITS: [RegExp, RegExp[]][] = [
  [/^(?:כוס|כוסות|cups?)$/, [/^כוס$/, /^כוס מידה$/, /^כוס /]], [/^(?:כף|כפות|tbsp)$/, [/^כף$/, /^כף שטוחה$/]], [/^(?:כפית|כפיות|tsp)$/, [/^כפית$/, /^כפית שטוחה$/]],
  [/^(?:פרוסה|פרוסות|slices?)$/, [/^פרוסה$/, /^פרוסה בינונית$/, /^פרוסה/]], [/^גביע$/, [/^גביע$/, /^גביע/]], [/^(?:מנה|מנות|servings?)$/, [/^מנה$/, /^מנה בינונית$/, /^serving/i, /^מנה/]],
  [/^(?:יחידה|יחידות|pieces?)?$/, [/^יחידה$/, /^יחידה בינונית$/, /^עיגול\/כדור$/, /^פיתה$/, /^לחמניה$/, /^יחידה/, /^חטיף$/]],
];
/** Drinks measured per 100 ml: metric kitchen measures (cup 240 ml, tablespoon 15 ml, teaspoon 5 ml). */
const ML: [RegExp, number][] = [[/^(?:כוס|כוסות|cups?)$/, 240], [/^(?:כף|כפות|tbsp)$/, 15], [/^(?:כפית|כפיות|tsp)$/, 5]];
/** "2 ביצים", "חצי כוס" → an amount in the food's unit, using that food's own weights. null when the table does not say. */
export function household(f: Pick<FoodRef, 'servings' | 'basis'>, count: number | null, unit: string | null): { amount: number; name: string } | null {
  const u = (unit ?? '').trim(); const n = count ?? 1;
  if (f.basis === 'ml') { const m = ML.find(([re]) => re.test(u)); if (m) return { amount: n * m[1], name: u }; }
  const names = UNITS.find(([re]) => re.test(u))?.[1] ?? []; for (const re of names) { const s = f.servings.find((x) => re.test(x.name)); if (s) return { amount: r4(n * s.g), name: s.name }; }
  return null;
}

/* ------------------------------------------------------------------ labels */
export interface LabelValues { basis: 'g' | 'ml' | 'serving'; servingSize: number | null; servingUnit: 'g' | 'ml'; energyUnit: 'kcal' | 'kj'; energy: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; micros?: Macros['micros'] }
export type LabelGap = 'servingSize' | 'energy' | 'protein' | 'carbs' | 'fat';
/** Turns what is printed into values per 100. Missing values are listed, never filled with zero. */
export function labelPer100(l: LabelValues): { per100: Macros; basis: 'g' | 'ml' } | { missing: LabelGap[] } {
  const missing: LabelGap[] = (['energy', 'protein', 'carbs', 'fat'] as const).filter((k) => l[k] === null); if (l.basis === 'serving' && !l.servingSize) missing.unshift('servingSize');
  if (missing.length) return { missing };
  const k = l.basis === 'serving' ? 100 / l.servingSize! : 1; const kcal = l.energyUnit === 'kj' ? kjToKcal(l.energy!) : l.energy!;
  return { basis: l.basis === 'serving' ? l.servingUnit : l.basis, per100: scale({ kcal, protein: l.protein!, carbs: l.carbs!, fat: l.fat!, fiber: l.fiber, ...(l.micros ? { micros: l.micros } : {}) }, k) };
}
/** Physically impossible, or energy far from 4/4/9: worth a second look at the label. */
export function doubt(p: Macros, basis: 'g' | 'ml'): 'impossible' | 'energy' | null {
  if (p.kcal > 905 || (basis === 'g' && p.protein + p.carbs + p.fat > 105)) return 'impossible';
  const sum = 4 * p.protein + 4 * p.carbs + 9 * p.fat; return Math.abs(sum - p.kcal) > Math.max(40, p.kcal * 0.3) ? 'energy' : null;
}

/* ----------------------------------------------------------------- recipes */
export interface RecipeTotals { total: Macros; perPortion: Macros; per100: Macros | null; weight: number; estimated: boolean }
/** Ingredients are weighed as listed (raw or cooked). Values per 100 g of the dish exist only when its final weight is known. */
export function recipeTotals(r: { items: MealItem[]; portions: number; yieldG: number | null }): RecipeTotals {
  // A partial sum would look like a whole one here, so fibre (like the micronutrients in `sum`) is kept only when every ingredient reports it.
  const total = sum(r.items.map((i) => i.macros)); if (!r.items.every((i) => i.macros.fiber !== null)) total.fiber = null;
  return { total, perPortion: scale(total, 1 / r.portions), per100: r.yieldG ? scale(total, 100 / r.yieldG) : null, weight: r.items.reduce((s, i) => s + (i.grams ?? 0) * i.fraction, 0), estimated: r.items.some((i) => i.estimated) };
}
/** One diary line for a cooked recipe, by weight eaten or by portions. */
export function recipeItem(r: { id: string; name: string; items: MealItem[]; portions: number; yieldG: number | null }, by: { grams: number } | { portions: number }): MealItem {
  const t = recipeTotals(r); const base = { name: r.name, foodId: r.id, source: 'user' as const, estimated: t.estimated, unit: 'g' as const, sourceId: null, sourceVersion: null, range: null, fraction: 1, preparation: '' };
  if ('grams' in by && t.per100) return { ...base, grams: by.grams, per100: t.per100, macros: portion(t.per100, by.grams), amountSource: 'weighed' };
  const n = 'portions' in by ? by.portions : 1; const grams = r.yieldG ? r4((r.yieldG / r.portions) * n) : null;
  return { ...base, grams, per100: t.per100, macros: scale(t.perPortion, n), amountSource: 'household' };
}
