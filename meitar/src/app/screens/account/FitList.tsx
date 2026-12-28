import { ArrowDown } from 'lucide-react';
import { useApp } from '../../lib/app';
import { t, tl } from '../../lib/i18n';
import { Num } from '../../ui/kit';
import type { Fit } from './fit';
/** What would change in a program, before anything does. */
export function FitList({ swaps, changes }: Pick<Fit, 'swaps' | 'changes'>) {
  const { ex } = useApp(); const name = (id: string) => { const e = ex(id); return e ? tl(e.name) : t('תרגיל אישי', 'Custom exercise'); };
  const same = new Map<string, { ids: Set<string>; before: string; after: string }>(); for (const c of changes) { const k = `${c.before}|${c.after}`; const g = same.get(k) ?? { ids: new Set(), before: c.before, after: c.after }; g.ids.add(c.exerciseId); same.set(k, g); }
  return <div className="list">
    {swaps.map((s) => <div key={s.itemId} className="diff" style={{ paddingBlock: 12 }}><span className={s.to ? 'was' : 'b'}>{name(s.from)}</span>{s.to ? <span className="row b" style={{ gap: 6 }}><ArrowDown size={16} aria-hidden className="acc" />{name(s.to)}</span> : <span className="cap warn">{t('אין חלופה מתאימה. התרגיל נשאר כמו שהוא.', 'No good alternative. It stays as it is.')}</span>}</div>)}
    {[...same.values()].map((g) => <div key={`${g.before}|${g.after}`} className="diff" style={{ paddingBlock: 12 }}><span className="cap">{[...g.ids].map(name).join(' · ')}</span><span className="was"><Num>{g.before}</Num></span><span className="b"><Num>{g.after}</Num></span></div>)}
  </div>;
}
