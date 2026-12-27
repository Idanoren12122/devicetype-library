import { useMemo } from 'react';
import type { Muscle } from '../../../shared/model';
import { REFS } from '../../../shared/content/refs';
import { learnRest } from '../../../shared/engine/rest';
import { restInsight } from '../../../shared/engine/learning';
import { addDays, daysBetween, mean, median, weekStart } from '../../../shared/engine/util';
import { prescribe } from '../../../shared/engine/defaults';
import { useApp } from '../../lib/app';
import { clock, fmtDate, num, t, tl } from '../../lib/i18n';
import { MUSCLE } from '../../lib/names';
import { Num, Page, Section } from '../../ui/kit';
import { SourceList } from '../Recommendations';
import { type Bar, Bars, TimeChart } from './charts';
import { Big, Missing, PeriodBar, useGoalMarks, useLog, usePeriod } from './data';
import { type Data, averageVolume, frequency, periodStart } from './model';

/** Weeks for up to a year, months beyond that. */
export function workoutBars(d: Data, from: string): { bars: Bar[]; monthly: boolean } {
  const monthly = daysBetween(from, d.today) > 370; const by = new Map<string, number>(); const start = monthly ? `${from.slice(0, 7)}-01` : weekStart(from); const key = (x: string) => (monthly ? `${x.slice(0, 7)}-01` : weekStart(x)); for (const s of d.sessions) if (s.date >= start) by.set(key(s.date), (by.get(key(s.date)) ?? 0) + 1);
  const bars: Bar[] = []; for (let c = start; c <= d.today; c = monthly ? key(addDays(c, 32)) : addDays(c, 7)) bars.push({ date: c, label: monthly ? fmtDate(c, { month: 'long', year: 'numeric' }) : t(`שבוע ${fmtDate(c)}`, `Week of ${fmtDate(c)}`), short: monthly ? fmtDate(c, { month: 'short', year: '2-digit' }) : fmtDate(c, { day: 'numeric', month: 'numeric' }), parts: [by.get(c) ?? 0] });
  if (bars.length) bars.at(-1)!.note = t('עד עכשיו', 'so far'); return { bars, monthly };
}
export function Consistency() {
  const d = useLog(); const { ex, profile } = useApp(); const [p, setP] = usePeriod(); const marks = useGoalMarks('training'); const asked = periodStart(p, d.today, d.first); const from = asked < d.first ? d.first : asked; const goal = profile?.daysPerWeek ?? 3;
  const { bars, monthly } = useMemo(() => workoutBars(d, p === 'week' ? addDays(d.today, -27) : from), [d, p, from]); const wk = useMemo(() => workoutBars(d, from).bars, [d, from]);
  const full = monthly ? d.weeks.filter((w) => w.week >= weekStart(from)).slice(0, -1).map((w) => w.sessions) : wk.slice(0, -1).map((b) => b.parts[0] ?? 0); const avg = mean(full); const hit = full.filter((x) => x >= goal).length; let gap = 0; const inP = d.sessions.filter((s) => s.date >= from); inP.forEach((s, i) => { if (i) gap = Math.max(gap, daysBetween(inP[i - 1]!.date, s.date)); }); if (inP.length) gap = Math.max(gap, daysBetween(inP.at(-1)!.date, d.today));
  const mins = inP.filter((s) => s.endedAt).map((s) => (s.endedAt! - s.startedAt) / 60000).filter((m) => m > 0 && m < 480);
  const v = averageVolume(d, p); const fq = useMemo(() => [...frequency(d, ex, v.partial ? d.weeks.at(-1)!.week : d.weeks.at(-1 - v.weeks)!.week, v.weeks)].sort((a, b) => b[1] - a[1]) as [Muscle, number][], [d, ex, v.partial, v.weeks]);
  const text = !full.length ? t('עוד אין שבוע מלא', 'No full week yet') : hit === full.length ? t('כל שבוע הגיע ליעד', 'Every week reached the goal') : t(`${hit} מתוך ${full.length} שבועות הגיעו ליעד`, `${hit} of ${full.length} weeks reached the goal`);
  if (!d.sessions.length) return <Page title={t('רצף ותדירות', 'Consistency')} back="/progress"><Missing to="/" action={t('למסך היום', 'Go to Today')}>{t('אחרי האימון הראשון יופיע כאן כמה פעמים בשבוע מתאמנים, וכל כמה זמן כל שריר עובד.', 'After the first workout you’ll see how often you train and how often each muscle works.')}</Missing></Page>;
  return <Page title={t('רצף ותדירות', 'Consistency')} back="/progress"><PeriodBar value={p} onChange={setP} />
    <Section title={t('האם יש רצף?', 'Am I keeping it up?')}><div className="card stack"><p className="pg-big">{text}</p>{full.length > 0 && hit / full.length < 0.5 && <p className="sub">{t('אם זה חוזר, אולי תוכנית עם פחות ימים תתאים יותר לשגרה. אפשר לשנות בהגדרות.', 'If that keeps happening, a program with fewer days may fit your routine better. Change it in Settings.')}</p>}
      <Bars bars={bars} names={[t('אימונים', 'Workouts')]} unit={t('אימונים', 'workouts')} target={monthly ? undefined : { y: goal, label: t(`היעד: ${goal} בשבוע`, `Goal: ${goal} a week`) }} marks={marks} summary={text} />
      <div className="pg-stats"><Big v={full.length ? num(avg, 1) : '–'} label={t('אימונים בשבוע', 'workouts a week')} /><Big v={mins.length ? num(median(mins)) : '–'} unit={t('דק׳', 'min')} label={t('אורך אופייני', 'typical length')} /><Big v={gap || '–'} unit={t('ימים', 'days')} label={t('ההפסקה הארוכה', 'longest gap')} /></div></div></Section>
    <Section title={t('כמה פעמים בשבוע כל שריר?', 'How often is each muscle trained?')}>{fq.length ? <><p className="sub" style={{ paddingInline: 4 }}>{t('עבודה ישירה בלבד. בנפח שבועי זהה, חלוקה לפעם או לפעמיים משנה מעט.', 'Direct work only. With the same weekly volume, splitting it over one day or two changes little.')}</p><div className="card"><table className="tbl"><tbody>{fq.map(([m, n]) => <tr key={m}><td>{tl(MUSCLE[m])}</td><td style={{ textAlign: 'end' }}><Num className="b">{num(n, 1)}×</Num></td></tr>)}</tbody></table></div><details style={{ paddingInline: 4 }}><summary className="link">{t('מקורות', 'Sources')}</summary><SourceList ids={REFS.frequency} /></details></> : <Missing>{t('אין עבודה ישירה בתקופה הזאת.', 'No direct work in this period.')}</Missing>}</Section>
  </Page>;
}

export function Rests() {
  const d = useLog(); const { profile, ex } = useApp(); const [p, setP] = usePeriod(); const from = periodStart(p, d.today, d.first); const r = useMemo(() => d.rests.filter((x) => x.date >= from), [d, from]);
  const learned = useMemo(() => { const l = learnRest(d.sets); return { l, i: restInsight(l) }; }, [d]); const pr = profile ? prescribe(profile, { primary: ['chest'], compound: true }, '') : null;
  const daily = useMemo(() => [true, false].map((c) => { const by = new Map<string, number[]>(); for (const x of r) if (x.compound === c) { const l = by.get(x.date); if (l) l.push(x.sec); else by.set(x.date, [x.sec]); } const long = by.size > 60; if (!long) return [...by].map(([date, l]) => ({ date, y: median(l) })).sort((a, b) => a.date.localeCompare(b.date)); const w = new Map<string, number[]>(); for (const [k, l] of by) { const z = weekStart(k); w.set(z, [...(w.get(z) ?? []), ...l]); } return [...w].map(([date, l]) => ({ date, y: median(l) })).sort((a, b) => a.date.localeCompare(b.date)); }), [r]);
  const med = (c: boolean) => { const l = r.filter((x) => x.compound === c).map((x) => x.sec); return l.length >= 5 ? median(l) : null; }; const a = med(true), b = med(false); const rough = r.filter((x) => !x.measured).length;
  const short = pr && ((a !== null && a < pr.restCompound * 0.75) || (b !== null && b < pr.restIsolation * 0.75)); const per = useMemo(() => { const by = new Map<string, number[]>(); for (const x of r) { const l = by.get(x.exerciseId); if (l) l.push(x.sec); else by.set(x.exerciseId, [x.sec]); } return [...by].filter(([, l]) => l.length >= 4).map(([id, l]) => ({ id, m: median(l) })).sort((x, y) => x.m - y.m); }, [r]);
  const text = a === null && b === null ? t('אין מספיק זמני מנוחה', 'Not enough rest times yet') : short ? t('המנוחות קצרות מהמומלץ למטרה שלך', 'Rests are shorter than suggested for your goal') : t('המנוחות מתאימות למטרה שלך', 'Rests fit your goal');
  return <Page title={t('מנוחות', 'Rest')} back="/progress"><PeriodBar value={p} onChange={setP} />
    <Section title={t('האם המנוחות מספיקות?', 'Am I resting enough?')}>{r.length ? <div className="card stack"><p className="pg-big">{text}</p><div className="pg-stats"><Big v={a === null ? '–' : clock(a)} label={`${t('תרגילים מורכבים', 'Compound')}${pr ? ` · ${t('מומלץ', 'suggested')} ${clock(pr.restCompound)}` : ''}`} /><Big v={b === null ? '–' : clock(b)} label={`${t('תרגילי בידוד', 'Isolation')}${pr ? ` · ${t('מומלץ', 'suggested')} ${clock(pr.restIsolation)}` : ''}`} /></div>
      <TimeChart from={from} to={d.today} unit="" maxGap={21} fmt={(y) => clock(y * 60)} summary={text} zero series={[{ name: t('מורכבים', 'Compound'), pts: daily[0]!.map((x) => ({ date: x.date, y: x.y / 60, label: clock(x.y) })) }, { name: t('בידוד', 'Isolation'), pts: daily[1]!.map((x) => ({ date: x.date, y: x.y / 60, label: clock(x.y) })) }].filter((s) => s.pts.length)} /><p className="cap">{t('הציר בדקות.', 'Axis in minutes.')}{rough > 0 && ` ${t(`ב-${Math.round((rough / r.length) * 100)}% מהמנוחות תחילת הסט לא נמדדה, ולכן הזמן כולל גם את ביצוע הסט.`, `For ${Math.round((rough / r.length) * 100)}% of rests the start of the set wasn’t measured, so the time includes doing the set.`)}`}</p></div> : <Missing>{t('זמני מנוחה נשמרים כשרושמים סטים תוך כדי האימון.', 'Rest times are saved when sets are logged during the workout.')}</Missing>}</Section>
    <Section title={t('מה מנוחה ארוכה נותנת לי?', 'What does a longer rest buy me?')}><div className="card stack-s"><p>{tl(learned.i.text)}</p>{learned.i.ready && <p className="cap">{t('על פני כל התרגילים, רק סטים עוקבים באותו משקל.', 'Across all exercises, only consecutive sets at the same load.')}</p>}<details><summary className="link">{t('מה אומר המחקר', 'What research says')}</summary><SourceList ids={REFS.rest} /></details></div></Section>
    {per.length > 1 && <Section title={t('איפה נחים הכי מעט?', 'Where is rest the shortest?')}><div className="card"><table className="tbl"><tbody>{per.slice(0, 8).map((x) => <tr key={x.id}><td>{ex(x.id) ? tl(ex(x.id)!.name) : x.id}</td><td style={{ textAlign: 'end' }}><Num className="b">{clock(x.m)}</Num></td></tr>)}</tbody></table></div></Section>}
  </Page>;
}
