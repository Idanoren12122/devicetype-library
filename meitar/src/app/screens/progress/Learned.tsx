import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { type Insight, type Lift, exerciseInsight, muscleInsight, programInsight, repZoneInsight, restInsight, volumeInsight } from '../../../shared/engine/learning';
import { current, fractional } from '../../../shared/engine/analytics';
import { MUSCLES, type Muscle } from '../../../shared/model';
import { MUSCLE_NAMES } from '../../../shared/content/muscles';
import { trendOf } from './model';
import { NEED, foodVsPerformance, sleepVsPerformance } from '../../../shared/engine/recovery';
import { learnRest } from '../../../shared/engine/rest';
import { mealTotal, sum } from '../../../shared/engine/nutrition';
import { L, addDays, toDate } from '../../../shared/engine/util';
import { useApp } from '../../lib/app';
import { all } from '../../lib/db';
import { t, tl } from '../../lib/i18n';
import { Forward, Page, Section } from '../../ui/kit';
import { useLog } from './data';

export default function Learned() {
  const d = useLog(); const { prefs } = useApp(); const o = useLiveQuery(async () => ({ sleep: await all('sleep'), full: (await all('diaryDay')).filter((x) => x.complete).map((x) => x.date), meals: await all('meal'), judged: (await all('recommendation')).filter((r) => r.outcome).sort((a, b) => b.outcome!.at - a.outcome!.at) }));
  const list = useMemo<Insight[]>(() => { const h = d.tracks.map((x) => x.hist); const lifts: Lift[] = d.tracks.filter((x) => current(d.tracks.filter((y) => y.ex.id === x.ex.id)) === x).map((x) => ({ name: x.ex.name, muscle: x.ex.primary[0]!, metric: x.metric === 'e1rm' ? 'e1rm' : 'reps', pts: x.pts, tr: trendOf(x) }));
    // What is said about "now" uses only exercises that are still being trained.
    const now = lifts.filter((x) => (x.pts.at(-1)?.date ?? '') >= addDays(toDate(Date.now()), -42));
    // The first day of each new program. An edit inside a program, or going back and forth between two, is not a new one.
    const seen = new Set<string>();
    const changes = d.sessions.filter((s) => s.programId).flatMap((s) => { const id = s.programId!; if (seen.has(id)) return []; seen.add(id); return seen.size > 1 ? [s.date] : []; });
    const out = [exerciseInsight(now), muscleInsight(now, MUSCLE_NAMES), volumeInsight(lifts, d.weeks.map((w) => ({ week: w.week, sets: Object.fromEntries(MUSCLES.map((m) => [m, fractional(w.volume[m])])) as Partial<Record<Muscle, number>> }))), programInsight(lifts, changes), restInsight(learnRest(d.sets)), repZoneInsight(h)]; if (o && prefs.modules.recovery) { const s = sleepVsPerformance(h, o.sleep); out.unshift({ key: 'sleep', title: L('שינה וביצועים', 'Sleep and performance'), text: s.text, n: s.n, ready: s.status !== 'insufficient' }); }
    if (o && prefs.modules.nutrition) { const by = new Map(o.full.map((x) => [x, sum(o.meals.filter((m) => m.date === x).map(mealTotal)).kcal])); const f = foodVsPerformance(h, by); out.push({ key: 'food', title: L('אכילה וביצועים', 'Food and performance'), text: f.text, n: f.n, ready: f.status !== 'insufficient' }); }
    return out; }, [d, o, prefs.modules.recovery, prefs.modules.nutrition]);
  const ready = list.filter((i) => i.ready), wait = list.filter((i) => !i.ready); const Item = ({ i }: { i: Insight }) => <section className="card stack-s"><h3>{tl(i.title)}</h3><p>{tl(i.text)}</p></section>;
  return <Page title={t('מה למדנו מהיומן', 'What the log has taught us')} back="/progress">
    {ready.length > 0 && <Section title={t('מה כבר רואים', 'What already shows')}>{ready.map((i) => <Item key={i.key} i={i} />)}<p className="cap" style={{ paddingInline: 4 }}>{t('אלה קשרים שנמצאו ביומן שלך, לא הוכחה לסיבה. הם לא משנים כלום לבד.', 'These are links found in your own log, not proof of cause. They change nothing by themselves.')}</p></Section>}
    {o && o.judged.length > 0 && <Section title={t('מה עבד מההצעות', 'Which suggestions worked')}><div className="list">{o.judged.slice(0, 6).map((r) => <Link key={r.id} to="/recommendations"><span className="grow"><span className="b">{tl(r.title)}</span><span className="cap" style={{ display: 'block' }}>{tl(r.outcome!.note)}</span></span><Forward /></Link>)}</div></Section>}
    {wait.length > 0 && <Section title={t('מה עוד חסר', 'What is still missing')}>{wait.map((i) => <Item key={i.key} i={i} />)}{wait.some((i) => i.key === 'sleep') && <Link className="btn" to="/recovery">{t(`לתעד שינה (צריך ${NEED} לילות לפני אימון)`, `Log sleep (${NEED} nights before workouts needed)`)}</Link>}</Section>}
  </Page>;
}
