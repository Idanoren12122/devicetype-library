import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, getLang, num, t, tl } from '../lib/i18n';
import { MUSCLE } from '../lib/names';
import type { Muscle } from '../../shared/model';
import { BODY } from '../../shared/content/body';
import { fromDate } from '../../shared/engine/util';

export interface Pt { date: string; y: number; label?: string; hollow?: boolean }
export interface Series { name: string; pts: Pt[]; faint?: boolean }
/** The plot runs left to right, but a Hebrew date inside it still reads right to left. */
export const axisText = (s: string) => (getLang() === 'he' ? `\u2067${s}\u2069` : s);
/** One warm accent for the whole app: a second line differs by its dash as well as its tone. */
const DASH = [undefined, '7 5', '2 5'];
const H = 210, L = 42, R = 10, T = 14, B = 26;
function ticks(lo: number, hi: number) { const raw = (hi - lo) / 3 || 1; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw)!; const out: number[] = []; for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(Math.round(v * 1000) / 1000); return out; }

const runs = (pts: Pt[], gap: number) => { const s = [...pts].sort((a, b) => a.date.localeCompare(b.date)); const out: Pt[][] = []; for (const p of s) { const r = out.at(-1); if (r && (fromDate(p.date) - fromDate(r.at(-1)!.date)) / 864e5 <= gap) r.push(p); else out.push([p]); } return out; };

/** One axis, time always left→right (numbers read LTR in Hebrew too). Hollow points are estimated or not comparable. */
export function LineChart({ series, unit, band, summary, zero, maxGap = 45 }: { /** A longer hole, in days, breaks the line. */ maxGap?: number; series: Series[]; unit: string; band?: [number, number]; summary: string; zero?: boolean }) {
  const [hover, setHover] = useState<number | null>(null); const [table, setTable] = useState(false); const ref = useRef<SVGSVGElement>(null); const box = useRef<HTMLElement>(null); const [W, setW] = useState(350);
  // Drawn at the real width, so labels keep their size on a phone.
  useLayoutEffect(() => { const e = box.current; if (!e) return; const f = () => setW(Math.max(220, Math.round(e.clientWidth))); f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, []);
  const g = useMemo(() => {
    const all = series.flatMap((s) => s.pts); const xs = all.map((p) => fromDate(p.date)); const ys = [...all.map((p) => p.y), ...(band ?? [])];
    const x0 = Math.min(...xs), x1 = Math.max(...xs); const lo = zero ? 0 : Math.min(...ys), hi = Math.max(...ys); const pad = zero ? 0 : (hi - lo) * 0.12 || Math.max(1, hi * 0.03); const tk = ticks(lo - pad, hi + pad); const y0 = tk[0]!, y1 = tk.at(-1)!;
    return { x: (d: string) => (x1 === x0 ? (L + W - R) / 2 : L + ((fromDate(d) - x0) / (x1 - x0)) * (W - L - R)), y: (v: number) => H - B - ((v - y0) / (y1 - y0 || 1)) * (H - T - B), tk, dates: [...new Set(all.map((p) => p.date))].sort() };
  }, [series, band, zero, W]);
  if (!g.dates.length) return null;
  const at = hover === null ? null : g.dates[hover]!; const col = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  const move = (cx: number) => { const r = ref.current!.getBoundingClientRect(); const x = ((cx - r.left) / r.width) * W; let b = 0; g.dates.forEach((d, i) => { if (Math.abs(g.x(d) - x) < Math.abs(g.x(g.dates[b]!) - x)) b = i; }); setHover(b); };
  const vals = at ? series.flatMap((s, i) => { const p = s.pts.find((q) => q.date === at); return p ? [{ s, p, i }] : []; }) : [];
  return <figure className="stack-s" ref={box}>
    <div className="row between wrap" style={{ minHeight: 26 }}>
      {at ? <span className="sub"><b>{fmtDate(at)}</b> {vals.map((v) => <span key={v.s.name}> · {series.length > 1 && `${v.s.name} `}<bdi dir="ltr" className="num b">{v.p.label ?? `${num(v.p.y, 1)} ${unit}`}</bdi></span>)}</span>
        : <div className="row wrap">{series.length > 1 && series.map((s, i) => <span key={s.name} className="cap row" style={{ gap: 5 }}><svg width="14" height="8" aria-hidden><line x1="0" x2="14" y1="4" y2="4" stroke={col[i]} strokeWidth={s.faint ? 1.5 : 3} strokeDasharray={s.faint ? '2 3' : DASH[i]} /></svg>{s.name}</span>)}{series.length === 1 && <span className="cap">{series[0]!.name}</span>}</div>}
      <button className="link" style={{ fontSize: '.8rem' }} onClick={() => setTable(!table)}>{table ? t('גרף', 'Chart') : t('טבלה', 'Table')}</button>
    </div>
    {table ? <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('תאריך', 'Date')}</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{[...g.dates].reverse().map((d) => <tr key={d}><td>{fmtDate(d)}</td>{series.map((s) => { const p = s.pts.find((q) => q.date === d); return <td key={s.name}><bdi dir="ltr" className="num">{p ? (p.label ?? num(p.y, 1)) : '–'}</bdi>{p?.hollow && <span className="cap"> {t('משוער', 'est.')}</span>}</td>; })}</tr>)}</tbody></table></div>
      : <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} direction="ltr" role="img" aria-label={summary} tabIndex={0} onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onKeyDown={(e) => { if (e.key === 'ArrowRight') setHover(Math.min(g.dates.length - 1, (hover ?? -1) + 1)); if (e.key === 'ArrowLeft') setHover(Math.max(0, (hover ?? g.dates.length) - 1)); }} onBlur={() => setHover(null)}>
        {band && <rect x={L} width={W - L - R} y={g.y(band[1])} height={Math.max(0, g.y(band[0]) - g.y(band[1]))} fill="var(--accent-soft)" opacity=".7" />}
        {g.tk.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={g.y(v)} y2={g.y(v)} /><text x={L - 8} y={g.y(v) + 4} textAnchor="end">{num(v, 1)}</text></g>)}
        {(g.dates.length === 1 ? [g.dates[0]!] : [g.dates[0]!, g.dates.at(-1)!]).map((d, i) => <text key={d} x={g.x(d)} y={H - 7} textAnchor={g.dates.length === 1 ? 'middle' : i ? 'end' : 'start'}>{axisText(fmtDate(d))}</text>)}
        {at && <line x1={g.x(at)} x2={g.x(at)} y1={T} y2={H - B} stroke="var(--ink-3)" strokeWidth="1" />}
        {series.map((s, i) => <g key={s.name}>{(!s.faint || series.length === 1) && runs(s.pts, maxGap).map((r) => r.length > 1 && <polyline key={r[0]!.date} fill="none" stroke={col[i]} strokeDasharray={DASH[i]} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" points={r.map((p) => `${g.x(p.date)},${g.y(p.y)}`).join(' ')} />)}{(s.faint || s.pts.length <= 26) && s.pts.map((p, k) => <circle key={k} cx={g.x(p.date)} cy={g.y(p.y)} r={s.faint ? 2.6 : at === p.date ? 6 : 4.2} fill={p.hollow ? 'var(--surface)' : col[i]} stroke={p.hollow ? col[i] : 'var(--surface)'} strokeWidth="2" opacity={s.faint ? 0.65 : 1} />)}</g>)}
      </svg>}
  </figure>;
}

const MAP: Partial<Record<Muscle, string[]>> = { chest_upper: ['chest'], chest: ['chest'], lats: ['upper_back'], upper_back: ['upper_back'], traps: ['trapezius'], lower_back: ['lower_back'], front_delts: ['front_deltoids'], side_delts: ['front_deltoids', 'back_deltoids'], rear_delts: ['back_deltoids'], biceps: ['biceps'], triceps: ['triceps'], forearms: ['forearm'], quads: ['quadriceps'], hamstrings: ['hamstring'], glutes: ['gluteal'], calves: ['calves', 'left_soleus', 'right_soleus'], adductors: ['abductor'], abductors: ['abductors'], abs: ['abs'], obliques: ['obliques'] };
/** `level` 0..1 per muscle, drawn as one hue from neutral to accent. */
export function BodyMap({ level, label }: { level: Partial<Record<Muscle, number>>; label?: string }) {
  const by = new Map<string, number>(); for (const [m, v] of Object.entries(level)) for (const k of MAP[m as Muscle] ?? []) by.set(k, Math.max(by.get(k) ?? 0, v));
  const fill = (k: string) => { const v = by.get(k) ?? 0; return v > 0 ? `color-mix(in oklab, var(--accent) ${Math.round(25 + Math.min(1, v) * 75)}%, var(--surface-2))` : 'color-mix(in srgb, var(--ink) 13%, var(--surface))'; };
  const names = Object.entries(level).filter(([, v]) => v > 0).map(([m]) => tl(MUSCLE[m as Muscle]));
  return <svg className="body-map" viewBox="0 0 214 200" role="img" aria-label={label ?? names.join(', ')}>{(['front', 'back'] as const).map((s, i) => <g key={s} transform={`translate(${i * 114} 0)`}>{BODY[s].map(([k, ps], j) => ps.map((p, n) => <polygon key={`${j}-${n}`} points={p} fill={fill(k)} />))}</g>)}</svg>;
}
export const isRtl = () => getLang() === 'he';
