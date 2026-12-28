import { lazy, Suspense } from 'react';
import type { LibraryExercise } from '../../shared/model';
import { getLang, t, tl } from '../lib/i18n';
import { MUSCLE } from '../lib/names';
import { iso } from './bidi';
import './demo.css';

/** The drawings weigh as much as a screen, so they arrive only where they are looked at (and offline, from the precache). */
const Demo = lazy(() => import('./Demo').then((m) => ({ default: m.Demo })));
export const Movement = ({ e }: { e: LibraryExercise }) => <Suspense fallback={e.id.length === 36 ? /* made by a person: there may be no honest drawing */ null : <div className="demo-wait" aria-hidden />}><Demo exercise={e} /></Suspense>;
export const cuesOf = (e: LibraryExercise) => (getLang() === 'he' ? e.cues.he : e.cues.en);
export const Cues = ({ e }: { e: LibraryExercise }) => <ol className="stack-s">{cuesOf(e).map((c, i) => <li key={i} className="row" style={{ alignItems: 'baseline' }}><span className="acc num b">{i + 1}</span><span>{iso(c)}</span></li>)}</ol>;
/** What someone needs between two sets: the movement, the cues and what usually goes wrong. */
export function HowTo({ e }: { e: LibraryExercise }) {
  const wrong = getLang() === 'he' ? e.mistakes.he : e.mistakes.en;
  const names = (l: LibraryExercise['primary']) => l.map((m) => tl(MUSCLE[m])).join(', ');
  return <div className="stack"><Movement e={e} />{e.primary.length > 0 && <p className="sub"><b>{t('עובדים בעיקר', 'Main muscles')}:</b> {names(e.primary)}{e.secondary.length > 0 && <><br /><b>{t('עוזרים', 'Helping')}:</b> {names(e.secondary)}</>}</p>}{cuesOf(e).length > 0 && <Cues e={e} />}{wrong.length > 0 && <div className="stack-s"><h3>{t('טעויות נפוצות', 'Common mistakes')}</h3><ul className="stack-s sub">{wrong.map((m) => <li key={m}>• {iso(m)}</li>)}</ul></div>}</div>;
}
