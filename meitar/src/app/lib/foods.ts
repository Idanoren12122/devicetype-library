import type { Food, Macros, Meal, MealItem, Micro, WithId } from '../../shared/model';
import { asset } from './host';
import { addDays } from '../../shared/engine/util';
import { type Amount, type FoodRef, foodEstimated, makeItem } from '../../shared/food/calc';
import type { Indexed } from '../../shared/food/match';
import { STAPLES } from '../../shared/food/staples';
import { doc, normFood, prepOf, rank } from '../../shared/food/text';
import { api } from './api';
import { get, put, range, withoutId } from './db';
import { getLang } from './i18n';

/* ----------------------------------------------------------- Israeli table */
type Row = [code: string, he: string, en: string, kcal: number, protein: number, carbs: number, fat: number, fiber: number | null, servings: number[]];
export interface TableFile { source: string; fetched: string; units: string[]; rows: Row[] }
export interface MicroFile { fetched: string; keys: Micro[]; rows: (number | null)[][] }
export interface Table { version: string; index: Indexed[]; byId: Map<string, Indexed & { row: number }> }

const UNIT_EN: Record<string, string> = {
  יחידה: 'piece', 'יחידה קטנה מאד': 'very small', 'יחידה קטנה': 'small', 'יחידה בינונית': 'medium', 'יחידה גדולה': 'large', 'יחידה גדולה מאד': 'extra large', כוס: 'cup', 'כוס מידה': 'measuring cup', ספל: 'mug', 'כוס קוביות': 'cup, diced', 'כוס פרוסות': 'cup, sliced', 'כוס קצוץ': 'cup, chopped', 'כוס מעוך': 'cup, mashed',
  כף: 'tbsp', 'כף שטוחה': 'level tbsp', 'כף גדושה': 'heaped tbsp', כפית: 'tsp', 'כפית שטוחה': 'level tsp', 'כפית גדושה': 'heaped tsp', גביע: 'tub', 'גביע קטן מאד': 'mini tub', פרוסה: 'slice', 'פרוסה דקה': 'thin slice', 'פרוסה בינונית': 'medium slice', 'פרוסה עבה': 'thick slice', מנה: 'serving', 'מנה קטנה': 'small serving', 'מנה בינונית': 'medium serving', 'מנה גדולה': 'large serving',
  שקית: 'bag', חבילה: 'pack', אריזה: 'pack', 'אריזה אישית': 'single pack', 'אריזה/שקית קטנה': 'small pack', 'אריזה גדולה': 'large pack', קרטון: 'carton', 'קרטון קטן': 'small carton', 'קרטון גדול': 'large carton', קופסה: 'can', צנצנת: 'jar', בקבוק: 'bottle', 'בקבוק קטן': 'small bottle', 'בקבוק בינוני': 'medium bottle', 'בקבוק גדול': 'large bottle', פחית: 'can', 'פחית קטנה': 'small can', 'פחית גדולה': 'large can',
  עלה: 'leaf', פלח: 'wedge', משולש: 'triangle', 'ריבוע/ קוביה': 'cube', 'עיגול/כדור': 'ball', 'פס/מקל': 'stick', אצבע: 'finger', שן: 'clove', פרח: 'floret', חופן: 'handful', חטיף: 'bar', לחמניה: 'roll', פיתה: 'pita', 'צלחת קטנה': 'small plate', 'צלחת בינונית': 'medium plate', 'צלחת גדולה': 'large plate', 'קערית מרק': 'soup bowl',
};
const singular = (s: string, lang: 'he' | 'en') => (lang === 'en' ? (UNIT_EN[s] ?? s) : s);
const staple = new Map(STAPLES.map((s, i) => [s[0], { s, i }]));
/** Words that make a row a special case. They cost points unless someone asked for them. */
const SPECIAL = /לתינוקות|מקדונלדס|אבקה|תערובת|מיובש|משומר|קפוא|תחליף|ללא גלוטן|מועשר|עמ קליפה|דל נתרנ|baby|powder|formula/;

export function buildTable(f: TableFile, lang: 'he' | 'en'): Table {
  const byId: Table['byId'] = new Map(); const index = f.rows.map((r, row) => {
    const [code, he, en, kcal, protein, carbs, fat, fiber, sv] = r; const st = staple.get(code); const prep = prepOf(he); const servings: Food['servings'] = []; for (let i = 0; i < sv.length; i += 2) servings.push({ name: singular(f.units[sv[i]!]!, lang), g: sv[i + 1]! });
    const official = lang === 'he' ? he : en || he;
    const ref: FoodRef = { id: `moh-${code}`, name: st ? st.s[lang === 'he' ? 1 : 2] : official, official, per100: { kcal, protein, carbs, fat, fiber }, basis: 'g', density: null, preparation: prep === null ? null : prep === 'raw' ? 'raw' : 'cooked', servings, source: 'moh', sourceId: code, sourceVersion: f.fetched, estimated: false };
    const boost = st ? 5 - st.i / 100 : SPECIAL.test(normFood(he)) ? -3 : prep === 'raw' ? -1 : 0; const x = { ref, prep, row, doc: doc([he, en, ...(st ? st.s.slice(1) : [])], boost) }; byId.set(ref.id, x); return x;
  });
  return { version: f.fetched, index, byId };
}
const load = async <T,>(file: string): Promise<T> => { const r = await fetch(asset(`/data/${file}`)); if (!r.ok) throw new Error(`${file} ${r.status}`); return r.json() as Promise<T>; };
let table: { lang: string; p: Promise<Table> } | null = null; let micros: Promise<MicroFile> | null = null;
export function foodTable(): Promise<Table> { const lang = getLang(); if (table?.lang !== lang) { const p = load<TableFile>('foods-il.json').then((f) => buildTable(f, lang)); table = { lang, p }; p.catch(() => { table = null; }); } return table!.p; }
export function attachMicros(ref: FoodRef, t: Table, m: MicroFile): FoodRef {
  const row = t.byId.get(ref.id)?.row; if (ref.per100.micros || row === undefined || m.fetched !== t.version) return ref; const out: NonNullable<Macros['micros']> = {}; m.rows[row]!.forEach((v, i) => { if (v !== null) out[m.keys[i]!] = v; }); return { ...ref, per100: { ...ref.per100, micros: out } };
}
/** Adds vitamins and minerals to a table row. If that file cannot be read the food is still usable, with those values unknown. */
export async function complete(ref: FoodRef): Promise<FoodRef> {
  if (ref.source !== 'moh' || ref.per100.micros) return ref;
  try { micros ??= load<MicroFile>('foods-il-micros.json'); const [t, m] = await Promise.all([foodTable(), micros]); return attachMicros(ref, t, m); } catch { micros = null; return ref; }
}

/* ------------------------------------------------------------------ search */
export const refOf = (f: WithId<Food>): FoodRef => ({ id: f.id, name: f.name, brand: f.brand, barcode: f.barcode, per100: f.per100, basis: f.basis, density: f.density, preparation: f.preparation, servings: f.servings, source: f.source, sourceId: f.sourceId, sourceVersion: f.sourceVersion, estimated: f.estimated });
export const indexOwn = (foods: WithId<Food>[]): Indexed[] => foods.map((f) => ({ ref: refOf(f), prep: prepOf(f.name), doc: doc([`${f.name} ${f.brand}`, f.name], 14 + (f.favorite ? 1 : 0)) }));
/** Own and saved foods first, then the Israeli table. One list, no duplicates. */
export function searchLocal(q: string, own: Indexed[], t: Table | null, limit = 40): FoodRef[] {
  const seen = new Set<string>(); const n = normFood(q); const typed = SPECIAL.test(n);
  return rank(q, [...own, ...(t?.index ?? [])], (x) => (typed && x.doc.boost === -3 ? { ...x.doc, boost: 0 } : x.doc), limit).flatMap(({ item }) => (seen.has(item.ref.id) ? [] : (seen.add(item.ref.id), [item.ref])));
}
export async function searchOnline(q: string, signal?: AbortSignal, wait = 20_000) {
  // A stalled connection must end by itself, or the screen would say "searching" for good.
  const c = new AbortController(); const stop = () => c.abort(); if (signal?.aborted) stop(); signal?.addEventListener('abort', stop, { once: true }); const clock = setTimeout(stop, wait); let r: { foods: (Food & { id: string })[]; sources: string[] };
  try { r = await api(`/foods/search?q=${encodeURIComponent(q)}&lang=${getLang()}`, { signal: c.signal }); } finally { clearTimeout(clock); signal?.removeEventListener('abort', stop); }
  return { foods: r.foods.map((f) => refOf(withDefaults(f))), sources: r.sources };
}
/** Older cached answers may lack the newer optional fields. */
const withDefaults = (f: Food & { id: string }): WithId<Food> => ({ ...f, basis: f.basis ?? 'g', density: f.density ?? null, preparation: f.preparation ?? null, sourceVersion: f.sourceVersion ?? null });

/** GTIN-8/12/13/14 check digit. */
export function validBarcode(code: string) { if (!/^(?:\d{8}|\d{12,14})$/.test(code)) return false; const d = [...code].map(Number); const check = d.pop()!; return (10 - (d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10)) % 10 === check; }
const bare = (c: string) => c.replace(/^0+/, '');
export const ownByBarcode = (code: string, foods: WithId<Food>[]) => foods.find((f) => f.barcode && bare(f.barcode) === bare(code)) ?? null;
export async function onlineBarcode(code: string, signal?: AbortSignal) { return refOf(withDefaults((await api<{ food: Food & { id: string } }>(`/foods/barcode/${code}?lang=${getLang()}`, { signal })).food)); }

/* ---------------------------------------------------------------- saved */
/** Keeps a copy of a database food in the account so it can be a favourite or be found by barcode offline. */
export async function saveFood(f: FoodRef, change: Partial<Food> = {}) {
  const old = await get('food', f.id); const base: Food = old ? (withoutId(old) as Food) : { name: f.name.slice(0, 200), brand: f.brand ?? '', barcode: f.barcode ?? null, per100: f.per100, basis: f.basis, density: f.density, preparation: f.preparation, servings: f.servings, source: f.source, sourceId: f.sourceId, sourceVersion: f.sourceVersion, favorite: false, estimated: f.estimated, usedAt: null };
  await put('food', f.id, { ...base, ...change });
}
export const setFavorite = async (f: FoodRef, favorite: boolean) => saveFood(await complete(f), { favorite });

/**
 * One key per food. A photo reading numbers its foods from the start each time (`ai-i1`), so there the name decides:
 * otherwise two different dishes from two photos would be one food.
 */
export const itemKey = (i: Pick<MealItem, 'foodId' | 'name' | 'source'>) => (i.source === 'ai' || !i.foodId ? fit(`${i.source === 'ai' ? 'ai' : 'item'}-${normFood(i.name)}`) : i.foodId);
/** Ids hold 80 characters. A longer name is cut and told apart by a checksum of the whole. */
const fit = (s: string) => (s.length <= 80 ? s : `${s.slice(0, 70)}-${[...s].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7).toString(36)}`);
/** What was actually eaten, as an amount of its own: half of 200 g is offered again as 100 g. */
const eaten = (i: MealItem): MealItem => (i.fraction === 1 || i.grams === null ? i : { ...i, grams: Math.round(i.grams * i.fraction * 1e4) / 1e4, fraction: 1, range: i.range && { low: i.range.low * i.fraction, high: i.range.high * i.fraction } });
export interface Recent { key: string; item: MealItem; count: number; at: number }
/** What was eaten lately, most relevant to this meal of the day first. */
export function recentItems(meals: Meal[], slot: Meal['slot'], limit = 24): Recent[] {
  const m = new Map<string, Recent & { here: number }>();
  for (const x of [...meals].sort((a, b) => b.at - a.at)) for (const item of x.items.map(eaten)) { if (item.source === 'quick' || item.grams === 0 || item.fraction === 0) continue; const key = itemKey(item); const o = m.get(key); if (o) { o.count++; if (x.slot === slot) o.here++; } else m.set(key, { key, item, count: 1, here: x.slot === slot ? 1 : 0, at: x.at }); }
  const newest = Math.max(0, ...[...m.values()].map((r) => r.at)); const weight = (r: Recent & { here: number }) => r.count + r.here * 2 - (newest - r.at) / (7 * 864e5);
  return [...m.values()].sort((a, b) => weight(b) - weight(a)).slice(0, limit);
}
export const recentMeals = (today: string, days = 45) => range('meal', addDays(today, -days), today);
/** A logged item back as a food, from the values it was logged with. */
export const refFromItem = (i: MealItem): FoodRef | null => (i.per100 ? { id: itemKey(i), name: i.name, per100: i.per100, basis: i.unit, density: null, preparation: i.preparation === 'raw' || i.preparation === 'cooked' ? i.preparation : null, servings: [], source: i.source, sourceId: i.sourceId, sourceVersion: i.sourceVersion, estimated: foodEstimated(i) } : null);

export const itemOf = async (f: FoodRef, a: Amount) => makeItem(await complete(f), a);
