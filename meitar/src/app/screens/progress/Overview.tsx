import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { CalendarRange, Camera, GitCompareArrows, History as HistoryIcon, Lightbulb, type LucideIcon, Moon, Scale, Sparkles, Timer, UtensilsCrossed } from 'lucide-react';
import { weekStart } from '../../../shared/engine/util';
import { useApp } from '../../lib/app';
import { t } from '../../lib/i18n';
import { Forward, Num, Page, Section } from '../../ui/kit';
import { Spark } from './charts';
import { Change, PeriodBar, STATUS, TrackName, trackPath, useLog, usePeriod } from './data';
import { type Data, type Period, type Track, type Trend, periodStart, trendOf, trendStart } from './model';
import { VolumeGlance } from './Volume';

export interface Judged { x: Track; tr: Trend }
/** Exercises trained in the period, each with its trend. */
export function judge(d: Data, p: Period): Record<Trend['status'], Judged[]> {
  const from = periodStart(p, d.today, d.first), ts = trendStart(p, d.today, d.first); const out: Record<Trend['status'], Judged[]> = { up: [], flat: [], down: [], insufficient: [] };
  for (const x of d.tracks) if (x.last >= from) { const tr = trendOf(x, ts); out[tr.status].push({ x, tr }); }
  const size = (j: Judged) => Math.abs(j.tr.change); for (const k of ['up', 'down'] as const) out[k].sort((a, b) => size(b) - size(a)); return out;
}
export function Tally({ j }: { j: ReturnType<typeof judge> }) {
  const S = STATUS(); const k = (['up', 'flat', 'down'] as const).filter((x) => j[x].length); if (!k.length) return null;
  return <div className="stack-s"><div className="pg-tally" aria-hidden>{k.map((x) => <i key={x} className={x} style={{ flex: j[x].length }} />)}</div><div className="row wrap sub" style={{ gap: '2px 16px' }}>{(['up', 'flat', 'down'] as const).map((x) => <span key={x}><Num className="b">{j[x].length}</Num> {S[x]}</span>)}</div></div>;
}
export const TrackRow = ({ x, tr, from }: Judged & { from: string }) => <Link to={trackPath(x)}><span className="grow"><TrackName x={x} /></span><Spark ys={x.pts.filter((p) => p.date >= from).map((p) => p.y)} hue={tr.status === 'down' ? 'var(--s2)' : 'var(--s1)'} /><Change x={x} tr={tr} /></Link>;

export default function Overview() {
  const d = useLog(); const { prefs, profile } = useApp(); const nav = useNavigate(); const [p, setP] = usePeriod(); const j = useMemo(() => judge(d, p), [d, p]); const from = trendStart(p, d.today, d.first);
  const week = weekStart(d.today); const done = d.sessions.filter((s) => s.date >= week).length, best = d.events.filter((e) => e.date >= week).length;
  const head = <Link to="/history" className="icon-btn tint" aria-label={t('היסטוריית אימונים', 'Workout history')}><HistoryIcon size={21} /></Link>;
  const row = (to: string, I: LucideIcon, label: string, hint: string) => <Link to={to} key={to}><I size={20} className="acc" aria-hidden /><span className="grow"><span className="b">{label}</span><span className="cap" style={{ display: 'block' }}>{hint}</span></span><Forward /></Link>;
  const more = <Section title={prefs.modules.training === false ? t('מה לבדוק', 'What to look at') : t('עוד שאלות', 'More questions')}><div className="list">
    {prefs.modules.training !== false && d.sessions.length > 0 && <>{row('/progress/consistency', CalendarRange, t('האם יש רצף?', 'Am I keeping it up?'), t('אימונים בשבוע ותדירות לכל שריר', 'Workouts a week and frequency per muscle'))}{row('/progress/rest', Timer, t('האם המנוחות מספיקות?', 'Am I resting enough?'), t('כמה נחים ומה קורה בסט הבא', 'How long, and what it does to the next set'))}{row('/progress/compare', GitCompareArrows, t('מה השתנה בין שתי תקופות?', 'What changed between two periods?'), t('עומס, הרגלים וכוח זה מול זה', 'Workload, habits and strength side by side'))}</>}
    {row('/progress/body', Scale, t('לאן הולך המשקל?', 'Where is my weight heading?'), t('משקל, אחוז שומן והיקפים', 'Weight, body fat and girths'))}
    {row('/progress/photos', Camera, t('מה רואים בתמונות?', 'What do photos show?'), t('נשמרות במכשיר בלבד', 'Kept on this device only'))}
    {prefs.modules.nutrition && row('/progress/nutrition', UtensilsCrossed, t('האם האכילה קרובה ליעד?', 'Is my eating close to target?'), t('ימים מתועדים בלבד', 'Logged days only'))}
    {prefs.modules.recovery && row('/recovery', Moon, t('איך השינה וההתאוששות?', 'How are sleep and recovery?'), t('מגמות מול ביצועים', 'Trends against performance'))}
    {d.sessions.length > 0 && row('/progress/learned', Lightbulb, t('מה למדנו עליי?', 'What has the log taught us?'), t('ומה עוד חסר כדי לדעת', 'And what is still missing'))}
    {row('/recommendations', Sparkles, t('הצעות ותוצאות', 'Suggestions and outcomes'), t('מה הוצע, מה אושר ומה קרה', 'What was offered, accepted, and what happened'))}
  </div></Section>;
  if (prefs.modules.training === false) return <Page title={t('התקדמות', 'Progress')} action={d.sessions.length ? head : undefined}>{more}</Page>;
  if (!d.sessions.length) return <Page title={t('התקדמות', 'Progress')} action={head}><section className="card empty"><p className="pg-big">{t('כאן יופיעו המגמות', 'Your trends will live here')}</p><p className="sub">{t('אחרי האימון הראשון יהיה קו בסיס. אחרי ארבעה אימונים של אותו תרגיל אפשר לראות מגמה.', 'The first workout sets a baseline. Four sessions of the same exercise are enough to see a trend.')}</p><button className="btn primary" onClick={() => nav('/')}>{t('לאימון הראשון', 'To the first workout')}</button></section>{more}</Page>;
  const top = [...j.down, ...j.up, ...j.flat].slice(0, 5); const count = j.up.length + j.flat.length + j.down.length;
  const verdict = !count ? t('עוד מוקדם לדבר על מגמה', 'Too early for a trend') : j.down.length > j.up.length ? t('יותר תרגילים יורדים מעולים', 'More exercises are declining than improving') : j.up.length > count / 2 ? t('רוב התרגילים עולים', 'Most exercises are improving') : j.up.length ? t('חלק עולים, חלק יציבים', 'Some improving, some steady') : t('הרמה יציבה', 'Your level is steady');
  return <Page title={t('התקדמות', 'Progress')} action={head}>
    <Link to="/progress/week" className="card row between" style={{ color: 'inherit' }}><span className="grow"><span className="b">{t('הסיכום השבועי', 'Weekly summary')}</span><span className="sub" style={{ display: 'block' }}><Num>{done}{profile ? ` / ${profile.daysPerWeek}` : ''}</Num> {t('אימונים', 'workouts')}{best > 0 && <> · <Num>{best}</Num> {best === 1 ? t('שיא', 'record') : t('שיאים', 'records')}</>}</span></span><Forward /></Link>
    <PeriodBar value={p} onChange={setP} />
    <Section title={t('האם אני מתחזק?', 'Am I getting stronger?')}><div className="card stack"><p className="pg-big">{verdict}</p><Tally j={j} />{!count && <p className="sub">{t('צריך ארבעה אימונים של אותו תרגיל באותה מכונה, לאורך שבועיים לפחות.', 'It takes four sessions of the same exercise on the same machine, over two weeks or more.')}</p>}</div>
      {top.length > 0 && <div className="list">{top.map((q) => <TrackRow key={q.x.key} {...q} from={from} />)}</div>}
      <Link className="link" style={{ paddingInline: 4 }} to="/progress/strength">{t('כל התרגילים והשיאים', 'All exercises and records')} <Forward /></Link></Section>
    <VolumeGlance period={p} />
    {more}
  </Page>;
}
