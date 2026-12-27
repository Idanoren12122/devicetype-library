import type { Meal, MealItem, Recipe, WithId } from '../../../shared/model';
import { addDays, fromDate, toDate } from '../../../shared/engine/util';
import { byA, get, patch, put, remove, withoutId, write } from '../../lib/db';
import { uid } from '../../lib/training';

export type Slot = Meal['slot'];
export const today = () => toDate(Date.now());
export const slotNow = (h = new Date().getHours()): Slot => (h >= 4 && h < 11 ? 'breakfast' : h < 16 && h >= 11 ? 'lunch' : h >= 18 && h < 23 ? 'dinner' : 'snack');
const HOUR: Record<Slot, number> = { breakfast: 8, lunch: 13, dinner: 19, snack: 16 };
const atOf = (date: string, slot: Slot) => (date === today() ? Date.now() : fromDate(date) + HOUR[slot] * 3_600_000);

/** Every logging action is its own record, so two devices adding to the same lunch never overwrite each other. */
export async function logItems(items: MealItem[], where: { date: string; slot: Slot }, id: string = uid()) { await put('meal', id, { ...where, at: atOf(where.date, where.slot), items, note: '', scanId: null }); return id; }
export const undoLog = (id: string) => remove('meal', id);
/** Changes or removes one line. Returns the undo. */
export async function changeItem(mealId: string, index: number, next: MealItem | null, slot?: Slot): Promise<() => Promise<void>> {
  const m = await get('meal', mealId); if (!m) return async () => {}; const old = withoutId(m) as Meal; const back = () => put('meal', mealId, old);
  if (next && slot && slot !== m.slot && m.items.length > 1) { const moved = uid(); await write([{ type: 'meal', id: mealId, data: { ...old, items: old.items.filter((_, i) => i !== index) } }, { type: 'meal', id: moved, data: { ...old, slot, items: [next], scanId: null } }]); return () => write([{ type: 'meal', id: mealId, data: old }, { type: 'meal', id: moved, data: null }]); }
  const items = next ? old.items.map((x, i) => (i === index ? next : x)) : old.items.filter((_, i) => i !== index);
  if (items.length) await patch('meal', mealId, { items, ...(slot ? { slot } : {}) }); else await remove('meal', mealId); return back;
}
export async function removeMeals(ids: string[]): Promise<() => Promise<void>> { const old = (await Promise.all(ids.map((id) => get('meal', id)))).filter((m): m is WithId<Meal> => !!m); await write(ids.map((id) => ({ type: 'meal' as const, id, data: null }))); return () => write(old.map((m) => ({ type: 'meal' as const, id: m.id, data: withoutId(m) as Meal }))); }

/** The last time this meal of the day was logged before `date`, up to two weeks back. */
export async function previousMeal(date: string, slot: Slot): Promise<{ date: string; items: MealItem[] } | null> { for (let k = 1; k <= 14; k++) { const d = addDays(date, -k); const items = (await byA('meal', d)).filter((m) => m.slot === slot).sort((a, b) => a.at - b.at).flatMap((m) => m.items); if (items.length) return { date: d, items: items.slice(0, 60) }; } return null; }
export async function copyDay(from: string, to: string): Promise<string[]> { const l = await byA('meal', from); const w = l.map((m) => ({ type: 'meal' as const, id: uid(), data: { ...(withoutId(m) as Meal), date: to, at: atOf(to, m.slot), scanId: null } })); await write(w); return w.map((x) => x.id); }

export const markDay = (date: string, complete: boolean) => put('diaryDay', `day-${date}`, { date, complete, at: Date.now() });
export async function addWater(date: string, ml: number) { const id = uid(); await put('water', id, { date, ml, at: Date.now() }); return id; }
export const tickId = (supplementId: string, date: string) => `took-${supplementId}-${date}`;
export async function tick(supplementId: string, date: string, on: boolean) { const id = tickId(supplementId, date); if (on) await put('supplementLog', id, { supplementId, date, at: Date.now() }); else await remove('supplementLog', id); }
export async function saveRecipe(r: Recipe, id: string = uid()) { await put('recipe', id, r); return id; }
