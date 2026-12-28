import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ListFilter, X } from 'lucide-react';
import { localName } from '../../shared/engine/planner';
import { pairSets, type SetRow } from '../../shared/engine/util';
import { useApp } from '../lib/app';
import { all, byA } from '../lib/db';
import { fmtDate, getLang, num, t, tl, wNum } from '../lib/i18n';
import { Forward, Num, Page, Section } from '../ui/kit';
import { ExercisePicker } from './ExercisePicker';

const line = (l: SetRow[]) => { const p = pairSets(l); const w0 = p[0]?.weight ?? null; return p.every((s) => s.weight === w0) ? `${w0 === null ? '?' : wNum(w0)} × ${p.map((s) => s.reps).join(', ')}` : p.map((s) => `${s.weight === null ? '?' : wNum(s.weight)} × ${s.reps}`).join(' · '); };
export default function History() {
  const { ex } = useApp(); const [q, setQ] = useSearchParams(); const id = q.get('ex'); const [pick, setPick] = useState(false); const [months, setMonths] = useState(6);
  const d = useLiveQuery(async () => { const ses = (await all('session')).sort((a, b) => b.startedAt - a.startedAt); if (!id) return { ses, sets: null }; const by = new Map<string, SetRow[]>(); for (const s of (await byA('set', id)) as SetRow[]) if (s.kind === 'work') { const l = by.get(s.sessionId); if (l) l.push(s); else by.set(s.sessionId, [s]); } return { ses: ses.filter((s) => by.has(s.id)), sets: by }; }, [id]);
  const groups = useMemo(() => { const m = new Map<string, NonNullable<typeof d>['ses']>(); for (const s of d?.ses ?? []) { const k = s.date.slice(0, 7); const l = m.get(k); if (l) l.push(s); else m.set(k, [s]); } return [...m]; }, [d]); const e = id ? ex(id) : undefined;
  return <Page title={t('היסטוריה', 'History')} back action={<button className="icon-btn tint" aria-label={t('סינון לפי תרגיל', 'Filter by exercise')} onClick={() => setPick(true)}><ListFilter size={20} /></button>}>
    {id && <div className="chips"><button className="chip" aria-pressed="true" onClick={() => setQ({}, { replace: true })} aria-label={t(`לבטל סינון: ${e ? tl(e.name) : id}`, `Clear filter: ${e ? tl(e.name) : id}`)}>{e ? tl(e.name) : id}<X size={16} aria-hidden /></button>{e && <Link className="chip" to={`/progress/exercise/${encodeURIComponent(id)}`}>{t('מגמה', 'Trend')}</Link>}</div>}
    {!d ? <p className="sub" role="status">{t('טוען…', 'Loading…')}</p> : !d.ses.length ? <section className="card empty"><p>{id ? t('התרגיל הזה עוד לא תועד.', 'This exercise hasn’t been logged yet.') : t('עוד אין אימונים. הראשון יופיע כאן ברגע שייגמר.', 'No workouts yet. The first will show up here once it’s finished.')}</p>{id ? <button className="btn" onClick={() => setQ({}, { replace: true })}>{t('לכל האימונים', 'All workouts')}</button> : <Link className="btn primary" to="/">{t('למסך היום', 'Go to Today')}</Link>}</section>
      : groups.slice(0, months).map(([m, l]) => <Section key={m} title={fmtDate(`${m}-01`, { month: 'long', year: 'numeric' })} action={<span className="cap"><Num>{num(l.length)}</Num> {l.length === 1 ? t('אימון', 'workout') : t('אימונים', 'workouts')}</span>}><div className="list">{l.map((s) => { const n = s.items.filter((i) => !i.skipped).length; const min = s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : 0;
        return <Link key={s.id} to={s.status === 'active' ? '/workout' : `/session/${s.id}`}><span className="center" style={{ minWidth: 36 }}><Num className="b">{Number(s.date.slice(8))}</Num><span className="cap" style={{ display: 'block' }}>{fmtDate(s.date, { weekday: 'short' })}</span></span><span className="grow"><span className="b">{localName(s.name, getLang())}</span><span className="cap" style={{ display: 'block' }}>{s.status === 'active' ? t('פתוח עכשיו', 'in progress') : d.sets ? <Num>{line(d.sets.get(s.id)!)}</Num> : [n > 0 && t(`${n} תרגילים`, `${n} exercises`), min > 0 && t(`${min} דק׳`, `${min} min`)].filter(Boolean).join(' · ')}</span></span><Forward /></Link>; })}</div></Section>)}
    {groups.length > months && <button className="btn block" onClick={() => setMonths(months + 12)}>{t('אימונים ישנים יותר', 'Older workouts')}</button>}
    <ExercisePicker open={pick} onClose={() => setPick(false)} onPick={(x) => { setPick(false); setQ({ ex: x.id }, { replace: true }); }} />
  </Page>;
}
