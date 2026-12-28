import { axisText } from '../../ui/charts';
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, num, t } from '../../lib/i18n';
import { addDays, daysBetween } from '../../../shared/engine/util';
import { Num } from '../../ui/kit';

export interface Pt { date: string; y: number | null; label?: string; hollow?: boolean }
export interface Series { name: string; pts: Pt[]; style?: 'line' | 'dots' | 'step'; hue?: 1 | 2 | 3 }
export interface MarkLine { date: string; label: string }

/** Drawn 1:1 in CSS pixels, so text keeps its size on a narrow phone. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(0);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; setW(el.clientWidth); const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}
/** A step holds until the next one, so the last step before the window is carried to its start. */
export function carry(pts: Pt[], from: string, to: string): Pt[] {
  const inside = pts.filter((p) => p.date >= from && p.date <= to); const before = pts.filter((p) => p.date < from).at(-1);
  return before && inside[0]?.date !== from ? [{ ...before, date: from }, ...inside] : inside;
}
function scaleOf(lo: number, hi: number, zero?: boolean) {
  if (zero) lo = 0; else { const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(hi) * 0.03); lo -= pad; hi += pad; }
  const raw = (hi - lo) / 3 || 1; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw - 1e-9)!;
  const tk: number[] = []; for (let v = Math.floor(lo / step + 1e-9) * step; ; v += step) { tk.push(Math.round(v * 1000) / 1000); if (v >= hi - step * 1e-6 || tk.length > 8) break; } return tk;
}
const axisDate = (d: string, days: number) => fmtDate(d, days > 330 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
const H = 196, T = 12, B = 24, R = 10;

function Frame({ readout, legend, table, children }: { readout: ReactNode; legend?: ReactNode; table: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <figure className="pg-fig"><div className="row between pg-read"><div className="grow" aria-live="off">{readout}</div><button className="link pg-toggle" onClick={() => setOpen(!open)}>{open ? t('גרף', 'Chart') : t('טבלה', 'Table')}</button></div>{open ? <div className="scroll-x pg-table">{table}</div> : children}{legend}</figure>;
}

/**
 * Values over time. Time runs left to right in both languages, like the numbers.
 * A null, or a hole longer than `maxGap` days, breaks the line: nothing is drawn where nothing was logged.
 */
export function TimeChart({ series, from, to, unit, band, domain, marks = [], maxGap, zero, dec = 1, summary, fmt, hollowName = t('משוער', 'estimated') }: { hollowName?: string; series: Series[]; from: string; to: string; unit: string; band?: [number, number]; /** Fixed ends for a scale such as 1–5. */ domain?: [number, number]; marks?: MarkLine[]; maxGap: number; zero?: boolean; dec?: number; summary: string; fmt?: (y: number) => string }) {
  const [ref, W] = useWidth(); const [hover, setHover] = useState<number | null>(null); const say = fmt ?? ((y: number) => `${num(y, dec)}${unit ? ` ${unit}` : ''}`);
  const g = useMemo(() => {
    const real = series.flatMap((s) => (s.style === 'step' ? [] : s.pts.filter((p) => p.y !== null && p.date >= from && p.date <= to))); if (!real.length) return null;
    const dates = [...new Set(real.map((p) => p.date))].sort(); const x0 = dates[0]! > from ? dates[0]! : from; const vis = series.map((s, i) => ({ ...s, hue: s.hue ?? (i + 1) as 1 | 2 | 3, pts: s.style === 'step' ? carry(s.pts, x0, to) : s.pts.filter((p) => p.date >= from && p.date <= to) })); const shown = vis.flatMap((s) => s.pts.filter((p) => p.y !== null && p.date >= x0).map((p) => p.y!));
    const span = Math.max(1, daysBetween(x0, to)); const tk = domain ? Array.from({ length: domain[1] - domain[0] + 1 }, (_, i) => domain[0] + i) : scaleOf(Math.min(...shown, ...(band ?? [])), Math.max(...shown, ...(band ?? [])), zero); const L = Math.max(...tk.map((v) => num(v, 1).length)) * 7 + 12;
    const x = (d: string) => L + (daysBetween(x0, d) / span) * (W - L - R - 6) + 3; const y = (v: number) => H - B - ((v - tk[0]!) / (tk.at(-1)! - tk[0]! || 1)) * (H - T - B);
    const lines = vis.map((s) => {
      const parts: Pt[][] = []; let cur: Pt[] = []; for (const p of s.pts) { const prev = cur.at(-1); if (p.y === null || (prev && s.style !== 'step' && daysBetween(prev.date, p.date) > maxGap)) { if (cur.length) parts.push(cur); cur = []; } if (p.y !== null) cur.push(p); } if (cur.length) parts.push(cur);
      return { ...s, parts };
    });
    return { dates, x0, span, tk, L, x, y, lines };
  }, [series, from, to, band, domain, zero, maxGap, W]);
  if (!g) return null;
  const at = g.dates[hover ?? g.dates.length - 1]!; const vals = g.lines.flatMap((s) => { const p = s.style === 'step' ? s.pts.filter((q) => q.date <= at).at(-1) : s.pts.find((q) => q.date === at); return p && p.y !== null ? [{ s, p }] : []; });
  const point = (cx: number) => { const r = ref.current!.getBoundingClientRect(); const px = cx - r.left; let b = 0, bd = Infinity; g.dates.forEach((d, i) => { const v = Math.abs(g.x(d) - px); if (v < bd) { bd = v; b = i; } }); setHover(b); };
  const key = (e: KeyboardEvent) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); setHover(Math.min(g.dates.length - 1, Math.max(0, (hover ?? g.dates.length - 1) + k))); } };
  const inView = marks.filter((m) => m.date >= g.x0 && m.date <= to); const mid = addDays(g.x0, Math.round(g.span / 2)); const labels = g.span < 6 ? [g.x0, to] : [g.x0, mid, to]; const hollow = g.lines.some((s) => s.pts.some((p) => p.hollow && p.date >= g.x0)); const visible = g.lines.filter((s) => s.parts.length);
  return <Frame readout={<><span className="cap">{fmtDate(at, g.span > 330 ? { day: 'numeric', month: 'short', year: 'numeric' } : undefined)}</span> <span className="pg-vals">{vals.map(({ s, p }) => <span key={s.name}>{series.length > 1 && <span className="cap">{s.name} </span>}<bdi className="b num">{p.label ?? say(p.y!)}</bdi>{p.hollow && <span className="cap"> {hollowName}</span>}</span>)}</span></>}
    legend={(visible.length > 1 || hollow || inView.length > 0) && <div className="pg-legend cap">{visible.length > 1 && visible.map((s) => <span key={s.name}><svg width="16" height="10" aria-hidden>{s.style === 'dots' ? <circle cx="8" cy="5" r="3" fill={`var(--s${s.hue})`} opacity=".55" /> : <line x1="0" x2="16" y1="5" y2="5" stroke={s.style === 'step' ? 'var(--ink-3)' : `var(--s${s.hue})`} strokeWidth={s.style === 'step' ? 1.5 : 2.5} strokeDasharray={s.style === 'step' ? '4 3' : undefined} />}</svg>{s.name}</span>)}{hollow && <span><svg width="12" height="10" aria-hidden><circle cx="6" cy="5" r="3.4" fill="none" stroke="var(--s1)" strokeWidth="1.8" /></svg>{hollowName}</span>}{inView.map((m, i) => <span key={m.date + m.label}><b className="pg-flag">{i + 1}</b>{fmtDate(m.date)} · {m.label}</span>)}</div>}
    table={<table className="tbl"><thead><tr><th>{t('תאריך', 'Date')}</th>{g.lines.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{[...g.dates].reverse().slice(0, 400).map((d) => <tr key={d}><td>{fmtDate(d, { day: 'numeric', month: 'short', year: '2-digit' })}</td>{g.lines.map((s) => { const p = s.style === 'step' ? s.pts.filter((q) => q.date <= d).at(-1) : s.pts.find((q) => q.date === d); return <td key={s.name}>{p && p.y !== null ? <bdi className="num">{p.label ?? say(p.y)}</bdi> : '–'}{p?.hollow && <span className="cap"> {hollowName}</span>}</td>; })}</tr>)}</tbody></table>}>
    <div ref={ref} className="pg-plot">{W > 0 && <svg className="chart" width={W} height={H} direction="ltr" role="img" aria-label={summary} tabIndex={0} onPointerMove={(e) => point(e.clientX)} onPointerDown={(e) => point(e.clientX)} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
      {band && <rect x={g.L} width={W - g.L - R} y={g.y(band[1])} height={Math.max(1, g.y(band[0]) - g.y(band[1]))} fill="var(--accent-soft)" />}
      {g.tk.map((v) => <g key={v}><line className="grid" x1={g.L} x2={W - R} y1={g.y(v)} y2={g.y(v)} /><text x={g.L - 6} y={g.y(v) + 4} textAnchor="end">{num(v, 1)}</text></g>)}
      {labels.map((d, i) => <text key={i} x={g.x(d)} y={H - 6} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>{axisText(axisDate(d, g.span))}</text>)}
      {inView.map((m, i) => <g key={m.date + m.label}><line x1={g.x(m.date)} x2={g.x(m.date)} y1={T + 8} y2={H - B} stroke="var(--ink-3)" strokeDasharray="2 4" /><circle cx={g.x(m.date)} cy={T} r="8" fill="var(--surface-2)" /><text x={g.x(m.date)} y={T + 4} textAnchor="middle" className="pg-mark">{i + 1}</text></g>)}
      {hover !== null && <line x1={g.x(at)} x2={g.x(at)} y1={T} y2={H - B} stroke="var(--ink-3)" />}
      {g.lines.map((s) => { const c = `var(--s${s.hue})`; const many = s.pts.length > 1 && (W - g.L) / s.pts.length < 15;
        if (s.style === 'dots') return <g key={s.name} opacity=".5">{s.pts.map((p) => p.y !== null && p.date >= g.x0 && <circle key={p.date} cx={g.x(p.date)} cy={g.y(p.y)} r={many ? 1.8 : 2.6} fill={c} />)}</g>;
        if (s.style === 'step') return <g key={s.name}>{s.pts.map((p, i) => { if (p.y === null) return null; const a = p.date < g.x0 ? g.x0 : p.date, b = s.pts[i + 1]?.date ?? to; return b > g.x0 && <line key={p.date} x1={g.x(a)} x2={g.x(b)} y1={g.y(p.y)} y2={g.y(p.y)} stroke="var(--ink-3)" strokeWidth="1.5" strokeDasharray="4 3" />; })}</g>;
        return <g key={s.name}>{s.parts.map((q) => q.length > 1 && <polyline key={q[0]!.date} fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" points={q.map((p) => `${g.x(p.date).toFixed(1)},${g.y(p.y!).toFixed(1)}`).join(' ')} />)}
          {s.parts.flatMap((q) => q.map((p) => (!many || p.hollow || q.length === 1 || p === s.pts.at(-1) || (hover !== null && p.date === at)) && <circle key={p.date} cx={g.x(p.date)} cy={g.y(p.y!)} r={hover !== null && p.date === at ? 5.5 : many ? 3.2 : 4} fill={p.hollow ? 'var(--bg)' : c} stroke={p.hollow ? c : 'var(--bg)'} strokeWidth={p.hollow ? 2 : 1.2} />))}</g>; })}
    </svg>}</div>
  </Frame>;
}

export interface Bar { date: string; label: string; short?: string; parts: (number | null)[]; note?: string; hollow?: boolean }
/** Totals per week, month or day. A null bar is a hole with a dot on the axis, not a zero. */
export function Bars({ bars, names, unit, target, band, marks = [], summary, dec = 0, fmt }: { bars: Bar[]; names: string[]; unit: string; target?: { y: number; label: string }; band?: [number, number]; marks?: MarkLine[]; summary: string; dec?: number; fmt?: (v: number) => string }) {
  const [ref, W] = useWidth(); const pat = useId(); const [hover, setHover] = useState<number | null>(null); if (!bars.length) return null; const say = fmt ?? ((v: number) => `${num(v, dec)}${unit ? ` ${unit}` : ''}`);
  const tot = (b: Bar) => b.parts.reduce<number>((a, x) => a + (x ?? 0), 0); const tk = scaleOf(0, Math.max(1, ...bars.map(tot), target?.y ?? 0, band?.[1] ?? 0), true); const L = Math.max(...tk.map((v) => (fmt ? fmt(v) : num(v, 1)).length)) * 7 + 12;
  const slot = (W - L - R) / bars.length; const bw = Math.min(30, Math.max(2, slot * 0.68)); const x = (i: number) => L + slot * i + slot / 2; const y = (v: number) => H - B - (v / tk.at(-1)!) * (H - T - B); const cur = hover ?? bars.length - 1, b = bars[cur]!; const every = Math.ceil(bars.length / Math.max(2, Math.floor((W - L) / 58)));
  const point = (cx: number) => { const r = ref.current!.getBoundingClientRect(); setHover(Math.min(bars.length - 1, Math.max(0, Math.floor((cx - r.left - L) / slot)))); }; const line = target?.y; const inView = marks.filter((m) => m.date >= bars[0]!.date); const pos = (d: string) => Math.max(0, bars.findLastIndex((q) => q.date <= d)); const empty = (q: Bar) => q.parts.every((p) => p === null);
  const hue = (i: number) => (i ? `url(#${pat})` : 'var(--s1)');
  return <Frame readout={<><span className="cap">{b.label}</span> <span className="pg-vals">{empty(b) ? <span className="cap">{t('אין תיעוד', 'nothing logged')}</span> : b.parts.map((v, i) => <span key={i}>{names.length > 1 && <span className="cap">{names[i]} </span>}<Num className="b">{say(v ?? 0)}</Num></span>)}{b.note && <span className="cap">{b.note}</span>}</span></>}
    legend={(names.length > 1 || target || band || inView.length > 0) && <div className="pg-legend cap">{names.length > 1 && names.map((n, i) => <span key={n}><svg width="12" height="12" aria-hidden><rect width="12" height="12" rx="3" fill={hue(i)} stroke={i ? 'var(--s1)' : undefined} strokeWidth={i ? 1 : 0} /></svg>{n}</span>)}{target && <span><svg width="16" height="10" aria-hidden><line x1="0" x2="16" y1="5" y2="5" stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="4 3" /></svg>{target.label}</span>}{band && <span><svg width="14" height="10" aria-hidden><rect width="14" height="10" rx="2" fill="var(--accent-soft)" /></svg>{t('הטווח המומלץ', 'suggested range')} <Num>{band[0]}–{band[1]}</Num></span>}{inView.map((m, i) => <span key={m.date + m.label}><b className="pg-flag">{i + 1}</b>{fmtDate(m.date)} · {m.label}</span>)}</div>}
    table={<table className="tbl"><thead><tr><th>{t('תקופה', 'Period')}</th>{names.map((n) => <th key={n}>{n}</th>)}</tr></thead><tbody>{[...bars].reverse().map((q) => <tr key={q.date}><td>{q.label}</td>{names.map((n, i) => <td key={n}><Num>{q.parts[i] === null || q.parts[i] === undefined ? '–' : say(q.parts[i]!)}</Num></td>)}</tr>)}</tbody></table>}>
    <div ref={ref} className="pg-plot">{W > 0 && <svg className="chart" width={W} height={H} direction="ltr" role="img" aria-label={summary} tabIndex={0} onPointerMove={(e) => point(e.clientX)} onPointerDown={(e) => point(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); setHover(Math.min(bars.length - 1, Math.max(0, cur + k))); } }}>
      <defs><pattern id={pat} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="color-mix(in srgb, var(--s1) 18%, var(--bg))" /><rect width="2" height="5" fill="var(--s1)" opacity=".65" /></pattern></defs>
      {band && <rect x={L} width={W - L - R} y={y(band[1])} height={y(band[0]) - y(band[1])} fill="var(--accent-soft)" />}
      {tk.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4} textAnchor="end">{fmt ? fmt(v) : num(v, 1)}</text></g>)}
      {bars.map((q, i) => { let base = 0; if (empty(q)) return <circle key={q.date} cx={x(i)} cy={H - B - 4} r="1.6" fill="var(--ink-3)" opacity=".6" />;
        return <g key={q.date} opacity={hover === null || hover === i ? 1 : 0.45}>{q.parts.map((v, k) => { if (!v) return null; const top = y(base + v), bot = y(base) - (base ? 2 : 0); base += v; const last = q.parts.slice(k + 1).every((z) => !z); const h = Math.max(1, bot - top), r = last ? Math.min(4, bw / 2, h) : 0; return <path key={k} d={`M${x(i) - bw / 2} ${bot}V${top + r}Q${x(i) - bw / 2} ${top} ${x(i) - bw / 2 + r} ${top}H${x(i) + bw / 2 - r}Q${x(i) + bw / 2} ${top} ${x(i) + bw / 2} ${top + r}V${bot}Z`} fill={q.hollow ? 'var(--surface)' : hue(k)} stroke={q.hollow ? 'var(--s1)' : undefined} strokeWidth={q.hollow ? 1.6 : 0} strokeDasharray={q.hollow ? '3 2' : undefined} />; })}</g>; })}
      {line !== undefined && <line x1={L} x2={W - R} y1={y(line)} y2={y(line)} stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="4 3" />}
      {inView.map((m, i) => <g key={m.date + m.label}><line x1={x(pos(m.date)) - slot / 2} x2={x(pos(m.date)) - slot / 2} y1={T + 8} y2={H - B} stroke="var(--ink-3)" strokeDasharray="2 4" /><circle cx={x(pos(m.date)) - slot / 2} cy={T} r="8" fill="var(--surface-2)" /><text x={x(pos(m.date)) - slot / 2} y={T + 4} textAnchor="middle" className="pg-mark">{i + 1}</text></g>)}
      {bars.map((q, i) => (bars.length - 1 - i) % every === 0 && <text key={q.date} x={x(i)} y={H - 6} textAnchor={i === bars.length - 1 && slot < 40 ? 'end' : 'middle'}>{axisText(q.short ?? q.label)}</text>)}
    </svg>}</div>
  </Frame>;
}

/** Shape only; the number stands next to it. */
export function Spark({ ys, hue = 'var(--s1)' }: { ys: number[]; hue?: string }) {
  if (ys.length < 2) return <svg className="pg-spark" aria-hidden />; const lo = Math.min(...ys), hi = Math.max(...ys); const step = Math.max(1, Math.floor(ys.length / 30)); const l = ys.filter((_, i) => (ys.length - 1 - i) % step === 0); const p = l.map((v, i) => [3 + (i / (l.length - 1)) * 58, hi === lo ? 14 : 25 - ((v - lo) / (hi - lo)) * 22] as const); const e = p.at(-1)!;
  return <svg className="pg-spark" viewBox="0 0 64 28" aria-hidden><polyline fill="none" stroke={hue} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={p.map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' ')} /><circle cx={e[0]} cy={e[1]} r="2.6" fill={hue} /></svg>;
}
