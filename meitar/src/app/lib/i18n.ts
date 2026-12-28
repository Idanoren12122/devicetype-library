import type { L10n, Lang, Prefs } from '../../shared/model';
import { stepIn } from '../../shared/engine/util';
let lang: Lang = 'he'; let units: Prefs['units'] = 'kg';
export const setLocale = (l: Lang, u: Prefs['units']) => { lang = l; units = u; document.documentElement.lang = l; document.documentElement.dir = l === 'he' ? 'rtl' : 'ltr'; };
/** Both languages live next to the UI that uses them, so none can be missing. */
export const t = (he: string, en: string) => (lang === 'he' ? he : en);
/** Sentences written by the rules carry kilograms; someone who uses pounds reads the same sentence in pounds. */
export const inUnits = (s: string) => (units === 'lb' ? s.replace(/(\d+(?:\.\d+)?)(?:([–-])(\d+(?:\.\d+)?))? (?:ק״ג|kg)(?![\p{L}/])/gu, (_m, a: string, dash?: string, b?: string) => `${toUnit(+a)}${b ? `${dash}${toUnit(+b)}` : ''} lb`) : s);
export const tl = (x: L10n) => inUnits(x[lang]);
export const getLang = () => lang; export const getUnits = () => units;
const LB = 0.45359237;
const trim = (n: number, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d);
export const toUnit = (kg: number) => (units === 'lb' ? Math.round((kg / LB) * 10) / 10 : kg);
export const fromUnit = (v: number) => (units === 'lb' ? Math.round(v * LB * 1000) / 1000 : v);
export const wNum = (kg: number | null) => (kg === null ? '—' : trim(toUnit(kg)));
/** The smallest jump on the equipment this person reads: a 5 lb step, never 5.5. */
export const stepOf = (kg: number) => stepIn(kg, units);
export const unitName = () => (units === 'lb' ? 'lb' : t('ק״ג', 'kg'));
export const w = (kg: number | null) => (kg === null ? t('לא ידוע', 'unknown') : `${wNum(kg)} ${unitName()}`);
export const num = (n: number, d = 0) => new Intl.NumberFormat(lang === 'he' ? 'he-IL' : 'en-US', { maximumFractionDigits: d }).format(n);
const loc = () => (lang === 'he' ? 'he-IL' : 'en-GB');
const asDate = (d: string | number) => (typeof d === 'number' ? new Date(d) : new Date(`${d}T12:00:00`));
export const fmtDate = (d: string | number, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(loc(), o).format(asDate(d));
export const fmtDay = (d: string | number) => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtTime = (ms: number) => new Intl.DateTimeFormat(loc(), { hour: '2-digit', minute: '2-digit' }).format(ms);
export const clock = (s: number) => { const a = Math.abs(Math.round(s)); const h = Math.floor(a / 3600); const m = Math.floor((a % 3600) / 60); const x = String(a % 60).padStart(2, '0'); return `${s < 0 ? '+' : ''}${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${x}`; };
export const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
export const ago = (days: number) => (days === 0 ? t('היום', 'today') : days === 1 ? t('אתמול', 'yesterday') : days === 2 ? t('שלשום', '2 days ago') : t(`לפני ${days} ימים`, `${days} days ago`));
