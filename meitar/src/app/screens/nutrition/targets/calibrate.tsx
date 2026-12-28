import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { NutritionTarget, Profile } from '../../../../shared/model';
import { CALIBRATION, CHECKS, type Check, type Checks, type TargetProposal, calibrate } from '../../../../shared/engine/nutrition';
import { addDays, toDate } from '../../../../shared/engine/util';
import { all, getKv, range, setKv } from '../../../lib/db';
import { fmtDate, num, t, tl } from '../../../lib/i18n';
import { Num, Section, Seg, toast } from '../../../ui/kit';
import { answer } from './actions';
import { today } from './inputs';

const HOLD = 'calibrationHold'; interface Hold { until: string; check: Check; target: string }
/** Looks at weeks of data and, only after asking, offers one small step. Usable on any screen that knows the active target. */
export function Calibrate({ active, p, hide, edit }: { active: NutritionTarget & { id: string }; p: Profile; hide: boolean; edit?: () => void }) {
  const day = today(); const [a, setA] = useState<Partial<Checks>>({}); const [busy, setBusy] = useState(false);
  const d = useLiveQuery(async () => { const from = addDays(day, -CALIBRATION.windowDays); const [body, meals, marks, recs, hold] = await Promise.all([all('body'), range('meal', from, day), range('diaryDay', from, day), all('recommendation'), getKv<Hold | null>(HOLD)]); return { body, meals, marks, recs, hold: hold ?? null }; }, [day]);
  if (!d) return null; const title = t('בדיקת היעד', 'Target check'); const full = CHECKS.every((q) => a[q.key] !== undefined);
  const c = calibrate({ profile: p, current: active, body: d.body, meals: d.meals, marks: d.marks, today: day, checks: full ? (a as Checks) : null }); if (c.status === 'off') return null;
  const said = d.recs.filter((r) => r.kind === 'nutrition_target' && r.status === 'dismissed' && r.respondedAt).sort((x, y) => y.respondedAt! - x.respondedAt!)[0]; const quiet = said ? addDays(toDate(said.respondedAt!), CALIBRATION.holdDays) : ''; const held = d.hold && d.hold.target === `${active.id}:${active.from}` && d.hold.until > day ? d.hold : null;
  // The answer that settles it is saved before the screen says so: closing the app right after must not lose it.
  const finish = async (next: Partial<Checks>) => {
    const yes = CHECKS.find((q) => next[q.key]);
    if (yes && CHECKS.every((q) => next[q.key] !== undefined)) try { await setKv(HOLD, { until: addDays(day, CALIBRATION.holdDays), check: yes.key, target: `${active.id}:${active.from}` } satisfies Hold); } catch { toast(t('השמירה לא הצליחה. אפשר לנסות שוב.', 'Saving failed. Please try again.')); return; }
    setA(next);
  };
  const reply = async (x: TargetProposal, yes: boolean) => { setBusy(true); try { const undo = await answer(x, yes); toast(yes ? t('היעד עודכן', 'Target updated') : t('היעד נשאר', 'The target stays'), async () => { await undo(); }); } catch { toast(t('השמירה לא הצליחה. אפשר לנסות שוב.', 'Saving failed. Please try again.')); } finally { setBusy(false); } };
  if (c.status === 'ask' || c.status === 'propose' || c.status === 'hold') {
    if (quiet > day) return <Section title={title}><p className="card sub">{t(`היעד נשאר לפי הבחירה שלך. הבדיקה הבאה ב־${fmtDate(quiet)}.`, `The target stays, as you chose. The next check is on ${fmtDate(quiet)}.`)}</p></Section>;
    if (held) { const q = CHECKS.find((k) => k.key === held.check)!; return <Section title={title}><div className="card stack-s"><p>{tl(q.after)}</p><p className="cap">{t('היעד נשאר. בדיקה חוזרת', 'The target stays. Next check')} {fmtDate(held.until)}</p><div className="row wrap">{q.key === 'activity' && edit && <button className="btn small" onClick={edit}>{t('עדכון הפעילות', 'Update activity')}</button>}<button className="link" onClick={() => { setA({}); void setKv(HOLD, null); }}>{t('לענות מחדש', 'Answer again')}</button></div></div></Section>; }
  }
  return <Section title={title}>
    {c.status === 'collecting' && <div className="card stack"><p>{t('היעד נשאר כמו שהוא. כדי לבדוק אם הוא מדויק צריך כמה שבועות של נתונים.', 'The target stays as is. Checking it takes a few weeks of data.')}</p>{c.needs.map((n) => { const max = n.key === 'visual' || n.key === 'noise'; return <div key={n.key} className="tg-need"><div className="row between"><span className="sub">{tl(n.text)}</span><Num className="b">{max ? num(n.have, 2) : `${num(n.have)} / ${num(n.need)}`}{n.key === 'visual' && '%'}</Num></div>{!max && <div className="bar" aria-hidden><i style={{ width: `${Math.min(100, (n.have / n.need) * 100)}%` }} /></div>}</div>; })}<p className="cap">{t('יום שלא סומן כשלם לא נחשב כאפס, פשוט לא נספר.', 'A day not marked complete is not zero. It is simply left out.')}</p></div>}
    {c.status === 'keep' && <div className="card stack-s"><p className="b">{t('להשאיר את היעד', 'Keep the target')}</p><p className="sub">{hide ? t('לפי השבועות האחרונים אין סיבה לשנות.', 'The last few weeks give no reason to change.') : tl(c.text)}</p></div>}
    {c.status === 'hold' && <div className="card stack-s"><p>{tl(c.text)}</p>{c.until > day && <p className="cap">{t('בדיקה חוזרת', 'Next check')} {fmtDate(c.until)}</p>}</div>}
    {c.status === 'ask' && <div className="card stack"><p>{tl(c.text)}</p><div>{CHECKS.map((q) => <div key={q.key} className="tg-qa"><span>{tl(q.q)}</span><Seg label={tl(q.q)} value={a[q.key] === undefined ? null : a[q.key] ? 'y' : 'n'} onChange={(v) => void finish({ ...a, [q.key]: v === 'y' })} options={[['n', t('לא', 'No')], ['y', t('כן', 'Yes')]]} /></div>)}</div></div>}
    {c.status === 'propose' && <div className="card stack">{hide ? <p className="b">{t('שינוי קטן ביעד', 'A small change to the target')}</p> : <div className="tg-swap"><s className="num old" aria-label={t('היעד הנוכחי', 'Current target')}><bdi dir="ltr">{num(c.proposal.previous.macros.kcal)}</bdi></s><Num>{num(c.proposal.target.macros.kcal)}</Num><span className="sub">{t('קק״ל ליום', 'kcal a day')}</span></div>}
      <p className="sub">{hide ? t('הקצב בשבועות האחרונים שונה מהמתוכנן.', 'The pace of the last few weeks differs from plan.') : tl(c.text)}</p><p className="cap">{t('בדיקה חוזרת', 'Next check')} {fmtDate(c.proposal.target.reviewOn!)}</p>
      <button className="btn primary block" disabled={busy} onClick={() => void reply(c.proposal, true)}>{t('לאשר את השינוי', 'Accept the change')}</button><button className="btn block" disabled={busy} onClick={() => void reply(c.proposal, false)}>{t('להשאיר את היעד הנוכחי', 'Keep the current target')}</button></div>}
  </Section>;
}
