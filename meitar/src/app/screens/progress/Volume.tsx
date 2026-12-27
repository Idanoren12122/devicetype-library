import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { Muscle } from '../../../shared/model';
import { prescribe } from '../../../shared/engine/defaults';
import { REFS } from '../../../shared/content/refs';
import { useApp } from '../../lib/app';
import { fmtDate, num, t, tl } from '../../lib/i18n';
import { MUSCLE } from '../../lib/names';
import { useLiveQuery } from 'dexie-react-hooks';
import { activeProgram } from '../../lib/training';
import { BodyMap } from '../../ui/charts';
import { Forward, Num, Page, Section, Sheet } from '../../ui/kit';
import { SourceList } from '../Recommendations';
import { type Bar, Bars } from './charts';
import { PeriodBar, periodName, useGoalMarks, useLog, usePeriod } from './data';
import { type Data, type Period, type VolumeRow, averageVolume, frequency } from './model';

type Row = VolumeRow & { lo: number; hi: number; state: 'low' | 'in' | 'high' | 'none' };
function useVolume(d: Data, p: Period) {
  const { profile, ex } = useApp(); const planned = useLiveQuery(async () => (await activeProgram())?.days.flatMap((x) => x.items.map((i) => i.exerciseId)) ?? []);
  return useMemo(() => {
    const v = averageVolume(d, p); const want = new Set<Muscle>([...(profile?.priorityMuscles ?? []), ...(planned ?? []).flatMap((id) => { const e = ex(id); return e && e.pattern !== 'mobility' ? e.primary : []; })]);
    const rows: Row[] = v.rows.map((r) => { const [lo, hi] = profile ? prescribe(profile, { primary: [r.muscle], compound: true }, '').weekly : [4, 10]; return { ...r, lo, hi, state: r.total === 0 ? 'none' : r.total < lo ? 'low' : r.total > hi ? 'high' : 'in' }; });
    const shown = rows.filter((r) => r.total > 0 || want.has(r.muscle)).sort((a, b) => Number(want.has(b.muscle)) - Number(want.has(a.muscle)) || a.total / a.lo - b.total / b.lo);
    return { ...v, shown, rest: rows.filter((r) => r.total === 0 && !want.has(r.muscle)), level: Object.fromEntries(rows.map((r) => [r.muscle, r.total / r.hi])) as Partial<Record<Muscle, number>>, want, low: shown.filter((r) => want.has(r.muscle) && (r.state === 'low' || r.state === 'none')), high: shown.filter((r) => r.state === 'high') };
  }, [d, p, profile, ex, planned]);
}
const names = (l: Row[]) => l.slice(0, 4).map((r) => tl(MUSCLE[r.muscle])).join(', ') + (l.length > 4 ? t(` ועוד ${l.length - 4}`, ` and ${l.length - 4} more`) : '');
const verdict = (v: ReturnType<typeof useVolume>) => (v.low.length ? t(`מתחת לטווח: ${names(v.low)}`, `Below range: ${names(v.low)}`) : v.high.length ? t(`מעל הטווח: ${names(v.high)}`, `Above range: ${names(v.high)}`) : t('כל השרירים שבתוכנית בטווח', 'Every muscle in the program is in range'));
const scope = (v: { weeks: number; partial: boolean }) => (v.partial ? t('השבוע, עד עכשיו', 'This week so far') : t(`ממוצע שבועי, ${v.weeks} שבועות מלאים`, `Weekly average, ${v.weeks} full weeks`));

export function VolumeGlance({ period }: { period: Period }) {
  const d = useLog(); const v = useVolume(d, period);
  return <Section title={t('האם כל שריר מקבל מספיק?', 'Is every muscle getting enough?')}><Link to="/progress/volume" className="card stack" style={{ color: 'inherit' }}><div className="row between"><div className="grow"><p className="b">{verdict(v)}</p><p className="cap">{scope(v)}</p></div><Forward /></div><BodyMap level={v.level} label={t(`מפת עומס לשרירים. ${verdict(v)}`, `Muscle load map. ${verdict(v)}`)} /></Link></Section>;
}
const Legend = () => <div className="pg-legend cap"><span><i className="pg-key dir" />{t('ישיר', 'direct')}</span><span><i className="pg-key ind" />{t('עקיף, נספר חצי', 'indirect, counted as half')}</span><span><i className="pg-key band" />{t('הטווח המומלץ', 'suggested range')}</span></div>;

export default function Volume() {
  const d = useLog(); const { ex, profile } = useApp(); const [p, setP] = usePeriod(); const v = useVolume(d, p); const [open, setOpen] = useState<Row | null>(null); const [why, setWhy] = useState(false); const marks = useGoalMarks('training');
  const from = v.partial ? d.weeks.at(-1)!.week : d.weeks.at(-1 - v.weeks)!.week; const freq = useMemo(() => frequency(d, ex, from, v.weeks), [d, ex, from, v.weeks]); const max = Math.max(...v.shown.map((r) => Math.max(r.hi * 1.15, r.total)), 1); const pc = (x: number) => `${Math.min(100, (x / max) * 100)}%`;
  const state = { low: t('מתחת לטווח', 'below range'), in: t('בטווח', 'in range'), high: t('מעל הטווח', 'above range'), none: t('לא אומן', 'not trained') };
  const bars = useMemo<Bar[]>(() => { if (!open) return []; const l = d.weeks.slice(-26); return l.map((w, i) => { const x = w.volume[open.muscle]; return { date: w.week, label: t(`שבוע ${fmtDate(w.week)}`, `Week of ${fmtDate(w.week)}`), short: fmtDate(w.week, { day: 'numeric', month: 'numeric' }), parts: [x.direct, x.indirect / 2], note: i === l.length - 1 ? t('עד עכשיו', 'so far') : undefined }; }); }, [open, d]);
  const from2 = useMemo(() => { if (!open) return []; const c = new Map<string, { direct: number; indirect: number }>(); for (const s of d.sets) { if (d.byId.get(s.sessionId)!.date < from) continue; const e = ex(s.exerciseId); if (!e) continue; const dir = e.primary.includes(open.muscle), ind = e.secondary.includes(open.muscle); if (!dir && !ind) continue; const o = c.get(s.exerciseId) ?? { direct: 0, indirect: 0 }; o[dir ? 'direct' : 'indirect'] += s.side === 'both' ? 1 : 0.5; c.set(s.exerciseId, o); } return [...c].sort((a, b) => b[1].direct * 2 + b[1].indirect - a[1].direct * 2 - a[1].indirect); }, [open, d, ex, from]);
  return <Page title={t('נפח לפי שריר', 'Volume by muscle')} back="/progress"><PeriodBar value={p} onChange={setP} />
    <div className="card stack"><div><p className="pg-big">{verdict(v)}</p><p className="sub">{scope(v)}{v.partial && p !== 'week' && ` · ${t('אין עדיין שבוע מלא', 'no full week yet')}`}</p></div><BodyMap level={v.level} label={t('מפת עומס לשרירים', 'Muscle load map')} /></div>
    <Section title={t('סטים בשבוע', 'Sets per week')} action={<button className="link" onClick={() => setWhy(true)}>{t('מאיפה הטווח?', 'Why this range?')}</button>}><Legend />
      <div className="list">{v.shown.map((r) => <button key={r.muscle} onClick={() => setOpen(r)}><span className="pg-vol"><span className="row between"><span className="b">{tl(MUSCLE[r.muscle])}</span><span className={`cap${r.state === 'low' || r.state === 'none' ? ' warn' : ''}`}>{state[r.state]}</span></span>
        <span className="pg-track" aria-hidden><span className="band" style={{ insetInlineStart: pc(r.lo), width: `calc(${pc(r.hi)} - ${pc(r.lo)})` }} /><span className="dir" style={{ insetInlineStart: 0, width: pc(r.direct) }} /><span className="ind" style={{ insetInlineStart: `calc(${pc(r.direct)} + 2px)`, width: pc(r.indirect / 2) }} /></span>
        <span className="cap">{t('ישיר', 'direct')} <Num className="b">{num(r.direct, 1)}</Num> · {t('עקיף', 'indirect')} <Num className="b">{num(r.indirect, 1)}</Num> · {t('טווח', 'range')} <Num>{r.lo}–{r.hi}</Num>{freq.get(r.muscle) ? <> · <Num>{num(freq.get(r.muscle)!, 1)}×</Num> {t('בשבוע', 'a week')}</> : null}</span></span></button>)}</div>
      {v.rest.length > 0 && <p className="cap" style={{ paddingInline: 4 }}>{t('בלי עבודה ומחוץ לתוכנית', 'No work, and not in the program')}: {v.rest.map((r) => tl(MUSCLE[r.muscle])).join(', ')}</p>}</Section>
    <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? tl(MUSCLE[open.muscle]) : ''}>{open && <><p className="sub">{scope(v)}: <Num>{num(open.total, 1)}</Num> {t('סטים, כשעקיף נספר חצי', 'sets, indirect counted as half')}</p><Bars bars={bars} names={[t('ישיר', 'Direct'), t('עקיף (חצי)', 'Indirect (half)')]} unit="" dec={1} band={[open.lo, open.hi]} marks={marks} summary={t('סטים שבועיים לשריר', 'Weekly sets for this muscle')} />
      {from2.length > 0 && <div className="stack-s"><h3>{t('מאיפה זה מגיע', 'Where it comes from')} <span className="cap">({periodName(p)})</span></h3><div className="list">{from2.slice(0, 8).map(([id, c]) => <Link key={id} to={`/progress/exercise/${id}`}><span className="grow">{tl(ex(id)!.name)}</span><span className="cap"><Num className="b">{num(c.direct || c.indirect, 1)}</Num> {c.direct ? t('ישיר', 'direct') : t('עקיף', 'indirect')}</span><Forward /></Link>)}</div></div>}</>}</Sheet>
    <Sheet open={why} onClose={() => setWhy(false)} title={t('מאיפה הטווח', 'Where the range comes from')}><p>{t('הטווח נקבע לפי המטרה והניסיון שלך. במחקרים, יותר סטים שבועיים מביאים בממוצע ליותר צמיחה, עם תוספת שהולכת וקטנה.', 'It follows your goal and experience. In studies, more weekly sets bring more growth on average, with shrinking returns.')}</p><p className="sub">{t('פחות מהטווח עדיין עובד, רק לאט יותר. זה ממוצע של קבוצות, לא מספר מדויק לאדם אחד.', 'Less than the range still works, only slower. It is a group average, not an exact number for one person.')}</p><p className="sub">{t('ישיר: השריר הוא היעד של התרגיל. עקיף: הוא עוזר, ולכן נספר חצי. זוג ימין ושמאל נספר כסט אחד, וחימום לא נספר.', 'Direct: the muscle is the exercise’s target. Indirect: it assists, so it counts as half. A left–right pair is one set, and warm-ups don’t count.')}</p>{profile?.principles.workSets && <p className="note">{t('בשיטה של מעט סטים קשים נפח נמוך הוא בחירה, לא טעות.', 'With a few-hard-sets approach, low volume is a choice, not a mistake.')}</p>}<SourceList ids={REFS.volume} /></Sheet>
  </Page>;
}
