/** Meals in the coach: always a draft first. Nothing reaches the diary before the approve button. */
import type { Meal, MealItem, Scan, WithId } from '../../shared/model';
import { type Part, parseFood } from '../../shared/engine/parse';
import { sum } from '../../shared/engine/nutrition';
import { toDate } from '../../shared/engine/util';
import { editAmount, household } from '../../shared/food/calc';
import { type Indexed, matchFood } from '../../shared/food/match';
import { draftFromScan, toMealItems, unresolved } from '../../shared/food/scan';
import { queryWords, words } from '../../shared/food/text';
import { MealScanResult } from '../../shared/meal-scan';
import { all, get, getKv, patch, put, setKv } from '../lib/db';
import { foodTable, indexOwn, itemOf } from '../lib/foods';
import { getLang, num, t } from '../lib/i18n';
import { mealIdOf } from '../lib/scan';
import { uid } from '../lib/training';
import { type Reply, chip } from './brain';
import { atomic, run } from './ops';
import type { Env } from './state';

export interface Share { item: number; fraction: number | null; grams: number | null }
const DAY = 86_400_000;
export const slotNow = (d = new Date()): Meal['slot'] => { const h = d.getHours(); return h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 18 && h < 23 ? 'dinner' : 'snack'; };
const slotKey = (id: string) => `coach.slot:${id}`;
export const slotOf = async (s: WithId<Scan>): Promise<Meal['slot']> => (await getKv<Meal['slot']>(slotKey(s.id))) ?? slotNow(new Date(s.at));
export const openDraft = async () => (await all('scan')).filter((s) => s.status === 'needs_review' && Date.now() - s.at < DAY).sort((a, b) => b.at - a.at)[0] ?? null;
export async function foodIndex(): Promise<Indexed[]> { const own = indexOwn(await all('food')); try { return [...own, ...(await foodTable()).index]; } catch { return own; } }

/** A photo reading has no items until it is reviewed, so they are worked out from the reading the same way the review screen does. */
export async function draftItems(s: WithId<Scan>): Promise<MealItem[]> {
  if (s.items.length) return s.items; const r = MealScanResult.safeParse(s.reading); return r.success ? toMealItems(draftFromScan(r.data, await foodIndex(), getLang())) : [];
}
/** Things in a photo that still have no amount or no values. They would be missing from the diary, so the card names them. */
export async function draftGaps(s: WithId<Scan>): Promise<string[]> { const r = MealScanResult.safeParse(s.reading); return r.success ? unresolved(draftFromScan(r.data, await foodIndex(), getLang())).map((i) => i.name) : []; }
export async function createDraft(id: string, items: MealItem[], model: string, slot: Meal['slot'] = slotNow()) { await put('scan', id, { date: toDate(Date.now()), at: Date.now(), status: 'needs_review', kind: 'plate', model, reading: null, items: items.slice(0, 40), corrections: [], mealId: null }); await setKv(slotKey(id), slot); }
export const totalText = (items: MealItem[], hide: boolean) => { const m = sum(items.map((i) => i.macros)); return `${hide ? '' : t(`${num(Math.round(m.kcal))} קק״ל, `, `${num(Math.round(m.kcal))} kcal, `)}${t(`${Math.round(m.protein)} ג׳ חלבון`, `${Math.round(m.protein)} g protein`)}`; };

/** One tap or ten: the meal id comes from the draft id and a confirmed draft is never written again. */
export async function approveDraft(scanId: string): Promise<{ op: string | null; mealId: string }> {
  const mealId = mealIdOf(scanId); const first = await get('scan', scanId); if (!first) throw new Error('missing'); const items = await draftItems(first), slot = await slotOf(first); if (!items.length) throw new Error('empty meal'); const op = uid();
  return atomic(async () => {
    const s = await get('scan', scanId); if (!s || s.status !== 'needs_review') return { op: null, mealId };
    await run(op, t('ארוחה ביומן', 'Meal in the diary'), [{ type: 'scan', id: scanId }], async () => {
      const kept = (s.items.length ? s.items : items).filter((i) => i.fraction > 0); await put('meal', mealId, { date: s.date, at: Date.now(), slot, items: kept, note: '', scanId }); await patch('scan', scanId, { status: 'confirmed', items: s.items.length ? s.items : items, mealId }); return [{ type: 'meal', id: mealId }];
    }); return { op, mealId };
  });
}
export const discardDraft = (scanId: string) => run(uid(), t('טיוטת ארוחה נמחקה', 'Meal draft discarded'), [{ type: 'scan', id: scanId }], () => patch('scan', scanId, { status: 'discarded' }));

export function matchItem(name: string, items: MealItem[]): number[] {
  const q = queryWords(name); if (!q.length) return []; const fits = (i: MealItem) => { const d = words(i.name); return q.every((a) => d.some((b) => a.w === b.w || a.s === b.s || (a.w.length > 3 && a.w.slice(1) === b.w) || (b.w.length > 3 && b.w.slice(1) === a.w))); };
  return items.flatMap((i, n) => (fits(i) ? [n] : []));
}
export async function portion(parts: Part[], text: string, op: string, env: Env): Promise<Reply> {
  const s = await openDraft(); const items = s ? await draftItems(s) : [];
  // With no plate waiting, "אכלתי חצי אבוקדו" is a meal of its own and not a share of one.
  if ((!s || !items.length) && /(?<![\p{L}])(?:אכלתי|i ate|i had|ate)(?![\p{L}])/iu.test(text) && !/השארתי|left|%/i.test(text)) { const r = await textMeal(parseFood(text), op, env); if (r.chips?.some((c) => c.kind === 'scan')) return r; }
  if (!s || !items.length) return { text: t('אין ארוחה פתוחה לעדכן. כמה היה בצלחת? למשל ״אכלתי 150 גרם אורז ו־200 גרם עוף״. אפשר גם לצלם.', 'There is no open meal to update. How much was on the plate? For example “I ate 150 g rice and 200 g chicken”. A photo works too.'), chips: [chip('go', '/nutrition', t('לצלם או לחפש', 'Photo or search'))] };
  const shares: Share[] = [], missing: string[] = []; let ask: { name: string; hits: number[]; part: Part } | null = null;
  for (const p of parts) {
    if (!p.name) { if (p.fraction !== null) items.forEach((_, item) => shares.push({ item, fraction: p.fraction, grams: null })); continue; }
    const hits = matchItem(p.name, items); if (!hits.length) { if (p.fraction !== 0) missing.push(p.name); continue; }
    // "Without sauce" clears every sauce; "half the rice" with two kinds of rice needs an answer.
    if (hits.length > 1 && p.fraction !== 0 && p.fraction !== 1) ask ??= { name: p.name, hits, part: p }; else for (const item of hits) shares.push({ item, fraction: p.fraction ?? (p.grams === null ? 1 : null), grams: p.grams });
  }
  if (ask) return { text: t(`איזה ${ask.name}?`, `Which ${ask.name}?`), ask: { need: 'choice', options: ask.hits.slice(0, 5).map((item) => ({ label: items[item]!.name, cmd: { do: 'part', scan: s.id, shares: [...shares, { item, fraction: ask!.part.fraction, grams: ask!.part.grams }] } })) } };
  if (!shares.length) return { text: t(`לא מצאתי ${missing.join(', ')} בארוחה הפתוחה. יש בה: ${items.map((i) => i.name).join(', ')}.`, `${missing.join(', ')} isn’t in the open meal. It has: ${items.map((i) => i.name).join(', ')}.`), chips: [chip('scan', s.id, t('הארוחה', 'The meal'))] };
  return applyShares(s.id, shares, op, env, missing);
}
export async function applyShares(scanId: string, shares: Share[], op: string, env: Env, missing: string[] = []): Promise<Reply> {
  const first = await get('scan', scanId); if (!first || first.status !== 'needs_review') return { text: t('הארוחה הזו כבר לא ממתינה לאישור.', 'That meal is no longer waiting for approval.') }; const base = await draftItems(first); let next: MealItem[] = base;
  await run(op, t('עדכון ארוחה', 'Meal update'), [{ type: 'scan', id: scanId }], async () => {
    const corrections = [...first.corrections];
    next = base.map((i, n) => {
      let out = i; for (const x of shares) if (x.item === n) { const y = editAmount(out, { ...(x.fraction !== null ? { fraction: x.fraction } : { fraction: 1 }), ...(x.grams !== null ? { amount: x.grams } : {}) }); if (y.fraction !== out.fraction) corrections.push({ item: i.name.slice(0, 200), field: 'fraction', from: String(out.fraction), to: String(y.fraction) }); if (y.grams !== out.grams) corrections.push({ item: i.name.slice(0, 200), field: 'grams', from: String(out.grams), to: String(y.grams) }); out = y; } return out;
    });
    await patch('scan', scanId, { items: next, corrections: corrections.slice(-100) });
  });
  const now = await get('scan', scanId); const list = now?.items ?? next; const miss = missing.length ? t(` לא היה ברשימה: ${missing.join(', ')}.`, ` Not on the list: ${missing.join(', ')}.`) : '';
  return { text: `${t('עודכן. לאשר ליומן?', 'Updated. Add it to the diary?')}${miss}`, details: list.map((i) => `• ${i.name}: ${i.fraction === 0 ? t('לא נאכל', 'not eaten') : `${Math.round(i.fraction * 100)}%${i.grams === null ? '' : t(` מ־${Math.round(i.grams)} ${i.unit === 'ml' ? 'מ״ל' : 'גרם'}`, ` of ${Math.round(i.grams)} ${i.unit}`)}`}`).join('\n') + `\n${totalText(list, env.prefs.hideCalories)}`, chips: [chip('scan', scanId, t('ארוחה לאישור', 'Meal to approve')), chip('op', op, t('עדכון ארוחה', 'Meal update'))] };
}

/** Typed food. Values come only from the food table or the user's own foods; an amount that nobody gave is asked for. */
export async function textMeal(want: ReturnType<typeof parseFood>, op: string, env: Env): Promise<Reply> {
  const index = await foodIndex(); const items: MealItem[] = [], noAmount: string[] = [], unknown: string[] = [];
  for (const x of want.slice(0, 12)) {
    const f = matchFood({ names: [x.name] }, index).best; if (!f) { unknown.push(x.name); continue; } const h = x.grams === null && (x.count !== null || x.unit) ? household(f, x.count, x.unit) : null; const amount = x.grams ?? h?.amount ?? null;
    if (amount === null) { noAmount.push(x.name); continue; } items.push(await itemOf(f, { amount, from: x.grams === null ? 'household' : 'user' }));
  }
  const ai = chip('ai', '', t('להעריך עם AI', 'Estimate with AI')); const gaps = [noAmount.length ? t(`כמה ${noAmount.join(', ')}?`, `How much ${noAmount.join(', ')}?`) : '', unknown.length ? t(`לא נמצא במאגר: ${unknown.join(', ')}.`, `Not in the food table: ${unknown.join(', ')}.`) : ''].filter(Boolean).join(' ');
  if (!items.length) return { text: noAmount.length ? `${gaps} ${t('אפשר בגרמים או בכמות, למשל ״אכלתי 2 ביצים״.', 'Grams or a count both work, like “I ate 2 eggs”.')}` : gaps, chips: [chip('go', '/nutrition', t('לחפש מאכל', 'Search foods')), ai] };
  const id = `${op}-m`; await run(op, t('טיוטת ארוחה', 'Meal draft'), [], async () => { await createDraft(id, items, 'text'); return [{ type: 'scan', id }]; });
  return { text: `${t('לאשר ליומן?', 'Add this to the diary?')} ${gaps}`.trim(), details: `${items.map((i) => `• ${i.name}, ${Math.round(i.grams ?? 0)} ${i.unit === 'ml' ? t('מ״ל', 'ml') : t('גרם', 'g')}`).join('\n')}\n${totalText(items, env.prefs.hideCalories)}`, chips: [chip('scan', id, t('ארוחה לאישור', 'Meal to approve')), ...(unknown.length ? [ai] : [])] };
}
