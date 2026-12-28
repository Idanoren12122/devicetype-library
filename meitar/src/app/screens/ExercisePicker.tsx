import { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { type LibraryExercise, MUSCLES, type Muscle } from '../../shared/model';
import { affects, alternativesFor, usable } from '../../shared/engine/planner';
import { normalize } from '../../shared/engine/parse';
import { useApp } from '../lib/app';
import { t, tl } from '../lib/i18n';
import { EQUIP, MUSCLE } from '../lib/names';
import { Chip, Sheet } from '../ui/kit';
export function searchExercises(lib: LibraryExercise[], q: string) { const n = normalize(q); if (!n) return lib; const parts = n.split(' '); return lib.map((e) => { const names = [e.name.he, e.name.en, ...e.aliases].map(normalize); const hay = [...names, ...e.primary.flatMap((m) => [normalize(MUSCLE[m].he), normalize(MUSCLE[m].en)])].join(' '); return { e, s: names.some((x) => x === n) ? 3 : names.some((x) => x.startsWith(n)) ? 2 : parts.every((p) => hay.includes(p)) ? 1 : 0 }; }).filter((x) => x.s).sort((a, b) => b.s - a.s).map((x) => x.e); }
export function ExerciseList({ list, onPick, right }: { list: LibraryExercise[]; onPick: (e: LibraryExercise) => void; right?: (e: LibraryExercise) => React.ReactNode }) {
  const { profile } = useApp(); return <div className="list">{list.map((e) => { const lim = profile?.limitations.find((l) => affects(l, e)); return <button key={e.id} onClick={() => onPick(e)}><span className="grow"><span className="b">{tl(e.name)}</span><span className="cap" style={{ display: 'block' }}>{e.primary.map((m) => tl(MUSCLE[m])).join(', ')} · {e.equipment.map((x) => tl(EQUIP[x])).join(', ')}{lim && <span className="warn"> · {t('עומס על אזור מוגבל', 'loads a limited area')}</span>}</span></span>{profile?.favorites.includes(e.id) && <Star size={15} fill="currentColor" className="acc" aria-label={t('מועדף', 'Favourite')} />}{right?.(e)}</button>; })}</div>;
}
export function ExercisePicker({ open, onClose, onPick, insteadOf }: { open: boolean; onClose: () => void; onPick: (e: LibraryExercise) => void | Promise<void>; insteadOf?: string }) {
  const { library, profile } = useApp(); const [q, setQ] = useState(''); const [m, setM] = useState<Muscle | null>(null); const eq = useMemo(() => new Set(profile?.equipment ?? []), [profile]);
  const alts = useMemo(() => (insteadOf && profile ? alternativesFor(insteadOf, profile, library, 6) : []), [insteadOf, profile, library]);
  const list = useMemo(() => { const l = searchExercises(library, q).filter((e) => (!m || e.primary.includes(m)) && !profile?.dislikes.includes(e.id)); return q ? l : [...l].sort((a, b) => Number(profile?.favorites.includes(b.id)) - Number(profile?.favorites.includes(a.id)) || Number(usable(b, eq)) - Number(usable(a, eq))); }, [library, q, m, profile, eq]);
  return <Sheet open={open} onClose={onClose} title={insteadOf ? t('להחליף ב…', 'Swap for…') : t('בחירת תרגיל', 'Choose an exercise')}><input className="input" type="search" value={q} placeholder={t('חיפוש לפי שם או שריר', 'Search by name or muscle')} aria-label={t('חיפוש תרגיל', 'Search exercises')} onChange={(e) => setQ(e.target.value)} />
    {alts.length > 0 && !q && !m && <div className="stack-s"><h3>{t('חלופות קרובות', 'Closest alternatives')}</h3><ExerciseList list={alts} onPick={(e) => void onPick(e)} /></div>}
    <div className="chips scroll">{MUSCLES.map((x) => <Chip key={x} on={m === x} onClick={() => setM(m === x ? null : x)}>{tl(MUSCLE[x])}</Chip>)}</div><ExerciseList list={list.slice(0, 60)} onPick={(e) => void onPick(e)} />{!list.length && <p className="empty">{t('לא נמצא. אפשר ליצור תרגיל אישי בספרייה.', 'Nothing found. You can create your own in the library.')}</p>}</Sheet>;
}
