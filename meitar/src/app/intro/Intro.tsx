import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PRIVATE, asset } from '../lib/host';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../lib/app';
import { getLang, t } from '../lib/i18n';
import './intro.css';

/** Headline lines slide up out of a mask; without the animation they are simply text. */
const Big = ({ lines, as: H = 'h2', cls = '', letters }: { lines: string[]; as?: 'h1' | 'h2'; cls?: string; letters?: boolean }) => <H className={`in-big ${cls}`} aria-label={letters ? lines.join(' ') : undefined}>{lines.map((l) => <span key={l} data-line aria-hidden={letters}><span>{letters ? [...l].map((c, i) => <i key={i} data-letter>{c}</i>) : `${l} `}</span></span>)}</H>;
const SHOTS: [string, () => string][] = [['today', () => t('היום', 'Today')], ['workout', () => t('אימון', 'Workout')], ['food', () => t('תזונה', 'Food')], ['progress', () => t('התקדמות', 'Progress')], ['trend', () => t('מגמה בתרגיל', 'One exercise')], ['coach', () => t('מאמן', 'Coach')]];

/** The 3D layer is an extra: weak connections, reduced motion, old browsers and offline all get the still picture. */
const allowed = () => { if (matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false; try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

export default function Intro({ onStart }: { onStart: () => void }) {
  const { prefs, setPrefs, account } = useApp(); const root = useRef<HTMLElement>(null); const canvas = useRef<HTMLCanvasElement>(null); const track = useRef<HTMLDivElement>(null); const [live, setLive] = useState(false); const [still, setStill] = useState(() => !allowed()); const [wide, setWide] = useState(true); const lang = getLang(); const rtl = lang === 'he';
  const stop = () => { setLive(false); setStill(true); };
  useEffect(() => {
    if (still) return; let off: (() => void) | undefined, gone = false;
    void import('./stage').then((m) => { if (gone || !root.current || !canvas.current) return; off = m.mount(root.current, canvas.current, rtl, stop); setLive(true); }).catch(stop);
    return () => { gone = true; off?.(); };
  }, [rtl, still]);
  // Arrows only where there is something beyond the edge.
  useEffect(() => { const f = () => { const v = track.current?.parentElement; if (v) setWide(track.current!.scrollWidth > v.clientWidth + 8); }; f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const go = () => { scrollTo(0, 0); onStart(); }; const slide = (d: 1 | -1) => track.current?.parentElement?.scrollBy({ left: d * (rtl ? -1 : 1) * 260, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const start = <button className="btn primary in-cta" onClick={go}>{t('לבנות תוכנית', 'Build a program')}</button>;
  const scene = (n: number, body: ReactNode, cls = '') => <section data-scene={n} className={`in-scene ${cls}`}>{still && n !== 1 && n !== 5 && <picture className="in-still" aria-hidden><source media="(orientation: landscape)" srcSet={asset(`/intro/scene${n}-wide.webp`)} /><img src={asset(`/intro/scene${n}.webp`)} alt="" loading="lazy" decoding="async" className={rtl ? '' : 'flip-x'} /></picture>}<div className="in-pin">{body}</div></section>;
  return <main className={`intro${live ? ' live' : ''}`} ref={root}>
    <div className="in-stage" aria-hidden><picture><source media="(orientation: landscape)" srcSet={asset('/intro/string-wide.webp')} /><img src={asset('/intro/string.webp')} alt="" className={rtl ? '' : 'flip-x'} /></picture><canvas ref={canvas} key={lang} /></div>
    <header className="in-top"><span className="in-name">{'Form'}</span><div className="row" style={{ gap: 18 }}>{!account && !PRIVATE && <Link className="link" to="/login">{t('כניסה', 'Sign in')}</Link>}<button className="link" onClick={() => void setPrefs({ lang: prefs.lang === 'he' ? 'en' : 'he' })}>{prefs.lang === 'he' ? 'English' : 'עברית'}</button></div></header>
    {scene(1, <><Big as="h1" lines={rtl ? ['נגיעה אחת,', 'והסט רשום'] : ['One tap,', 'set logged']} /><div className="in-small"><p>{t('תוכנית אימונים, יומן ותזונה במקום אחד.', 'Program, training log and food in one place.')}</p>{start}</div></>)}
    {scene(2, <><Big cls="huge" lines={rtl ? ['עוד', '2.5?'] : ['2.5', 'more?']} /><div className="in-small"><p>{t('כשכל הסטים מגיעים ליעד החזרות, בטכניקה נקייה. ההחלטה תמיד שלך.', 'When every set reaches the rep target with clean technique. You always decide.')}</p></div></>, 'start')}
    {scene(3, <><div className="in-small"><p>{t('הטיימר מתחיל לבד אחרי כל סט. אפשר להאריך, לקצר או לעצור.', 'The timer starts by itself after every set. Make it longer, shorter, or stop it.')}</p></div><Big cls="huge" letters lines={[t('לנוח', 'Rest')]} /></>, 'rest')}
    {scene(4, <><Big lines={rtl ? ['כמה נשאר', 'להיום?'] : ['What’s left', 'for today?']} /><div className="in-small"><p>{t('מחפשים מאכל או סורקים ברקוד. הערכה תמיד מסומנת כהערכה.', 'Search a food or scan a barcode. An estimate is always marked as one.')}</p></div></>)}
    {scene(5, <><div className="in-row"><Big lines={[t('ככה זה נראה', 'Take a look')]} />{wide && <div className="in-arrows"><button className="icon-btn" aria-label={t('הקודם', 'Previous')} onClick={() => slide(-1)}>{rtl ? <ChevronRight /> : <ChevronLeft />}</button><button className="icon-btn" aria-label={t('הבא', 'Next')} onClick={() => slide(1)}>{rtl ? <ChevronLeft /> : <ChevronRight />}</button></div>}</div>
      <div className="in-view scroll" tabIndex={0} role="group" aria-label={t('מסכים מהאפליקציה', 'Screens from the app')}><div className="in-track" data-track ref={track}>{SHOTS.map(([k, name]) => <figure key={k}><img src={asset(`/intro/${k}-${lang}.webp`)} width={390} height={844} loading="lazy" decoding="async" alt={t(`מסך ${name()}, עם נתונים לדוגמה`, `${name()} screen with sample data`)} /><figcaption>{name()}</figcaption></figure>)}</div></div><p className="in-note">{t('נתונים לדוגמה', 'Sample data')}</p></>, 'gallery')}
    {scene(6, <><Big lines={rtl ? ['נשאר', 'אצלך'] : ['It stays', 'with you']} /><div className="in-small"><p>{t('עובד גם בלי קליטה ובלי חשבון. הנתונים נשמרים במכשיר הזה.', 'Works offline and without an account. Data stays on this device.')}</p></div></>, 'close')}
    {scene(7, <><Big lines={rtl ? ['מתחילים', 'מהמטרה'] : ['Start with', 'the goal']} /><div className="in-small"><p>{t('כמה שאלות קצרות, ויש תוכנית.', 'A few short questions, and there’s a program.')}</p>{start}{!account && <p className="cap"><Link to="/settings/data">{t('שחזור מגיבוי', 'Restore a backup')}</Link></p>}</div></>, 'end')}
  </main>;
}
