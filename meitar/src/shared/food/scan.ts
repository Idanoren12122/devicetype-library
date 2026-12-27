/** From a photo reading to diary lines. Pure: every correction is recalculated here, on the device, without sending the photo again. */
import type { Macros, MealItem, Scan } from '../model';
import type { MealScanResult, ScanItem, ScanQuestion } from '../meal-scan';
import { portion, sum } from '../engine/nutrition';
import { parseFood, portions } from '../engine/parse';
import { type FoodRef, household, makeItem, OIL_KCAL, SPOON_OIL_G, toBasis } from './calc';
import { type Indexed, matchFood } from './match';
import { normFood, prepOf, words } from './text';

type Level = 'low' | 'medium' | 'high';
export interface DraftItem {
  id: string; name: string; alternatives: string[]; preparation: string; unit: 'g' | 'ml';
  /** Amount served. null = the user has to say. low/high exist only while the amount is an estimate. */
  amount: number | null; low: number | null; high: number | null; from: MealItem['amountSource']; fraction: number;
  food: FoodRef | null; others: FoodRef[]; identity: Level; portion: Level; unknowns: string[]; whole: boolean;
  /** Id of the complete dish this belongs to. Such an item is shown but not counted. */
  partOf: string | null; removed: boolean; added: boolean;
}
export interface Draft { items: DraftItem[]; answers: Record<string, string> }

/** A drink measured in ml against a row per 100 g: the table's own weight of a 240 ml cup gives the density. */
const densityOf = (f: FoodRef) => f.density ?? ((c) => (c ? c.g / 240 : null))(f.servings.find((s) => s.name === 'כוס' || s.name === 'cup'));
const inBasis = (f: FoodRef, amount: number, unit: 'g' | 'ml') => toBasis({ basis: f.basis, density: densityOf(f) }, amount, unit);

export const aiFood = (id: string, name: string, per100: Macros, unit: 'g' | 'ml', model: string): FoodRef => ({ id: `ai-${id}`, name, per100, basis: unit, density: null, preparation: null, servings: [], source: 'ai', sourceId: null, sourceVersion: model.slice(0, 40) || null, estimated: true });

/** Puts an amount into the unit of the food's table, or leaves it for the user when that cannot be done honestly. */
function fit(i: Pick<DraftItem, 'unit' | 'amount' | 'low' | 'high' | 'from'>, f: FoodRef | null) {
  if (!f || i.unit === f.basis || i.amount === null) return { unit: f?.basis ?? i.unit, amount: i.amount, low: i.low, high: i.high, from: i.from };
  const c = (n: number | null) => (n === null ? null : inBasis(f, n, i.unit)); const amount = c(i.amount); return { unit: f.basis, amount, low: amount === null ? null : c(i.low), high: amount === null ? null : c(i.high), from: i.from };
}
function chooseFood(names: string[], preparation: string, whole: boolean, index: Indexed[], unit: 'g' | 'ml', ai: FoodRef | null): { food: FoodRef | null; others: FoodRef[] } {
  const m = matchFood({ names, preparation, whole }, index); const convertible = (f: FoodRef) => f.basis === unit || densityOf(f) !== null;
  const best = m.best && convertible(m.best) ? m.best : null; return { food: best ?? ai, others: [...(best && ai ? [ai] : []), ...(m.best && !best ? [m.best] : []), ...m.others] };
}

export function draftFromScan(r: MealScanResult, index: Indexed[], lang: 'he' | 'en', photos = 1): Draft {
  const items: DraftItem[] = [];
  for (const x of r.items) {
    // Two angles of one plate: the same food under the same name is one food, seen twice.
    const twin = photos > 1 ? items.find((o) => normFood(o.name) === normFood(lang === 'he' ? x.name_he : x.name_en) && normFood(o.preparation) === normFood(x.preparation)) : undefined;
    if (twin) { if (twin.low !== null && twin.unit === x.portion.unit) { twin.low = Math.min(twin.low, x.portion.low); twin.high = Math.max(twin.high!, x.portion.high); } continue; }
    items.push(fromReading(x, index, lang, r.model));
  }
  for (const dish of items.filter((i) => i.whole)) { const own = words(dish.name).map((w) => w.s); for (const i of items) if (i !== dish && !i.whole && words(i.name).every((w) => own.some((o) => o === w.s || o === w.s.slice(1) || o.slice(1) === w.s))) i.partOf = dish.id; }
  return { items, answers: {} };
}
function fromReading(x: ScanItem, index: Indexed[], lang: 'he' | 'en', model: string): DraftItem {
  const name = lang === 'he' ? x.name_he : x.name_en; const ai = x.estimate_per100 ? aiFood(x.id, name, x.estimate_per100, x.portion.unit, model) : null;
  const { food, others } = chooseFood([x.name_he, x.name_en], x.preparation, x.is_whole_dish, index, x.portion.unit, ai); const p = x.portion;
  return { id: x.id, name, alternatives: x.alternatives, preparation: x.preparation, ...fit({ unit: p.unit, amount: p.estimate, low: p.low, high: p.high, from: p.source }, food), fraction: 1, food, others, identity: x.identity_confidence, portion: x.portion_confidence, unknowns: x.unknowns, whole: x.is_whole_dish, partOf: null, removed: false, added: false };
}
/** A typed or searched food as a draft line. `amount: null` asks the user. */
export const draftItem = (id: string, name: string, food: FoodRef | null, others: FoodRef[], amount: number | null, from: MealItem['amountSource']): DraftItem => ({ id, name, alternatives: [], preparation: '', unit: food?.basis ?? 'g', amount, low: null, high: null, from, fraction: 1, food, others, identity: food ? 'high' : 'low', portion: 'high', unknowns: [], whole: false, partOf: null, removed: false, added: true });

/** A stored draft (typed text, or the coach) back into something that can be corrected. Values come from the snapshot on each line. */
export const draftFromItems = (items: MealItem[]): Draft => ({ answers: {}, items: items.map((m, n) => {
  const served = (m.grams ?? 0) * m.fraction; const per100 = m.per100 ?? (served > 0 ? portion(m.macros, 10_000 / served) : null);
  const food: FoodRef | null = per100 && { id: m.foodId ?? `line-${n}`, name: m.name, per100, basis: m.unit, density: null, preparation: m.preparation || null, servings: [], source: m.source, sourceId: m.sourceId, sourceVersion: m.sourceVersion, estimated: m.estimated } as FoodRef | null;
  return { ...draftItem(`i${n}`, m.name, food, [], m.grams, m.amountSource), unit: m.unit, low: m.range?.low ?? null, high: m.range?.high ?? null, fraction: m.fraction, preparation: m.preparation, added: false };
}) });

/* ----------------------------------------------------------------- totals */
const HIDDEN_FAT = /oil|butter|dressing|sauce|tahini|mayo|cream|added_fat/;
export const hiddenFat = (i: DraftItem) => i.unknowns.some((u) => HIDDEN_FAT.test(u)) && prepOf(i.preparation) !== 'fried';
export const active = (d: Draft) => d.items.filter((i) => !i.removed && !i.partOf);
/** Lines that cannot be counted yet: no food values, or no amount. */
export const unresolved = (d: Draft) => active(d).filter((i) => !i.food || i.amount === null);
export interface Totals { macros: Macros; low: number; high: number; fatAllowance: number }
/**
 * Central value and range. The range adds up every item at its lowest and at its highest amount, and at the top one tablespoon of
 * oil for each item whose hidden fat is still unknown. It does not cover a food that was recognised wrongly.
 */
export function totals(d: Draft): Totals {
  const list = active(d).filter((i) => i.food && i.amount !== null); let low = 0, high = 0, fatAllowance = 0;
  for (const i of list) { const k = (n: number) => portion(i.food!.per100, n, i.fraction).kcal; low += k(i.low ?? i.amount!); high += k(i.high ?? i.amount!); if (hiddenFat(i) && i.fraction > 0) { fatAllowance++; high += SPOON_OIL_G * OIL_KCAL * i.fraction; } }
  return { macros: sum(list.map((i) => portion(i.food!.per100, i.amount!, i.fraction))), low, high, fatAllowance };
}
export const itemMacros = (i: DraftItem): Macros | null => (i.food && i.amount !== null ? portion(i.food.per100, i.amount, i.fraction) : null);

export function toMealItems(d: Draft): MealItem[] {
  return active(d).filter((i) => i.food && i.amount !== null).map((i) => ({ ...makeItem(i.food!, { amount: i.amount!, from: i.from, fraction: i.fraction, range: i.low !== null && i.high !== null ? { low: i.low, high: i.high } : null }), name: i.name.slice(0, 200), preparation: (i.preparation || i.food!.preparation || '').slice(0, 60) }));
}

/* ----------------------------------------------------------------- edits */
export const change = (d: Draft, id: string, f: (i: DraftItem) => DraftItem): Draft => ({ ...d, items: d.items.map((i) => (i.id === id ? f(i) : i)) });
/** A weight the user gives replaces the visual estimate and its range. */
export const setAmount = (i: DraftItem, amount: number | null, from: 'weighed' | 'user' | 'household' = 'user'): DraftItem => ({ ...i, amount, low: null, high: null, from });
export const setFood = (i: DraftItem, food: FoodRef, rename = true): DraftItem => ({ ...i, food, name: rename ? food.name : i.name, ...fit(i, food), others: [...(i.food && i.food.id !== food.id ? [i.food] : []), ...i.others.filter((o) => o.id !== food.id)], identity: 'high', whole: i.whole });
export function setPreparation(i: DraftItem, preparation: string, index: Indexed[]): DraftItem {
  const base = i.name; const ai = [i.food, ...i.others].find((f) => f?.source === 'ai') ?? null; const c = chooseFood([base], preparation, i.whole, index, i.unit, ai); const food = c.food ?? i.food;
  return { ...i, preparation, food, others: c.others, ...fit(i, food), unknowns: prepOf(preparation) === 'fried' ? i.unknowns.filter((u) => !HIDDEN_FAT.test(u)) : i.unknowns };
}
/** Added oil or sauce is its own line, so it can be seen, changed and removed. */
export function addExtra(d: Draft, parent: string | null, food: FoodRef, grams: number, from: MealItem['amountSource'] = 'household'): Draft {
  const id = `extra-${parent ?? 'plate'}-${food.id}`; const p = d.items.find((i) => i.id === parent); const line = { ...draftItem(id, food.name, food, [], grams, from), fraction: p?.fraction ?? 1 };
  const items = d.items.filter((i) => i.id !== id).map((i) => (i.id === parent ? settle(i) : i)); const at = items.findIndex((i) => i.id === parent); items.splice(at < 0 ? items.length : at + 1, 0, line); return { ...d, items };
}
const settle = (i: DraftItem): DraftItem => ({ ...i, unknowns: i.unknowns.filter((u) => !HIDDEN_FAT.test(u)) });

/* ------------------------------------------------------------- questions */
const FRACTIONS: [RegExp, number][] = [[/three.?quarter|שלושה רבע|רוב|most/, 0.75], [/half|חצי|מחצית/, 0.5], [/third|שליש/, 1 / 3], [/quarter|רבע/, 0.25], [/^(?:none|nothing|zero|didnt.*|לא אכלתי.*|כלום)$/, 0], [/^(?:all|whole|everything|full|הכל|הכול|כולו|כולה)(?:\s|$)/, 1]];
const SPOONS: [RegExp, number][] = [[/two.*(?:tbsp|tablespoon)|(?:2|שתי|שתי) ?כפות|2 ?(?:tbsp|tablespoon)/, 2 * SPOON_OIL_G], [/tbsp|tablespoon|(?:^|\s)כפ(?:\s|$)|כפ אחת/, SPOON_OIL_G], [/tsp|teaspoon|כפית/, 3], [/^(?:none|no|no oil|without.*|ללא.*|בלי.*|לא)$/, 0]];
const find = <T,>(table: [RegExp, T][], s: string[]) => { for (const x of s) for (const [re, v] of table) if (re.test(x)) return v; return null; };
const RAW = /לא יודע|לא בטוח|unknown|not sure|dont know/;
/** Applies an answer only where its meaning is clear. "Don't know" keeps the wider range. */
export function answer(d: Draft, q: ScanQuestion, optionId: string, index: Indexed[], oil: FoodRef | null, tahini: FoodRef | null = null): Draft {
  const o = q.options.find((x) => x.id === optionId); if (!o) return d; const next: Draft = { ...d, answers: { ...d.answers, [q.id]: optionId } }; const texts = [o.id.replace(/_/g, ' '), o.label_en, o.label_he].map(normFood);
  if (o.id === 'unknown' || texts.some((x) => RAW.test(x))) return next;
  const item = d.items.find((i) => i.id === q.item_id) ?? null; const ask = normFood(`${q.id.replace(/_/g, ' ')} ${q.text_en} ${q.text_he}`);
  const fat = /\b(?:oil|butter)\b|שמנ|חמאה/.test(ask), dip = /tahini|טחינה/.test(ask) && !!tahini; const spoon = find(SPOONS, texts);
  if ((fat || (dip && !(item && /tahini|טחינה/.test(normFood(item.name))))) && spoon !== null) { const food = dip ? tahini : oil; if (spoon === 0) return item ? change(next, item.id, settle) : next; return food ? addExtra(next, item?.id ?? null, food, dip ? spoon * 1.5 : spoon) : next; }
  if (!item) return next;
  const frac = find(FRACTIONS, texts); if (frac !== null && /\b(?:eat|eaten|ate|much|portion|left)\b|אכל|כמה|נשאר/.test(ask)) return change(next, item.id, (i) => ({ ...i, fraction: frac }));
  const prep = texts.map(prepOf).find((p) => p !== null); if (prep) return change(next, item.id, (i) => setPreparation(i, o.label_he, index));
  // "9%", "diet", "whole wheat": the answer names a more exact food.
  const m = matchFood({ names: [`${item.name} ${o.label_he}`, `${item.name} ${o.label_en}`], preparation: item.preparation, whole: item.whole }, index); return m.best ? change(next, item.id, (i) => setFood(i, m.best!, true)) : next;
}

/* ------------------------------------------------------------- leftovers */
/** Suggested eaten share per item from a photo taken after the meal. Only a suggestion: nothing changes until it is accepted. */
export function leftovers(d: Draft, after: MealScanResult): { id: string; name: string; fraction: number }[] {
  const rest = [...after.items]; return active(d).filter((i) => i.amount && !i.added).map((i) => {
    const mine = words(i.name).map((w) => w.s); const k = rest.findIndex((r) => r.portion.unit === i.unit && [r.name_he, r.name_en, ...r.alternatives].some((n) => { const o = words(n).map((w) => w.s); return o.length > 0 && (o.every((w) => mine.includes(w)) || mine.every((w) => o.includes(w))); }));
    const left = k < 0 ? 0 : rest.splice(k, 1)[0]!.portion.estimate; return { id: i.id, name: i.name, fraction: Math.round(Math.min(1, Math.max(0, 1 - left / i.amount!)) * 20) / 20 };
  });
}

/* ----------------------------------------------------------- corrections */
type Correction = Scan['corrections'][number];
const g = (n: number | null) => (n === null ? '' : String(Math.round(n)));
export function corrections(before: Draft, after: Draft): Correction[] {
  const out: Correction[] = []; const old = new Map(before.items.map((i) => [i.id, i])); const add = (item: string, field: Correction['field'], from: string, to: string) => out.push({ item: item.slice(0, 200), field, from: from.slice(0, 200), to: to.slice(0, 200) });
  for (const i of after.items) {
    const o = old.get(i.id); if (!o) { if (!i.removed) add(i.name, 'added', '', `${i.name} ${g(i.amount)}`); continue; }
    if (i.removed && !o.removed) { add(o.name, 'removed', o.name, ''); continue; } if (i.food?.id !== o.food?.id && i.preparation === o.preparation) add(o.name, 'name', o.food?.name ?? o.name, i.food?.name ?? i.name);
    if (g(i.amount) !== g(o.amount) && i.unit === o.unit) add(o.name, 'grams', g(o.amount), g(i.amount)); if (i.fraction !== o.fraction) add(o.name, 'fraction', String(o.fraction), String(Math.round(i.fraction * 100) / 100)); if (i.preparation !== o.preparation) add(o.name, 'preparation', o.preparation, i.preparation);
  }
  return out.slice(0, 100);
}
export interface Habit { food: string | null; grams: number | null; times: number }
/** What this person corrected at least twice for the same recognised food. Offered as a tap, never applied. */
export function habits(scans: Pick<Scan, 'status' | 'corrections' | 'at'>[]): Map<string, Habit> {
  const names = new Map<string, string[]>(), grams = new Map<string, number[]>(); const push = <T,>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const s of [...scans].filter((x) => x.status === 'confirmed').sort((a, b) => b.at - a.at)) for (const c of s.corrections) { const k = normFood(c.item); if (c.field === 'name' && c.to) push(names, k, c.to); if (c.field === 'grams' && Number(c.to) > 0) push(grams, k, Number(c.to)); }
  const out = new Map<string, Habit>();
  for (const k of new Set([...names.keys(), ...grams.keys()])) {
    const n = names.get(k) ?? [], gs = grams.get(k) ?? []; const same = n.filter((x) => x === n[0]).length; const sorted = [...gs].sort((a, b) => a - b); const mid = sorted[sorted.length >> 1] ?? null; const steady = mid !== null && gs.length >= 2 && gs.every((x) => Math.abs(x - mid) <= mid * 0.25);
    if (same >= 2 || steady) out.set(k, { food: same >= 2 ? n[0]! : null, grams: steady ? Math.round(mid!) : null, times: Math.max(same >= 2 ? same : 0, steady ? gs.length : 0) });
  }
  return out;
}

/* ------------------------------------------------------------- free text */
/** What was typed → lines to review. An amount that was not said is asked for, except one piece of something that comes in pieces, which is marked as assumed. */
export function draftFromText(input: string, index: Indexed[]): Draft {
  return { answers: {}, items: parseFood(input).map((p, n): DraftItem => {
    const { best, others } = matchFood({ names: [p.name] }, index); const id = `text-${n}`; const blank = draftItem(id, best?.name ?? p.name, best, others, null, 'user'); if (!best) return { ...blank, name: p.name, amount: p.grams };
    if (p.grams !== null) { const ml = new RegExp(`(?<![\\d.])${String(p.grams).replace('.', '[.,]')}\\s*(?:מ["״]?ל|ml)`, 'i').test(input); return { ...blank, amount: inBasis(best, p.grams, ml ? 'ml' : 'g') }; }
    const h = household(best, p.count, p.unit); if (!h) return blank; return { ...blank, amount: h.amount, from: p.count === null && p.unit === null ? 'unknown' : 'household' };
  }) };
}
/** "חצי מהאורז וכל העוף" → the share eaten of the lines it names. Returns null when nothing was understood. */
export function applyShares(d: Draft, input: string): { draft: Draft; missed: string[] } | null {
  const parts = portions(input); if (!parts) return null; const missed: string[] = []; let out = d;
  for (const p of parts) {
    if (p.fraction === null && p.grams === null) continue; const w = words(p.name).map((x) => x.s); const hits = p.name ? active(d).filter((i) => { const o = words(`${i.name} ${i.food?.name ?? ''}`).map((x) => x.s); return w.length > 0 && w.every((x) => o.includes(x)); }) : active(d);
    if (!hits.length) { missed.push(p.name); continue; } for (const h of hits) out = change(out, h.id, (i) => (p.grams !== null ? { ...setAmount(i, p.grams), fraction: 1 } : { ...i, fraction: p.fraction! }));
  }
  return { draft: out, missed };
}
