import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Star } from 'lucide-react';
import { GOALS, type SetLog } from '../../../shared/model';
import { byReps } from '../../../shared/content/flags';
import { best, current, records, trend } from '../../../shared/engine/analytics';
import { prescribe } from '../../../shared/engine/defaults';
import { affects, alternativesFor } from '../../../shared/engine/planner';
import { useApp, useByA } from '../../lib/app';
import { all, byA, put, remove } from '../../lib/db';
import { fmtDate, t, tl, toUnit, unitName, w, wNum } from '../../lib/i18n';
import { AREA, EQUIP, GOAL, MUSCLE } from '../../lib/names';
import { allExposures } from '../../lib/training';
import { BodyMap, LineChart } from '../../ui/charts';
import { Chip, Num, Page, Section, toast } from '../../ui/kit';
import { ExerciseList } from '../ExercisePicker';
import { ExerciseForm } from './ExerciseForm';
import { useLiveQuery } from 'dexie-react-hooks';

export default function ExercisePage() {
  const { id = '' } = useParams(); const { ex, library, profile, setProfile } = useApp(); const e = ex(id); const nav = useNavigate(); const own = useByA('machine', id) ?? []; const [m, setM] = useState<string | null | undefined>(undefined); const [edit, setEdit] = useState(false); const custom = !!e && /^[0-9a-f]{8}-/.test(id);
  const groups = useLiveQuery(async () => (await allExposures()).filter((g) => g.exerciseId === id), [id]); const alts = useMemo(() => (profile ? alternativesFor(id, profile, library, 6) : []), [id, profile, library]);
  if (!e || !profile) return <Page title={t('תרגיל', 'Exercise')} back><p className="empty">{t('התרגיל לא נמצא.', 'Exercise not found.')}</p></Page>;
  const g = m === undefined ? groups && current(groups) : groups?.find((x) => x.machineId === m); const hist = g?.hist ?? []; const r = records(hist); const tr = trend(hist, byReps(e)); const lim = profile.limitations.filter((l) => affects(l, e)); const rx = prescribe(profile, e, id); const fav = profile.favorites.includes(id), dis = profile.dislikes.includes(id); const mName = (x: string | null) => own.find((o) => o.id === x)?.name ?? t('כללי', 'General');
  const pts = hist.map((h) => ({ h, b: best(h) })).filter((x) => x.b?.e1rm).map(({ h, b }) => ({ date: h.date, y: Math.round(toUnit(b!.e1rm!) * 10) / 10, label: `${wNum(b!.weight)} × ${b!.reps}`, hollow: h.sets.some((s) => s.certainty !== 'exact') })).reverse();
  const T = { insufficient: t(`צריך עוד אימונים כדי לראות מגמה (יש ${tr.n}).`, `More sessions needed for a trend (${tr.n} so far).`), up: t('המגמה עולה.', 'Trending up.'), flat: t('יציב, בלי שינוי ברור.', 'Stable, no clear change.'), down: t('המגמה יורדת.', 'Trending down.') };
  const setGoal = (x: (typeof GOALS)[number]) => { const next = { ...profile.exerciseGoals }; if (next[id] === x) delete next[id]; else next[id] = x; void setProfile({ exerciseGoals: next }); };
  // Logged workouts and programs keep working: an exercise that was used only leaves the lists.
  const drop = async () => {
    const { id: x, ...was } = e; if (was.hidden) { await put('exercise', x, { ...was, hidden: undefined }); toast(t('חזר לספרייה', 'Back in the library')); return; }
    const used = (await byA('set', x)).length > 0 || (await all('program')).some((p) => p.days.some((day) => day.items.some((i) => i.exerciseId === x))) || (await all('session')).some((s) => s.items.some((i) => i.exerciseId === x));
    if (used) await put('exercise', x, { ...was, hidden: true }); else await remove('exercise', x);
    nav('/training/library', { replace: true }); toast(used ? t('הוסר מהספרייה. מה שכבר נרשם נשמר.', 'Removed from the library. Logged workouts keep it.') : t('נמחק', 'Deleted'), () => put('exercise', x, was));
  };
  return <Page title={tl(e.name)} back action={<button className="icon-btn" aria-pressed={fav} aria-label={fav ? t('להסיר ממועדפים', 'Remove from favourites') : t('להוסיף למועדפים', 'Add to favourites')} onClick={() => void setProfile({ favorites: fav ? profile.favorites.filter((x) => x !== id) : [...profile.favorites, id] })}><Star size={22} className="acc" fill={fav ? 'currentColor' : 'none'} /></button>}>
    <section className="stack"><BodyMap level={{ ...Object.fromEntries(e.secondary.map((x) => [x, 0.3])), ...Object.fromEntries(e.primary.map((x) => [x, 1])) }} /><p><b>{e.primary.map((x) => tl(MUSCLE[x])).join(', ')}</b>{e.secondary.length > 0 && <span className="sub"> · {t('מסייעים', 'assisting')}: {e.secondary.map((x) => tl(MUSCLE[x])).join(', ')}</span>}</p><div className="chips">{e.equipment.map((x) => <span key={x} className="tag">{tl(EQUIP[x])}</span>)}<span className="tag">{e.compound ? t('מורכב', 'Compound') : t('בידוד', 'Isolation')}</span><span className="tag"><Num>{rx.sets} × {rx.repMin}–{rx.repMax}</Num></span></div>{lim.map((l) => <p key={l.area} className="note">{t(`מעמיס על אזור שסימנת כמוגבל (${tl(AREA[l.area])}). כדאי לעבוד בטווח נוח או לבחור חלופה.`, `Loads an area you marked as limited (${tl(AREA[l.area])}). Work in a comfortable range or pick an alternative.`)}</p>)}</section>
    <Section title={t('איך זה מתקדם?', 'How is it going?')}>{(groups?.length ?? 0) > 1 && <div className="chips">{groups!.map((x) => <Chip key={x.machineId ?? '-'} on={x === g} onClick={() => setM(x.machineId)}>{mName(x.machineId)}</Chip>)}</div>}
      {hist.length ? <div className="card stack">{pts.length > 0 && <LineChart unit={unitName()} summary={T[tr.status]} series={[{ name: t('כוח משוער לחזרה אחת', 'Estimated one-rep strength'), pts }]} />}<p>{T[tr.status]}</p><table className="tbl"><tbody>{r.heaviest && <tr><td>{t('המשקל הכבד ביותר', 'Heaviest')}</td><td><Num>{wNum(r.heaviest.weight)} × {r.heaviest.reps}</Num></td><td className="cap">{fmtDate(r.heaviest.date)}</td></tr>}{[...r.repsAt].sort((a, b) => b[0] - a[0]).slice(0, 5).map(([kg, x]) => <tr key={kg}><td>{t('הכי הרבה חזרות ב-', 'Most reps at ')}<bdi>{w(kg)}</bdi></td><td><Num>{x.reps}</Num></td><td className="cap">{fmtDate(x.date)}</td></tr>)}</tbody></table><div className="stack-s">{hist.slice(0, 6).map((h) => <button key={h.sessionId} className="row between" style={{ minHeight: 44 }} onClick={() => nav(`/session/${h.sessionId}`)}><span className="sub">{fmtDate(h.date)}</span><Num>{h.sets.map((s: { weight: SetLog['weight']; reps: number; certainty: SetLog['certainty'] }) => `${s.weight === null ? '?' : wNum(s.weight)}×${s.reps}${s.certainty === 'exact' ? '' : '*'}`).join('  ')}</Num></button>)}{hist.some((h) => h.sets.some((s) => s.certainty !== 'exact')) && <p className="cap">* {t('נתון משוער או לא מאומת', 'Estimated or unverified')}</p>}</div></div> : <p className="card sub">{t('עוד לא תועד. ההיסטוריה תופיע אחרי הסט הראשון.', 'Not logged yet. History appears after the first set.')}</p>}</Section>
    {(e.cues.he.length > 0 || e.cues.en.length > 0) && <Section title={t('ביצוע', 'Technique')}><ol className="card stack-s">{(tl({ he: 'he', en: 'en' }) === 'he' ? e.cues.he : e.cues.en).map((c, i) => <li key={i} className="row" style={{ alignItems: 'baseline' }}><span className="acc num b">{i + 1}</span><span>{c}</span></li>)}</ol></Section>}
    {(e.mistakes.he.length > 0) && <Section title={t('טעויות נפוצות', 'Common mistakes')}><ul className="card stack-s">{(tl({ he: 'he', en: 'en' }) === 'he' ? e.mistakes.he : e.mistakes.en).map((c, i) => <li key={i}>• {c}</li>)}</ul></Section>}
    <Section title={t('מה חשוב לך בתרגיל הזה?', 'What matters to you here?')}><div className="chips">{GOALS.filter((x) => !['recomposition', 'health'].includes(x)).map((x) => <Chip key={x} on={profile.exerciseGoals[id] === x} onClick={() => setGoal(x)}>{tl(GOAL[x])}</Chip>)}</div><p className="cap">{t('משפיע על טווח החזרות שמוצע כשמוסיפים אותו לתוכנית. בלי בחירה, לפי המטרה הכללית.', 'Affects the rep range suggested when it’s added to a program. Without a choice, your main goal applies.')}</p></Section>
    {alts.length > 0 && <Section title={t('חלופות', 'Alternatives')}><ExerciseList list={alts} onPick={(x) => nav(`/exercise/${x.id}`)} /></Section>}
    <div className="list">{custom && <button onClick={() => setEdit(true)}><span className="grow">{t('עריכת התרגיל', 'Edit exercise')}</span></button>}<button onClick={() => void setProfile({ dislikes: dis ? profile.dislikes.filter((x) => x !== id) : [...profile.dislikes, id] })}><span className="grow">{dis ? t('להחזיר להצעות', 'Suggest again') : t('לא להציע לי', 'Don’t suggest this')}</span></button>{custom && <button className="bad" onClick={() => void drop()}><span className="grow">{e.hidden ? t('להחזיר לספרייה', 'Put back in the library') : t('מחיקת התרגיל', 'Delete exercise')}</span></button>}</div>
    {custom && <ExerciseForm open={edit} existing={e} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}</Page>;
}
