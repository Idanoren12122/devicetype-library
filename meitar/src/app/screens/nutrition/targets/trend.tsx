import { useState } from 'react';
import type { BodyMeasure, WithId } from '../../../../shared/model';
import { weightTrend } from '../../../../shared/engine/nutrition';
import { addDays } from '../../../../shared/engine/util';
import { fmtDate, fromUnit, t, toUnit, unitName, w, wNum } from '../../../lib/i18n';
import { LineChart } from '../../../ui/charts';
import { Field, NumInput, Num, Section, Sheet, toast } from '../../../ui/kit';
import { logWeight, today } from './inputs';

export function Trend({ body }: { body: WithId<BodyMeasure>[] }) {
  const [open, setOpen] = useState(false); const all = weightTrend(body.filter((b) => b.date <= today())); const pts = all.filter((p) => p.date >= addDays(today(), -90)); const last = all.at(-1); const y = (kg: number) => Math.round(toUnit(kg) * 10) / 10;
  return <Section title={t('משקל', 'Weight')} action={<button className="link" onClick={() => setOpen(true)}>{t('שקילה חדשה', 'New weigh-in')}</button>}>
    {pts.length >= 2 ? <div className="card stack"><div className="tg-hero" style={{ padding: 0 }}><span className="sub">{t('ממוצע נע', 'Moving average')}</span><span><Num className="tg-kcal">{wNum(Math.round(last!.trend * 10) / 10)}</Num> <span className="sub">{unitName()}</span></span></div>
      <LineChart unit={unitName()} series={[{ name: t('ממוצע נע', 'Average'), pts: pts.map((p) => ({ date: p.date, y: y(p.trend) })) }, { name: t('שקילות', 'Weigh-ins'), faint: true, pts: pts.map((p) => ({ date: p.date, y: y(p.raw) })) }]} summary={t(`משקל: הממוצע הוא ${w(Math.round(last!.trend * 10) / 10)}, מתוך ${pts.length} שקילות ב־90 יום`, `Weight: the average is ${w(Math.round(last!.trend * 10) / 10)}, from ${pts.length} weigh-ins over 90 days`)} />
      <p className="cap">{t('שקילה בודדת זזה בגלל נוזלים ואוכל. הקו הוא מה שחשוב.', 'A single weigh-in moves with fluids and food. The line is what matters.')}</p></div>
      : <p className="card sub">{last ? t(`שקילה אחת מ־${fmtDate(last.date)}. מהשקילה הבאה תופיע כאן מגמה.`, `One weigh-in, from ${fmtDate(last.date)}. The next one starts a trend here.`) : t('אין עדיין שקילות.', 'No weigh-ins yet.')}</p>}
    {open && <Weigh body={body} onClose={() => setOpen(false)} />}</Section>;
}
function Weigh({ body, onClose }: { body: WithId<BodyMeasure>[]; onClose: () => void }) {
  const [kg, setKg] = useState<number | null>(null); const [date, setDate] = useState(today()); const [err, setErr] = useState(false); const ok = kg !== null && !!date && date <= today();
  return <Sheet open onClose={onClose} title={t('שקילה חדשה', 'New weigh-in')}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) void logWeight(kg, date, body).then((undo) => { toast(t('השקילה נשמרה', 'Weigh-in saved'), undo); onClose(); }).catch(() => setErr(true)); }}>
    <div className="tg-two"><Field label={`${t('משקל', 'Weight')} (${unitName()})`}><NumInput decimal autoFocus value={kg === null ? null : y1(toUnit(kg))} min={toUnit(20)} max={toUnit(400)} onChange={(v) => setKg(v === null ? null : fromUnit(v))} /></Field><Field label={t('תאריך', 'Date')}><input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
    {err && <p className="note danger" role="alert">{t('השמירה לא הצליחה. אפשר לנסות שוב.', 'Saving failed. Please try again.')}</p>}<button className="btn primary block" disabled={!ok}>{t('שמירה', 'Save')}</button></form></Sheet>;
}
const y1 = (n: number) => Math.round(n * 10) / 10;
