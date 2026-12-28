import type { L10n, Macros, MealItem, Micro } from '../../../shared/model';
import { MICRO_UNITS } from '../../../shared/model';
import { type Coverage, sum, sumMicros } from '../../../shared/engine/nutrition';
import { macroMissing } from '../../../shared/food/calc';
import { num, t, tl } from '../../lib/i18n';
import { Num, Section, Sheet } from '../../ui/kit';
import { SOURCE, useHide } from './parts';

const n = (he: string, en: string): L10n => ({ he, en });
export const MICRO: Record<Micro, L10n> = {
  sugars: n('סוכרים', 'Sugars'), satFat: n('שומן רווי', 'Saturated fat'), transFat: n('שומן טרנס', 'Trans fat'), cholesterol: n('כולסטרול', 'Cholesterol'), sodium: n('נתרן', 'Sodium'), potassium: n('אשלגן', 'Potassium'), calcium: n('סידן', 'Calcium'), iron: n('ברזל', 'Iron'), magnesium: n('מגנזיום', 'Magnesium'), phosphorus: n('זרחן', 'Phosphorus'), zinc: n('אבץ', 'Zinc'),
  vitA: n('ויטמין A', 'Vitamin A'), vitC: n('ויטמין C', 'Vitamin C'), vitD: n('ויטמין D', 'Vitamin D'), vitE: n('ויטמין E', 'Vitamin E'), vitB1: n('ויטמין B1', 'Vitamin B1'), vitB2: n('ויטמין B2', 'Vitamin B2'), vitB3: n('ויטמין B3', 'Vitamin B3'), vitB6: n('ויטמין B6', 'Vitamin B6'), folate: n('חומצה פולית', 'Folate'), vitB12: n('ויטמין B12', 'Vitamin B12'),
};
const UNIT: Record<string, () => string> = { g: () => t('ג׳', 'g'), mg: () => t('מ״ג', 'mg'), µg: () => t('מק״ג', 'µg') };
const GROUPS: [L10n, Micro[]][] = [[n('פחמימות ושומנים', 'Carbs and fats'), ['sugars', 'satFat', 'transFat', 'cholesterol']], [n('מינרלים', 'Minerals'), ['sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'phosphorus', 'zinc']], [n('ויטמינים', 'Vitamins'), ['vitA', 'vitC', 'vitD', 'vitE', 'vitB1', 'vitB2', 'vitB3', 'vitB6', 'folate', 'vitB12']]];

function Line({ label, unit, c, count }: { label: string; unit: string; c: Coverage; count: boolean }) {
  const none = c.known === 0, part = !none && c.known < c.of;
  return <div className="n-value"><span className="grow">{label}{part && count && <span className="cap"> {t(`חלקי: ידוע ב-${c.known} מתוך ${c.of}`, `partial: known for ${c.known} of ${c.of}`)}</span>}</span>{none ? <span className="cap">{t('אין נתון', 'No data')}</span> : <span className="n-num"><Num className="b">{part ? '≥' : ''}{num(c.total, c.total < 10 ? 2 : c.total < 100 ? 1 : 0)}</Num> <span className="cap">{UNIT[unit]!()}</span></span>}</div>;
}
export function NutrientList({ items }: { items: { macros: Macros }[] }) {
  const hide = useHide(); const s = sumMicros(items); const total = sum(items.map((i) => i.macros)); const one = (k: 'protein' | 'carbs' | 'fat'): Coverage => ({ total: total[k], of: items.length, known: items.filter((i) => !('source' in i) || !macroMissing(i as MealItem, k)).length }); const many = items.length > 1;
  return <>
    <div>{!hide && <div className="n-value"><span className="grow">{t('אנרגיה', 'Energy')}</span><span className="n-num"><Num className="b">{num(total.kcal)}</Num> <span className="cap">{t('קק״ל', 'kcal')}</span></span></div>}<Line label={t('חלבון', 'Protein')} unit="g" c={one('protein')} count={many} /><Line label={t('פחמימות', 'Carbs')} unit="g" c={one('carbs')} count={many} /><Line label={t('שומן', 'Fat')} unit="g" c={one('fat')} count={many} /><Line label={t('סיבים', 'Fibre')} unit="g" c={s.fiber} count={many} /></div>
    {GROUPS.map(([g, keys]) => <Section key={g.en} title={tl(g)}><div>{keys.map((k) => <Line key={k} label={tl(MICRO[k])} unit={MICRO_UNITS[k]} c={s[k]} count={many} />)}</div></Section>)}
  </>;
}
export function NutrientSheet({ open, onClose, items, title }: { open: boolean; onClose: () => void; items: MealItem[]; title: string }) {
  const by = new Map<string, number>(); for (const i of items) { const k = SOURCE[i.source](); by.set(k, (by.get(k) ?? 0) + 1); }
  return <Sheet open={open} onClose={onClose} title={title}>{items.length ? <><NutrientList items={items} /><p className="cap">{t('מקור הערכים', 'Values from')}: {[...by].map(([k, c]) => `${k} (${c})`).join(' · ')}. {t('ערך שהמקור לא מפרט מסומן כחסר ולא נספר כאפס.', 'A value the source does not give is marked as missing, not counted as zero.')}</p></> : <p className="sub">{t('עוד לא תועד אוכל ביום הזה.', 'Nothing logged on this day yet.')}</p>}</Sheet>;
}
