import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Star } from 'lucide-react';
import { MEAL_SLOTS, type MealItem } from '../../../shared/model';
import { type Amount, type FoodRef, household, makeItem } from '../../../shared/food/calc';
import { get } from '../../lib/db';
import { complete, setFavorite } from '../../lib/foods';
import { t, tl } from '../../lib/i18n';
import { SLOT } from '../../lib/names';
import { Chip, Seg, Sheet, Stepper } from '../../ui/kit';
import type { Slot } from './actions';
import { NutrientList } from './Nutrients';
import { amount as show, Est, MacroRow, SOURCE, unitName } from './parts';

interface Unit { key: string; label: string; g: number; step: number; from: Amount['from'] }
function unitsOf(f: FoodRef): Unit[] {
  const base: Unit = { key: 'base', label: unitName(f.basis), g: 1, step: f.basis === 'ml' ? 50 : 10, from: 'user' }; const seen = new Set<string>(); const s = f.servings.filter((x) => !seen.has(x.name) && seen.add(x.name)).slice(0, 8).map((x, i): Unit => ({ key: `s${i}`, label: x.name, g: x.g, step: 0.5, from: 'household' }));
  if (f.basis === 'ml' && !s.length) s.push({ key: 'cup', label: t('כוס', 'cup'), g: 240, step: 0.5, from: 'household' });
  if (f.density) s.push(f.basis === 'g' ? { key: 'ml', label: unitName('ml'), g: f.density, step: 50, from: 'user' } : { key: 'g', label: unitName('g'), g: 1 / f.density, step: 10, from: 'user' });
  return [base, ...s];
}
/** Amount for one food. The same sheet adds to the diary, to a recipe and to a scan. */
export function FoodSheet({ food, onClose, onAdd, last, slot, label }: { food: FoodRef | null; onClose: () => void; onAdd: (i: MealItem, slot: Slot) => void | Promise<void>; last?: MealItem | null; slot?: Slot; label?: string }) {
  return food && <Body key={food.id} food={food} onClose={onClose} onAdd={onAdd} last={last} slot={slot} label={label} />;
}
function Body({ food, onClose, onAdd, last, slot, label }: { food: FoodRef; onClose: () => void; onAdd: (i: MealItem, slot: Slot) => void | Promise<void>; last?: MealItem | null; slot?: Slot; label?: string }) {
  const units = unitsOf(food); const one = household(food, 1, null), piece = one && !/קטנה|גדולה|small|large/.test(one.name) ? one : null; const first = last?.grams && last.unit === food.basis ? { u: 'base', n: last.grams } : piece ? { u: units.find((u) => u.label === piece.name)?.key ?? 'base', n: 1 } : { u: 'base', n: 100 };
  const [ref, setRef] = useState(food); const [unit, setUnit] = useState(first.u); const [n, setN] = useState<number | null>(units.some((u) => u.key === first.u) ? first.n : 100); const [when, setWhen] = useState<Slot>(slot ?? 'snack'); const [more, setMore] = useState(false); const [busy, setBusy] = useState(false);
  const saved = useLiveQuery(() => get('food', food.id), [food.id]);
  useEffect(() => { let on = true; void complete(food).then((x) => { if (on) setRef(x); }); return () => { on = false; }; }, [food]);
  const u = units.find((x) => x.key === unit) ?? units[0]!; const total = (n ?? 0) * u.g; const item = makeItem(ref, { amount: total, from: u.from });
  const pick = (x: Unit) => { const g = total || 100; setUnit(x.key); setN(x.from === 'user' ? Math.round(g / x.g) : 1); };
  return <Sheet open onClose={onClose} title={food.name} action={<button className="icon-btn" aria-pressed={!!saved?.favorite} aria-label={t('מועדף', 'Favourite')} onClick={() => void setFavorite(food, !saved?.favorite)}><Star size={21} className={saved?.favorite ? 'acc' : ''} fill={saved?.favorite ? 'currentColor' : 'none'} /></button>}>
    <MacroRow m={item.macros} kcal />
    <div className="stack-s"><Stepper decimal label={t('כמות', 'Amount')} value={n} step={u.step} max={10000} onChange={setN} />{u.key !== 'base' && <p className="cap" style={{ textAlign: 'center' }}>{u.label} = {show(u.g, food.basis)} · {t('סך הכול', 'total')} {show(total, food.basis)}</p>}</div>
    {units.length > 1 && <div className="chips n-scroll">{units.map((x) => <Chip key={x.key} on={x.key === u.key} onClick={() => pick(x)}>{x.label}</Chip>)}</div>}
    {slot && <Seg label={t('ארוחה', 'Meal')} value={when} onChange={setWhen} options={MEAL_SLOTS.map((s) => [s, tl(SLOT[s])])} />}
    <button className="btn primary block" disabled={!total || total > 10000 || busy} onClick={async () => { setBusy(true); try { await onAdd(makeItem(await complete(ref), { amount: total, from: u.from }), when); } finally { setBusy(false); } }}>{label ?? t('הוספה ליומן', 'Add to diary')}</button>
    <button className="link" style={{ justifySelf: 'start' }} aria-expanded={more} onClick={() => setMore(!more)}>{t('כל הערכים', 'All values')}</button>{more && <NutrientList items={[item]} />}
    <p className="cap">{food.official && food.official !== food.name ? `${food.official} · ` : ''}{SOURCE[food.source]()}{food.sourceVersion && food.source !== 'ai' ? ` · ${food.sourceVersion}` : ''} {food.estimated && <Est />}</p>
  </Sheet>;
}
