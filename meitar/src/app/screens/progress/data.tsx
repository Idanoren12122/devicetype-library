import { type ReactNode, createContext, useContext, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link, Outlet } from 'react-router';
import { type SetRow, toDate } from '../../../shared/engine/util';
import { useAll, useApp } from '../../lib/app';
import { all } from '../../lib/db';
import { clock, getLang, num, t, tl, toUnit, unitName, wNum } from '../../lib/i18n';
import { BODYGOAL, GOAL } from '../../lib/names';
import { Num, Page, Seg } from '../../ui/kit';
import type { MarkLine } from './charts';
import { type Data, MIN_DAYS, MIN_POINTS, type Period, type Track, type Trend, analyze, goalChanges } from './model';

/* The last result is kept, so moving between these screens is instant while a fresh one is computed. */
let cached: Data | null = null;
const Log = createContext<Data | null>(null);
export const useLog = () => useContext(Log)!;
/** Reads the whole training log once for all the screens inside it. */
export function LogLayout() {
  const { ex } = useApp(); const today = toDate(Date.now());
  const raw = useLiveQuery(async () => { const [sets, sessions, machines] = await Promise.all([all('set'), all('session'), all('machine')]); return { sets: sets as SetRow[], sessions, machines }; });
  const d = useMemo(() => (raw ? (cached = analyze(raw.sets, raw.sessions, raw.machines, ex, today)) : cached), [raw, ex, today]);
  if (!d) return <Page title={t('התקדמות', 'Progress')}><p className="sub" role="status">{t('קורא את היומן…', 'Reading your log…')}</p></Page>;
  return <Log.Provider value={d}><Outlet /></Log.Provider>;
}

const KEY = 'meitar.progress.period'; const P: Period[] = ['week', 'month', 'quarter', 'year', 'all'];
export function usePeriod(): [Period, (p: Period) => void] { const [p, set] = useState<Period>(() => { const s = localStorage.getItem(KEY) as Period; return P.includes(s) ? s : 'quarter'; }); return [p, (x) => { localStorage.setItem(KEY, x); set(x); }]; }
export const periodName = (p: Period) => ({ week: t('שבוע', 'week'), month: t('חודש', 'month'), quarter: t('3 חודשים', '3 months'), year: t('שנה', 'year'), all: t('כל התקופה', 'all time') })[p];
export const PeriodBar = ({ value, onChange }: { value: Period; onChange: (p: Period) => void }) => <Seg label={t('תקופה', 'Period')} value={value} onChange={onChange} options={[['week', t('שבוע', 'Week')], ['month', t('חודש', 'Month')], ['quarter', t('3 חוד׳', '3 mo')], ['year', t('שנה', 'Year')], ['all', t('הכול', 'All')]]} />;

export const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), d)}`;
export const trackName = (x: Track) => tl(x.ex.name);
export const TrackName = ({ x }: { x: Track }) => <><span className="b">{trackName(x)}</span>{x.machine && <span className="cap"> · <bdi>{x.machine}</bdi></span>}</>;
export const trackPath = (x: Track) => `/progress/exercise/${encodeURIComponent(x.ex.id)}${x.machineId ? `?m=${encodeURIComponent(x.machineId)}` : ''}`;
export const metricUnit = (x: Track) => (x.metric === 'e1rm' ? unitName() : x.metric === 'reps' ? t('חזרות', 'reps') : t('שנ׳', 'sec'));
export const metricVal = (x: Track, y: number) => (x.metric === 'e1rm' ? num(toUnit(y), 1) : x.metric === 'seconds' ? clock(y) : num(y, 1));
export const setLabel = (x: Pick<Track, 'load'>, s: { weight: number | null; reps: number }) => `${s.weight === null ? '?' : x.load === 'bodyweight' ? (s.weight ? `+${wNum(s.weight)}` : t('גוף', 'BW')) : wNum(s.weight)} × ${s.reps}`;

export const STATUS = () => ({ up: t('עולה', 'Improving'), flat: t('יציב', 'Steady'), down: t('יורד', 'Declining'), insufficient: t('מוקדם לומר', 'Too early') });
export function Change({ x, tr }: { x: Pick<Track, 'metric'>; tr: Trend }) {
  if (tr.status === 'insufficient') return <span className="pg-chg cap">{tr.n >= MIN_POINTS ? t(`${tr.days} מתוך ${MIN_DAYS} ימים`, `${tr.days} of ${MIN_DAYS} days`) : t(`${tr.n} מתוך ${MIN_POINTS}`, `${tr.n} of ${MIN_POINTS}`)}</span>; const I = tr.status === 'up' ? ArrowUpRight : tr.status === 'down' ? ArrowDownRight : ArrowRight;
  return <span className={`pg-chg${tr.status === 'up' ? ' good' : tr.status === 'down' ? ' warn' : ' sub'}`}><I size={15} aria-hidden /><span className="sr">{STATUS()[tr.status]} </span><Num>{signed(tr.change)}{x.metric === 'e1rm' ? '%' : ''}</Num></span>;
}

export function useGoalMarks(kind: 'training' | 'body'): MarkLine[] {
  const log = useAll('goalLog'); const lang = getLang();
  return useMemo(() => goalChanges(log ?? []).filter((g) => (kind === 'training' ? g.training : g.body)).map((g) => ({ date: g.date, label: kind === 'training' ? `${t('מטרה', 'goal')}: ${g.goals[0] ? tl(GOAL[g.goals[0]]) : '–'}` : `${t('מטרת תזונה', 'nutrition goal')}: ${tl(BODYGOAL[g.bodyGoal])}` })), [log, kind, lang]);
}
/** What is missing, how much there is, and where to add it. */
export const Missing = ({ children, to, action }: { children: ReactNode; to?: string; action?: string }) => <div className="card empty"><p>{children}</p>{to && <Link className="btn" to={to}>{action}</Link>}</div>;
export const Big = ({ v, unit, label }: { v: ReactNode; unit?: string; label: string }) => <div><span className="num"><bdi dir="ltr">{v}</bdi>{unit && <span className="cap"> {unit}</span>}</span><span className="cap">{label}</span></div>;
