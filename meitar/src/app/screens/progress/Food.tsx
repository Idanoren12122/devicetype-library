import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { activeTarget } from '../../../shared/engine/nutrition';
import { daysBetween, mean, toDate } from '../../../shared/engine/util';
import { weekly } from '../../../shared/engine/recovery';
import { useApp } from '../../lib/app';
import { all } from '../../lib/db';
import { num, t } from '../../lib/i18n';
import { Num, Page, Section } from '../../ui/kit';
import { type Pt, TimeChart } from './charts';
import { Big, Missing, PeriodBar, useGoalMarks, usePeriod } from './data';
import { foodDays, periodStart, targetOn, wholeDays, withProtein } from './model';

export default function Food() {
  const { prefs, profile } = useApp(); const [p, setP] = usePeriod(); const marks = useGoalMarks('body'); const today = toDate(Date.now()); const raw = useLiveQuery(async () => { const [meals, m, targets] = await Promise.all([all('meal'), all('diaryDay'), all('nutritionTarget')]); return { days: foodDays(meals, new Map(m.map((x) => [x.date, x.complete]))), targets: targets.sort((a, b) => a.from.localeCompare(b.from)) }; });
  const v = useMemo(() => {
    if (!raw) return null; const first = raw.days[0]?.date ?? today; const s = periodStart(p, today, first), from = s < first ? first : s; const days = raw.days.filter((x) => x.date >= from && x.date <= today); const whole = wholeDays(days, today); const byWeek = daysBetween(from, today) > 100;
    // Partial days are shown hollow and stay out of every average.
    const pts = (k: 'kcal' | 'protein'): Pt[] => (byWeek ? weekly(k === 'protein' ? withProtein(whole) : whole, (x) => x[k], from, today).map((w) => ({ date: w.date, y: w.y })) : days.map((x) => ({ date: x.date, y: x[k], hollow: !whole.includes(x) || (k === 'protein' && x.vague) })));
    return { from, days, whole, byWeek, pts, total: daysBetween(from, today) + 1, unmarked: whole.filter((x) => x.complete === null).length };
  }, [raw, p, today]);
  if (!raw || !v) return <Page title={t('מגמות תזונה', 'Nutrition trends')} back><p className="sub" role="status">{t('טוען…', 'Loading…')}</p></Page>;
  const target = activeTarget(raw.targets, profile, today); const on = (d: string) => (d >= today ? target : targetOn(raw.targets, d)); const chart = (k: 'kcal' | 'protein', q: string, unit: string) => {
    const whole = k === 'protein' ? withProtein(v.whole) : v.whole; const aimed = whole.filter((x) => on(x.date)?.macros[k]); const vals = whole.map((x) => x[k]); const avg = vals.length ? mean(vals) : null; const goal = target?.macros[k] ?? null; const near = aimed.filter((x) => { const g = on(x.date)!.macros[k]; return k === 'protein' ? x.protein >= g * 0.9 : Math.abs(x.kcal - g) <= g * 0.1; }).length;
    const text = avg === null ? t('אין עדיין ימים מלאים בתקופה', 'No whole days in this period yet') : goal && !aimed.length ? t('היעד חדש, ועוד אין יום מלא איתו', 'The target is new, with no whole day under it yet') : goal ? (k === 'protein' ? t(`${near} מתוך ${aimed.length} ימים הגיעו ליעד`, `${near} of ${aimed.length} days reached the target`) : t(`${near} מתוך ${aimed.length} ימים היו קרובים ליעד`, `${near} of ${aimed.length} days were close to target`)) : t('אין יעד, זה סיכום בלבד', 'No target set, this is a summary only');
    return <Section title={q}><div className="card stack"><p className="pg-big">{text}</p><div className="pg-stats"><Big v={avg === null ? '–' : num(avg)} unit={unit} label={whole.length < v.whole.length ? t(`ממוצע מ-${whole.length} ימים שכל החלבון בהם ידוע`, `average of ${whole.length} days with all protein known`) : t('ממוצע ליום מתועד', 'average per logged day')} />{goal !== null && <Big v={num(goal)} unit={unit} label={t('היעד הנוכחי', 'current target')} />}</div>
      <TimeChart from={v.from} to={today} unit={unit} dec={0} maxGap={v.byWeek ? 7 : 1} marks={marks} hollowName={t('יום חלקי', 'partial day')} summary={`${q} ${text}`} series={[{ name: v.byWeek ? t('ממוצע שבועי', 'Weekly average') : t('נאכל', 'Eaten'), pts: v.pts(k) }, ...(raw.targets.length ? [{ name: t('יעד', 'Target'), style: 'step' as const, pts: [...raw.targets.filter((x) => x.from <= today).map((x) => ({ date: x.from, y: x.macros[k] as number | null })), ...(target ? [] : [{ date: today, y: null }])] }] : [])]} /></div></Section>;
  };
  return <Page title={t('מגמות תזונה', 'Nutrition trends')} back><PeriodBar value={p} onChange={setP} />
    {!v.days.length ? <Missing to="/nutrition" action={t('ליומן התזונה', 'Open the food diary')}>{t('אין ארוחות מתועדות בתקופה הזאת.', 'No meals logged in this period.')}</Missing> : <>
      <p className="sub" style={{ paddingInline: 4 }}>{t('מבוסס על', 'Based on')} <Num>{v.whole.length}</Num> {t('ימים מתוך', 'days out of')} <Num>{v.total}</Num>. {t('יום בלי תיעוד הוא חור בגרף, לא אפס. יום חלקי מסומן בעיגול ריק ולא נכנס לממוצע.', 'A day with no log is a hole, not a zero. A partial day is hollow and left out of the average.')}{v.unmarked > 0 && ` ${t(`${v.unmarked} ימים לא סומנו כשלמים או כחלקיים, ונספרו כמו שהם.`, `${v.unmarked} days weren’t marked whole or partial and count as they are.`)}`}</p>
      {!prefs.hideCalories && chart('kcal', t('האם האכילה קרובה ליעד?', 'Is my eating close to target?'), t('קק״ל', 'kcal'))}{chart('protein', t('האם יש מספיק חלבון?', 'Am I getting enough protein?'), t('ג׳', 'g'))}
      {v.whole.length < 7 && <p className="note">{t(`${v.whole.length} ימים מלאים זה מעט. לא כדאי לשנות יעד על סמך זה.`, `${v.whole.length} whole days is very little. Don’t change a target based on it.`)}</p>}</>}
  </Page>;
}
