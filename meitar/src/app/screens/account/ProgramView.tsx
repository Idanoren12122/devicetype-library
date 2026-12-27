import type { SharedProgram } from '../../../shared/model';
import { localName } from '../../../shared/engine/planner';
import { useApp } from '../../lib/app';
import { getLang, t, tl } from '../../lib/i18n';
import { Num } from '../../ui/kit';
/** Names as they were typed: both languages, when both were written. */
export const typed = (s: string) => s.split('|').map((x) => x.trim()).filter(Boolean).join(' / ');
/** A shared program: days, exercises, sets and reps. `exact` shows every name the way it is sent. */
export function ProgramView({ p, exact }: { p: Pick<SharedProgram, 'days' | 'exercises'>; exact?: boolean }) {
  const { ex } = useApp(); const name = (id: string) => { const e = p.exercises[id] ?? ex(id); return e ? tl(e.name) || e.name.he : t('תרגיל לא מוכר', 'Unknown exercise'); };
  return <div className="card day-list">{p.days.map((d) => <div key={d.id} className="stack-s"><h3>{exact ? typed(d.name) : localName(d.name, getLang())}</h3><ul>{d.items.map((i) => <li key={i.id}><span>{name(i.exerciseId)}</span><Num>{i.sets}×{i.repMin === i.repMax ? i.repMin : `${i.repMin}–${i.repMax}`}</Num></li>)}{!d.items.length && <li className="cap">{t('בלי תרגילים', 'No exercises')}</li>}</ul></div>)}</div>;
}
