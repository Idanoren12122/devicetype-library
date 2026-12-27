import { type ComponentProps, type ReactNode, useEffect, useLayoutEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { fromUnit, getLang, t, toUnit } from '../lib/i18n';

export const Forward = () => (getLang() === 'he' ? <ChevronLeft size={18} className="chev" aria-hidden /> : <ChevronRight size={18} className="chev" aria-hidden />);
export function Back({ to }: { to?: string }) { const nav = useNavigate(); const I = getLang() === 'he' ? ChevronRight : ChevronLeft; return <button className="icon-btn" aria-label={t('חזרה', 'Back')} onClick={() => (to ? nav(to) : history.length > 1 ? nav(-1) : nav('/'))}><I size={24} /></button>; }
export function Page({ title, back, action, wide, children }: { /** Two `.col` children side by side on a wide display. */ wide?: boolean; title: string; back?: boolean | string; action?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · ${t('מיתר', 'Meitar')}`; scrollTo(0, 0); }, [title]);
  return <main className={wide ? 'page wide' : 'page'}><header><div className="row grow">{back && <Back to={typeof back === 'string' ? back : undefined} />}<h1 className="grow">{title}</h1></div>{action}</header>{children}</main>;
}
export const Section = ({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) => <section className="section">{(title || action) && <div className="head"><h2>{title}</h2>{action}</div>}{children}</section>;

export function Sheet({ open, onClose, title, children, action }: { open: boolean; onClose: () => void; title: string; children: ReactNode; action?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId(); const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { if (open) opener.current = document.activeElement as HTMLElement | null; }, [open]);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  // The dialog is unmounted on close, so focus has to be handed back by hand.
  useEffect(() => { if (!open) return; const from = opener.current; return () => { if (from?.isConnected) from.focus({ preventScroll: true }); }; }, [open]);
  if (!open) return null;
  return <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <div className="sheet-body"><div className="sheet-head"><h2 id={id}>{title}</h2><div className="row">{action}<button className="icon-btn tint" aria-label={t('סגירה', 'Close')} onClick={onClose}><X size={20} /></button></div></div>{children}</div></dialog>;
}
export function Seg<T extends string | number>({ value, onChange, options, label }: { value: T | null; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
}
export const Chip = ({ on, onClick, children, ...p }: { on: boolean; onClick: () => void; children: ReactNode } & Omit<ComponentProps<'button'>, 'onClick'>) => <button type="button" className="chip" aria-pressed={on} onClick={onClick} {...p}>{children}</button>;
export function Toggle({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) { return <label><span className="grow">{label}{hint && <span className="cap" style={{ display: 'block' }}>{hint}</span>}</span><input type="checkbox" role="switch" className="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label>; }
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}</label>;

/** Free typing with a comma or dot; commits on every valid keystroke, normalises on blur. */
export function NumInput({ value, onChange, decimal, min = 0, max = 9999, ...p }: { value: number | null; onChange: (v: number | null) => void; decimal?: boolean; min?: number; max?: number } & Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'min' | 'max'>) {
  const [text, setText] = useState<string | null>(null); const shown = text ?? (value === null ? '' : String(value));
  return <input {...p} type="text" inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" dir="ltr" value={shown} onFocus={(e) => { e.target.select(); p.onFocus?.(e); }} onBlur={() => setText(null)}
    onChange={(e) => { const s = e.target.value.replace(',', '.').replace(decimal ? /[^\d.]/g : /\D/g, ''); setText(s); if (s === '') onChange(null); else { const n = Number(s); if (Number.isFinite(n) && n <= max && n >= min) onChange(n); } }} />;
}
export function Stepper({ value, onChange, step, label, decimal, small, min = 0, max = 2000, id }: { value: number | null; onChange: (v: number | null) => void; step: number; label: string; decimal?: boolean; small?: boolean; min?: number; max?: number; id?: string }) {
  const go = (d: number) => onChange(Math.min(max, Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100)));
  return <div className={`stepper${small ? ' sm' : ''}`} dir="ltr"><button type="button" aria-label={`${label}: ${t('פחות', 'less')}`} onClick={() => go(-step)}><Minus size={20} /></button><NumInput id={id} aria-label={label} value={value} onChange={onChange} decimal={decimal} min={min} max={max} placeholder="–" /><button type="button" aria-label={`${label}: ${t('יותר', 'more')}`} onClick={() => go(step)}><Plus size={20} /></button></div>;
}
export const WeightStepper = ({ kg, onChange, step, label, small }: { kg: number | null; onChange: (kg: number | null) => void; step: number; label: string; small?: boolean }) => <Stepper small={small} decimal label={label} value={kg === null ? null : toUnit(kg)} step={toUnit(step)} onChange={(v) => onChange(v === null ? null : fromUnit(v))} />;
export const Scale5 = ({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string }) => <div className="stack-s"><div className="row between"><span className="b">{label}</span><span className="cap">{low} – {high}</span></div><Seg label={label} value={value} onChange={onChange} options={[1, 2, 3, 4, 5].map((n) => [n, String(n)])} /></div>;

/** A second tap while the first is still being saved does nothing. */
let saving = false;
export const once = async (f: () => Promise<unknown>) => { if (saving) return; saving = true; try { await f(); } finally { setTimeout(() => { saving = false; }, 400); } };

interface ToastMsg { id: number; text: string; undo?: () => void | Promise<unknown>; label?: string }
let toastMsg: ToastMsg | null = null; const subs = new Set<() => void>(); let tm: ReturnType<typeof setTimeout>;
export function toast(text: string, undo?: ToastMsg['undo'], label?: string) { toastMsg = { id: Date.now(), text, undo, label }; clearTimeout(tm); tm = setTimeout(() => { toastMsg = null; subs.forEach((f) => f()); }, undo ? 7000 : 3200); subs.forEach((f) => f()); }
export function Toaster({ top }: { top?: boolean }) { const m = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => toastMsg); return <div role="status" aria-live="polite">{m && <div key={m.id} className={`toast${top ? ' top' : ''}`}><span>{m.text}</span>{m.undo && <button onClick={() => { void m.undo!(); toastMsg = null; subs.forEach((f) => f()); }}>{m.label ?? t('ביטול', 'Undo')}</button>}</div>}</div>; }

export function Confirm({ open, onClose, title, body, action, onConfirm, danger }: { open: boolean; onClose: () => void; title: string; body?: string; action: string; onConfirm: () => void; danger?: boolean }) { return <Sheet open={open} onClose={onClose} title={title}>{body && <p className="sub">{body}</p>}<button className={`btn block ${danger ? 'danger' : 'primary'}`} onClick={() => { onConfirm(); onClose(); }}>{action}</button><button className="btn block" onClick={onClose}>{t('ביטול', 'Cancel')}</button></Sheet>; }
export const Mark = () => <svg viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="9" fill="var(--accent)" /><path d="M6 11 Q16 27 26 11" fill="none" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" /><circle cx="16" cy="19" r="3.4" fill="var(--on-accent)" /></svg>;
export const Num = ({ children, className = '' }: { children: ReactNode; className?: string }) => <bdi dir="ltr" className={`num ${className}`}>{children}</bdi>;

/** The signature element: a string that swings when `beat` changes (a set was saved). Decoration only, so it never carries information alone. */
export function StringLine({ beat, sag = 0 }: { beat?: number | string; sag?: number }) {
  const a = useRef<SVGPathElement>(null), b = useRef<SVGPathElement>(null); const first = useRef(true); const rest = useRef(sag); rest.current = sag; const d = (y: number) => `M0 20 Q150 ${20 + y} 300 20`;
  useEffect(() => {
    if (first.current) { first.current = false; return; } if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; let id = 0; const t0 = performance.now();
    const f = (now: number) => { const t = Math.max(0, now - t0) / 1000; const y = rest.current + (t < 0.09 ? (t / 0.09) * 24 : 24 * Math.exp(-(t - 0.09) * 5) * Math.cos((t - 0.09) * 46)); const p = d(t > 0.9 ? rest.current : y); a.current?.setAttribute('d', p); b.current?.setAttribute('d', p); if (t <= 0.9) id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  }, [beat]);
  return <svg className="string" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden><path ref={a} d={d(sag)} /><path ref={b} className="core" d={d(sag)} /></svg>;
}
