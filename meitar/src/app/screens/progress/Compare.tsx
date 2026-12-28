import { type ReactNode, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { mean, addDays, daysBetween } from '../../../shared/engine/util';
import { weightTrend } from '../../../shared/engine/nutrition';
import { recentSleep } from '../../../shared/engine/recovery';
import { useApp } from '../../lib/app';
import { all, range } from '../../lib/db';
import { clock, fmtDate, hm, num, t, unitName, toUnit } from '../../lib/i18n';
import { Field, Num, Page, Section, Seg } from '../../ui/kit';
import { Missing, TrackName, metricUnit, metricVal, signed, trackPath, useLog } from './data';
import { type Side, foodDays, shifts, side, wholeDays, withProtein } from './model';

type Pick = '4w' | '3m' | '1y' | 'custom'; const LEN = { '4w': 28, '3m': 91, '1y': 364 } as const;
export default function Compare() {
  const d = useLog(); const { prefs } = useApp(); const [k, setK] = useState<Pick>('4w'); const [c, setC] = useState({ a0: addDays(d.today, -55), a1: addDays(d.today, -28), b0: addDays(d.today, -27), b1: d.today });
  const r = k === 'custom' ? c : { a0: addDays(d.today, -2 * LEN[k] + 1), a1: addDays(d.today, -LEN[k]), b0: addDays(d.today, -LEN[k] + 1), b1: d.today }; const ok = r.a0 <= r.a1 && r.b0 <= r.b1; const { a0, a1, b0, b1 } = r;
  const { A, B, moved } = useMemo(() => { const A = side(d, a0, a1), B = side(d, b0, b1); return { A, B, moved: shifts(d, A, B) }; }, [d, a0, a1, b0, b1]);
  const o = useLiveQuery(async () => { const [body, marks] = await Promise.all([all('body'), all('diaryDay')]); const m = new Map(marks.map((x) => [x.date, x.complete])); const w = weightTrend(body);
    const one = async (x: { from: string; to: string }) => { const s = recentSleep(await range('sleep', x.from, x.to), x.to, daysBetween(x.from, x.to) + 1); const f = wholeDays(foodDays(await range('meal', x.from, x.to), m), d.today); const e = w.filter((q) => q.date >= x.from && q.date <= x.to); return { sleep: s, food: f, kg: e.at(-1)?.trend ?? null }; }; return { a: await one({ from: a0, to: a1 }), b: await one({ from: b0, to: b1 }) }; }, [a0, a1, b0, b1, d.today]);
  const diff = (a: number | null, b: number | null, f: (x: number) => string) => (a === null || b === null ? '–' : Math.abs(b - a) < 1e-9 ? '=' : `${b > a ? '+' : '−'}${f(Math.abs(b - a))}`);
  const row = (name: string, a: number | null, b: number | null, f: (x: number) => string, note?: ReactNode) => <tr key={name}><td>{name}{note && <span className="cap" style={{ display: 'block' }}>{note}</span>}</td><td><Num>{a === null ? '–' : f(a)}</Num></td><td><Num className="b">{b === null ? '–' : f(b)}</Num></td><td><Num>{diff(a, b, f)}</Num></td></tr>;
  const span = (s: Side) => <><Num>{fmtDate(s.from, { day: 'numeric', month: 'numeric' })}–</Num><br /><Num>{fmtDate(s.to, { day: 'numeric', month: 'numeric' })}</Num></>; const days = (x: string, y: string) => t(`${x} ו-${y} ימים מתועדים`, `${x} and ${y} logged days`); const avg = (l: number[]) => (l.length ? mean(l) : null);
  const inp = (key: keyof typeof c, label: string) => <Field label={label}><input type="date" value={c[key]} max={d.today} onChange={(e) => e.target.value && setC({ ...c, [key]: e.target.value })} /></Field>;
  return <Page title={t('השוואת תקופות', 'Compare periods')} back="/progress"><Seg label={t('אורך התקופה', 'Period length')} value={k} onChange={setK} options={[['4w', t('4 שבועות', '4 weeks')], ['3m', t('3 חודשים', '3 months')], ['1y', t('שנה', 'Year')], ['custom', t('לבחור', 'Custom')]]} />
    {k === 'custom' ? <div className="card stack pg-in"><h3 aria-level={2}>{t('תקופה ראשונה', 'First period')}</h3><div className="pg-two">{inp('a0', t('מ', 'From'))}{inp('a1', t('עד', 'To'))}</div><h3 aria-level={2}>{t('תקופה שנייה', 'Second period')}</h3><div className="pg-two">{inp('b0', t('מ', 'From'))}{inp('b1', t('עד', 'To'))}</div>{!ok && <p className="bad" role="alert">{t('תאריך הסיום קודם לתאריך ההתחלה.', 'An end date is before its start date.')}</p>}{ok && daysBetween(a0, a1) !== daysBetween(b0, b1) && <p className="cap">{t('האורכים שונים, לכן כדאי להשוות ממוצעים ולא סכומים.', 'The lengths differ, so compare averages rather than totals.')}</p>}</div> : <p className="sub" style={{ paddingInline: 4 }}>{t('התקופה האחרונה מול זו שלפניה.', 'The latest period against the one before.')}</p>}
    {ok && (!A.workouts && !B.workouts ? <Missing>{t('אין אימונים בשתי התקופות.', 'No workouts in either period.')}</Missing> : <>
      <Section title={t('מה השתנה בהרגלים?', 'What changed in the routine?')}><div className="card scroll-x"><table className="tbl pg-cmp"><thead><tr><th><span className="sr">{t('מדד', 'Measure')}</span></th><th>{span(A)}</th><th>{span(B)}</th><th>{t('שינוי', 'Change')}</th></tr></thead><tbody>
        {row(t('אימונים', 'Workouts'), A.workouts, B.workouts, (x) => num(x))}{row(t('אימונים בשבוע', 'Workouts a week'), A.perWeek, B.perWeek, (x) => num(x, 1))}{row(t('סטי עבודה', 'Work sets'), A.sets, B.sets, (x) => num(x))}{row(t('אורך אימון', 'Workout length'), A.minutes, B.minutes, (x) => num(x), t('דקות', 'minutes'))}{row(t('מנוחה', 'Rest'), A.rest, B.rest, clock)}{row(t('שיאים', 'Records'), A.records, B.records, (x) => num(x))}
        {o && prefs.modules.recovery && row(t('שינה', 'Sleep'), o.a.sleep.avg, o.b.sleep.avg, hm, days(String(o.a.sleep.n), String(o.b.sleep.n)))}
        {o && prefs.modules.nutrition && <>{!prefs.hideCalories && row(t('קק״ל ביום', 'kcal a day'), avg(o.a.food.map((x) => x.kcal)), avg(o.b.food.map((x) => x.kcal)), (x) => num(x), days(String(o.a.food.length), String(o.b.food.length)))}{row(t('חלבון ביום (ג׳)', 'Protein a day (g)'), avg(withProtein(o.a.food).map((x) => x.protein)), avg(withProtein(o.b.food).map((x) => x.protein)), (x) => num(x))}</>}
        {o && row(`${t('משקל', 'Weight')} (${unitName()})`, o.a.kg, o.b.kg, (x) => num(toUnit(x), 1), t('מגמה בסוף התקופה', 'trend at the end'))}
      </tbody></table></div></Section>
      <Section title={t('מה השתנה בכוח?', 'What changed in strength?')}>{moved.length ? <><p className="sub" style={{ paddingInline: 4 }}>{t('הרמה האופיינית בכל תקופה, באותה מכונה. שינוי של אחוז או שניים הוא לרוב תנודה.', 'Typical level in each period, on the same machine. A change of a percent or two is usually wobble.')}</p><div className="list">{moved.map((s) => <Link key={s.track.key} to={trackPath(s.track)}><span className="grow"><TrackName x={s.track} /><span className="cap" style={{ display: 'block' }}>{s.track.metric === 'e1rm' && `${t('1RM משוער', 'est. 1RM')} `}<Num>{metricVal(s.track, s.a)} → {metricVal(s.track, s.b)}</Num> {metricUnit(s.track)}</span></span><Num className={`b${s.change > 2 ? ' acc' : ''}`}>{signed(s.change)}{s.track.metric === 'e1rm' ? '%' : ''}</Num></Link>)}</div></> : <Missing>{t('צריך לפחות שני אימונים של אותו תרגיל בכל תקופה.', 'It takes at least two sessions of the same exercise in each period.')}</Missing>}</Section></>)}
  </Page>;
}
