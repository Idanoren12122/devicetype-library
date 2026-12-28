import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play } from 'lucide-react';
import { demoFor, draw, frame, type Demo as DemoData, type Shape } from '../../shared/content/demos';
import { t, tl } from '../lib/i18n';
import './demo.css';

const UP = 1.35, DOWN = 1.75, REST = 0.35; // seconds
const STEPS = 180;
const ease = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
/** Where the movement is, `s` seconds in: out, a short hold, back, a short rest. */
function progress(d: DemoData, s: number): number {
  const out = d.down ? DOWN : UP, back = d.down ? UP : DOWN; let x = s % (out + d.hold + back + REST);
  if (x < out) return ease(x / out); x -= out; if (x < d.hold) return 1; x -= d.hold;
  return x < back ? 1 - ease(x / back) : 0;
}

const STILL = '(prefers-reduced-motion: reduce)';
const useStill = () => useSyncExternalStore((f) => { const q = matchMedia(STILL); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, () => matchMedia(STILL).matches);

function Scene({ demo, shapes, svg, label }: { demo: DemoData; shapes: Shape[]; svg?: React.Ref<SVGSVGElement>; label?: string }) {
  const f = useMemo(() => frame(demo), [demo]);
  return <svg ref={svg} className="demo-svg" viewBox={f.box.join(' ')} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    {f.ground && <path className="d-ground" d={f.ground} />}
    <g>{shapes.map((s, i) => <path key={i} className={s.c} d={s.d} opacity={s.o} />)}</g>
  </svg>;
}

function Moving({ demo }: { demo: DemoData }) {
  const svg = useRef<SVGSVGElement>(null); const clock = useRef(0); const [on, setOn] = useState(true); const first = useMemo(() => draw(demo, 0), [demo]);
  useEffect(() => {
    const el = svg.current; const paths = el?.lastElementChild?.children; if (!on || !el || !paths) return;
    // Each position is worked out once and reused on the next repetition.
    const seen = new Map<number, Shape[]>(); let id = 0, last = 0, at = -1, inView = false;
    const tick = (now: number) => {
      clock.current += last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; id = requestAnimationFrame(tick);
      const k = Math.round(progress(demo, clock.current) * STEPS); if (k === at) return; at = k;
      let s = seen.get(k); if (!s) seen.set(k, (s = draw(demo, k / STEPS)));
      s.forEach((x, i) => { const p = paths[i]!; p.setAttribute('d', x.d); if (x.o !== undefined) p.setAttribute('opacity', String(x.o)); });
    };
    const sync = () => { cancelAnimationFrame(id); id = 0; last = 0; if (inView && !document.hidden) id = requestAnimationFrame(tick); };
    const io = new IntersectionObserver((e) => { inView = e.at(-1)!.isIntersecting; sync(); }, { threshold: 0.15 }); io.observe(el); document.addEventListener('visibilitychange', sync);
    return () => { cancelAnimationFrame(id); io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [demo, on]);
  return <>
    <div className="demo-stage"><Scene demo={demo} shapes={first} svg={svg} label={tl(demo.say)} /></div>
    <figcaption className="demo-foot"><span className="cap">{t('איור סכמתי', 'Schematic drawing')}</span>
      <button type="button" className="demo-play" onClick={() => setOn(!on)} aria-label={on ? t('השהיה של ההדגמה', 'Pause the demonstration') : t('הפעלה של ההדגמה', 'Play the demonstration')}>{on ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}<span aria-hidden>{on ? t('השהיה', 'Pause') : t('הפעלה', 'Play')}</span></button></figcaption>
  </>;
}

function StartEnd({ demo }: { demo: DemoData }) {
  const [a, b] = useMemo(() => [draw(demo, 0), draw(demo, 1)], [demo]);
  return <>
    <div className="demo-pair" role="img" aria-label={tl(demo.say)}>
      <div><div className="demo-stage"><Scene demo={demo} shapes={a!} /></div><p className="cap">{t('התחלה', 'Start')}</p></div>
      <div><div className="demo-stage"><Scene demo={demo} shapes={b!} /></div><p className="cap">{t('סיום', 'End')}</p></div>
    </div>
    <figcaption className="demo-foot"><span className="cap">{t('איור סכמתי', 'Schematic drawing')}</span></figcaption>
  </>;
}

/** How the movement looks, start to end. Renders nothing for an exercise that has no true drawing. */
export function Demo({ exercise: e }: { exercise: Parameters<typeof demoFor>[0] }) {
  const still = useStill(); const demo = useMemo(() => demoFor(e), [e]); if (!demo) return null;
  return <figure className="demo">{still ? <StartEnd demo={demo} /> : <Moving key={demo.id} demo={demo} />}</figure>;
}
