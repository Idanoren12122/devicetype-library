import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { type Insight, repZoneInsight, restInsight } from '../../../shared/engine/learning';
import { NEED, sleepVsPerformance } from '../../../shared/engine/recovery';
import { learnRest } from '../../../shared/engine/rest';
import { L } from '../../../shared/engine/util';
import { useApp } from '../../lib/app';
import { all } from '../../lib/db';
import { t, tl } from '../../lib/i18n';
import { Forward, Page, Section } from '../../ui/kit';
import { useLog } from './data';

export default function Learned() {
  const d = useLog(); const { prefs } = useApp(); const o = useLiveQuery(async () => ({ sleep: await all('sleep'), judged: (await all('recommendation')).filter((r) => r.outcome).sort((a, b) => b.outcome!.at - a.outcome!.at) }));
  const list = useMemo<Insight[]>(() => { const h = d.tracks.map((x) => x.hist); const out = [restInsight(learnRest(d.sets)), repZoneInsight(h)]; if (o && prefs.modules.recovery) { const s = sleepVsPerformance(h, o.sleep); out.unshift({ key: 'sleep', title: L('שינה וביצועים', 'Sleep and performance'), text: s.text, n: s.n, ready: s.status !== 'insufficient' }); } return out; }, [d, o, prefs.modules.recovery]);
  const ready = list.filter((i) => i.ready), wait = list.filter((i) => !i.ready); const Item = ({ i }: { i: Insight }) => <section className="card stack-s"><h3>{tl(i.title)}</h3><p>{tl(i.text)}</p></section>;
  return <Page title={t('מה למדנו מהיומן', 'What the log has taught us')} back="/progress">
    {ready.length > 0 && <Section title={t('מה כבר רואים', 'What already shows')}>{ready.map((i) => <Item key={i.key} i={i} />)}<p className="cap" style={{ paddingInline: 4 }}>{t('אלה קשרים שנמצאו ביומן שלך, לא הוכחה לסיבה. הם לא משנים כלום לבד.', 'These are links found in your own log, not proof of cause. They change nothing by themselves.')}</p></Section>}
    {o && o.judged.length > 0 && <Section title={t('מה עבד מההצעות', 'Which suggestions worked')}><div className="list">{o.judged.slice(0, 6).map((r) => <Link key={r.id} to="/recommendations"><span className="grow"><span className="b">{tl(r.title)}</span><span className="cap" style={{ display: 'block' }}>{tl(r.outcome!.note)}</span></span><Forward /></Link>)}</div></Section>}
    {wait.length > 0 && <Section title={t('מה עוד חסר', 'What is still missing')}>{wait.map((i) => <Item key={i.key} i={i} />)}{wait.some((i) => i.key === 'sleep') && <Link className="btn" to="/recovery">{t(`לתעד שינה (צריך ${NEED} לילות לפני אימון)`, `Log sleep (${NEED} nights before workouts needed)`)}</Link>}</Section>}
  </Page>;
}
