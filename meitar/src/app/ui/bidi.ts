import { getLang } from '../lib/i18n';
const N = String.raw`\d(?:[\d.,:]*\d)?%?`;
/** A range, a product, a ratio or a signed number: "8–12", "3 × 60", "0 / 75", "+2.5". A hyphen after a Hebrew prefix ("ב-35") is not a sign. */
const RUN = new RegExp(String.raw`(?<![\d.,\u2066])(?:[+−±≈≥≤]?${N}(?:\s?[–×/→]\s?[+−]?${N})+|[+−±≈≥≤]${N})`, 'gu');
/** In a Hebrew sentence the browser shows "8–12" as "12–8". This keeps each run left to right, as `<Num>` does for a number that stands alone. */
export const iso = (s: string) => (getLang() === 'he' ? s.replace(RUN, '\u2066$&\u2069') : s);
