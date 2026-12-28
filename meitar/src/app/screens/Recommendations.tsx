import { useState } from 'react';
import { Link } from 'react-router';
import type { NutritionTarget, Program, Recommendation, WithId } from '../../shared/model';
import { get, patch, put, remove, withoutId } from '../lib/db';
import { useAll, useApp } from '../lib/app';
import { fmtDate, inUnits, t, tl as plain } from '../lib/i18n';
import { iso } from '../ui/bidi';
import { CERT } from '../lib/names';
import { useSources } from '../lib/science';
import { saveProgram } from '../lib/training';
import { Page, Section, Sheet, toast } from '../ui/kit';
/** Written sentences with ranges in them (“8–12”) keep their order in Hebrew. */
const tl = (x: Parameters<typeof plain>[0]) => iso(plain(x));

export function SourceList({ ids }: { ids: string[] }) {
  const all = useSources() ?? []; const list = ids.flatMap((id) => { const s = all.find((x) => x.id === id); return s ? [s] : []; }); if (!list.length) return null;
  return <div className="stack-s"><h3>{t('מקורות', 'Sources')}</h3>{list.map((s) => <Link key={s.id} to={`/science/${s.id}`} className="note" style={{ color: 'inherit' }}><span className="b" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>{s.authors.split(',')[0]} {s.year}, {s.journal}</span><span className="sub">{tl(s.finding)}</span></Link>)}</div>;
}
/** Applies what the user approved and returns an undo, or null when the program changed since and the suggestion no longer fits it. */
export async function accept(r: WithId<Recommendation>): Promise<(() => Promise<void>) | null> {
  const back = async () => { await patch('recommendation', r.id, { status: 'undone', respondedAt: Date.now() }); }; let undo = back; const a = r.action;
  if (a.type === 'replace_program') { const p = await get('program', a.programId); if (!p || (r.baseline?.revision !== undefined && p.revision !== r.baseline.revision)) { await patch('recommendation', r.id, { status: 'dismissed', respondedAt: Date.now() }); return null; } { const before = withoutId(p) as Program; await saveProgram(a.programId, { days: a.days }, r.title.he, r.kind === 'program_change' ? 'coach' : 'engine'); undo = async () => { await saveProgram(a.programId, { days: before.days }, t('ביטול שינוי', 'Undo change')); await back(); }; } }
  if (a.type === 'set_target') { const id = `target-${a.target.from}`; const old = await get('nutritionTarget', id); await put('nutritionTarget', id, a.target); undo = async () => { if (old) await put('nutritionTarget', id, withoutId(old) as NutritionTarget); else await remove('nutritionTarget', id); await back(); }; }
  if (a.type === 'set_principles') { const p = await get('profile', 'profile'); if (p) { const old = p.principles; await patch('profile', 'profile', { principles: { ...old, ...a.principles } }); undo = async () => { await patch('profile', 'profile', { principles: old }); await back(); }; } }
  await patch('recommendation', r.id, { status: 'accepted', respondedAt: Date.now() }); return undo;
}
export function RecCard({ r }: { r: WithId<Recommendation> }) {
  const [open, setOpen] = useState(false);
  const yes = async () => { setOpen(false); const undo = await accept(r); if (undo) toast(t('אושר', 'Accepted'), undo); else toast(t('התוכנית השתנתה מאז, וההצעה כבר לא מתאימה', 'The program has changed since, so this suggestion no longer fits')); };
  const no = async () => { setOpen(false); await patch('recommendation', r.id, { status: 'dismissed', respondedAt: Date.now() }); toast(t('נדחה', 'Dismissed'), () => patch('recommendation', r.id, { status: 'open', respondedAt: null })); };
  return <><button className="card stack-s" onClick={() => setOpen(true)}><span className="b">{tl(r.title)}</span><span className="sub">{tl(r.reason)}</span>{r.outcome && <span className="cap">{t('בדיעבד', 'In hindsight')}: {tl(r.outcome.note)}</span>}</button>
    <Sheet open={open} onClose={() => setOpen(false)} title={tl(r.title)}><p>{tl(r.reason)}</p>
      <div className="row wrap"><span className="tag">{tl(CERT[r.certainty])}</span><span className="cap">{fmtDate(r.createdAt)}</span></div>
      {r.data.length > 0 && <div className="stack-s"><h3>{t('על מה זה מבוסס', 'Based on')}</h3><table className="tbl"><tbody>{r.data.map((d, i) => <tr key={i}><td>{tl(d.label)}</td><td style={{ textAlign: 'end' }}><bdi dir="ltr" className="num">{inUnits(d.value)}</bdi></td></tr>)}</tbody></table></div>}
      {r.alternatives.length > 0 && <div className="stack-s"><h3>{t('אפשרויות אחרות', 'Other options')}</h3><ul className="sub stack-s">{r.alternatives.map((a) => <li key={a.en}>• {tl(a)}</li>)}</ul></div>}
      <SourceList ids={r.sourceIds} />
      {r.outcome && <p className="note">{t('בדיעבד', 'In hindsight')}: {tl(r.outcome.note)}</p>}
      {r.status === 'open' && <div className="stack-s">{r.key.startsWith('target-check:') ? <Link className="btn primary block" to="/nutrition/targets">{t('לבדוק עכשיו', 'Check now')}</Link> : <button className="btn primary block" onClick={() => void yes()}>{r.action.type === 'none' ? t('מקובל, אנסה', 'Sounds right, I’ll try') : t('לאשר ולהחיל', 'Approve and apply')}</button>}<button className="btn block" onClick={() => void no()}>{t('לא מתאים לי', 'Not for me')}</button></div>}
    </Sheet></>;
}
export default function Recommendations() {
  useApp(); const stored = useAll('recommendation'); const all = (stored ?? []).sort((a, b) => b.createdAt - a.createdAt); const open = all.filter((r) => r.status === 'open'), past = all.filter((r) => r.status !== 'open'); const S = { accepted: t('אושר', 'Accepted'), dismissed: t('נדחה', 'Dismissed'), undone: t('בוטל', 'Undone'), open: '' };
  const V = { helped: t('עזר', 'Helped'), no_change: t('בלי שינוי', 'No change'), worse: t('לא עבד', 'Didn’t work'), unclear: t('לא ברור', 'Unclear') };
  if (!stored) return <main className="page" aria-busy="true" />;
  return <Page title={t('המלצות', 'Suggestions')} back><Section title={t('פתוחות', 'Open')}>{open.length ? open.map((r) => <RecCard key={r.id} r={r} />) : <p className="card sub">{t('אין כרגע המלצות. הן מופיעות רק כשיש מספיק נתונים.', 'Nothing right now. Suggestions appear only when there is enough data.')}</p>}</Section>
    {past.length > 0 && <Section title={t('מה קרה עם הקודמות', 'What happened with past ones')}>{past.slice(0, 40).map((r) => <div key={r.id} className="stack-s"><RecCard r={r} /><p className="cap" style={{ paddingInline: 6 }}>{S[r.status]}{r.respondedAt ? ` · ${fmtDate(r.respondedAt)}` : ''}{r.outcome ? ` · ${V[r.outcome.verdict]}` : ''}</p></div>)}</Section>}</Page>;
}
