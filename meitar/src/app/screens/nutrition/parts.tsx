import type { ReactNode } from 'react';
import type { Food, Macros, MealItem } from '../../../shared/model';
import { macrosUnknown } from '../../../shared/food/calc';
import { useApp } from '../../lib/app';
import { num, t } from '../../lib/i18n';
import { Num } from '../../ui/kit';

export const SOURCE: Record<Food['source'], () => string> = { moh: () => t('מאגר משרד הבריאות', 'Israeli Ministry of Health table'), off: () => 'Open Food Facts', usda: () => 'USDA', user: () => t('שלי', 'Mine'), ai: () => t('הערכת AI', 'AI estimate'), quick: () => t('הזנה מהירה', 'Quick entry') };
export const unitName = (u: 'g' | 'ml') => (u === 'g' ? t('ג׳', 'g') : t('מ״ל', 'ml'));
export const amount = (n: number, u: 'g' | 'ml') => `${num(n, n < 10 ? 1 : 0)} ${unitName(u)}`;
/** "130–200 g", kept left to right inside Hebrew text. */
export const between = (a: number, b: number, u: 'g' | 'ml') => `\u2066${num(a)}–${num(b)}\u2069 ${unitName(u)}`;
/** Small amounts keep a decimal, large ones do not pretend to be exact. */
export const gram = (n: number) => num(n, n < 10 ? 1 : 0);
export const Est = ({ children }: { children?: ReactNode }) => <span className="tag est">{children ?? t('משוער', 'Estimate')}</span>;
export const FROM: Record<MealItem['amountSource'], () => string> = { weighed: () => t('נשקל', 'weighed'), label: () => t('מהתווית', 'from the label'), household: () => t('לפי מידה ביתית', 'household measure'), user: () => t('הוזן ידנית', 'entered'), visual: () => t('הערכה מהתמונה', 'estimated from photo'), unknown: () => t('כמות משוערת', 'estimated amount') };
export const useHide = () => useApp().prefs.hideCalories;
/** The one number shown per line: energy, or protein for people who hide calories. */
export function Main({ m, className = '' }: { m: Macros; className?: string }) { const hide = useHide(); return <span className={`n-num ${className}`}><Num>{hide ? gram(m.protein) : num(m.kcal)}</Num> {hide ? t('ג׳ חלבון', 'g protein') : t('קק״ל', 'kcal')}</span>; }
export function MacroRow({ m, kcal }: { m: Macros; kcal?: boolean }) {
  const hide = useHide(); const l: [string, string][] = [...(kcal && !hide ? [[num(m.kcal), t('קק״ל', 'kcal')] as [string, string]] : []), [gram(m.protein), t('חלבון', 'Protein')], [gram(m.carbs), t('פחמימות', 'Carbs')], [gram(m.fat), t('שומן', 'Fat')]];
  return <dl className="n-macros">{l.map(([v, k]) => <div key={k}><dd className="num">{v}</dd><dt>{k}</dt></div>)}</dl>;
}
export const itemAmount = (i: MealItem) => [i.grams === null ? null : amount(i.grams, i.unit), i.fraction < 1 ? t(`נאכלו ${Math.round(i.fraction * 100)}%`, `${Math.round(i.fraction * 100)}% eaten`) : null].filter(Boolean).join(' · ');
export const ItemLine = ({ i }: { i: MealItem }) => <span className="grow"><span className="trunc n-name">{i.name}</span><span className="cap">{[itemAmount(i), macrosUnknown(i) ? t('ללא פירוט מאקרו', 'no macro details') : '', i.estimated ? t('משוער', 'estimate') : ''].filter(Boolean).join(' · ') || SOURCE[i.source]()}</span></span>;
export const FRACTIONS: [number, string][] = [[1, '1'], [0.75, '¾'], [0.5, '½'], [0.25, '¼']];
