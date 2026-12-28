/** Hebrew-first food search. Pure and offline: spelling variants, prefixes, plurals and word order are handled here, never by a server. */

const FINAL: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
/** One spelling for every way of typing a word: no vowel points, no geresh, no final letters, no doubled yod or vav. */
export const normFood = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\u05be\u05c0\u05c3]/g, ' ').replace(/[\u0591-\u05c7]/g, '').replace(/["'`´׳״’‘”“]/g, '').replace(/[ךםןףץ]/g, (c) => FINAL[c]!)
  .replace(/(\d),(?=\d)/g, '$1.').replace(/[^\p{L}\p{N}.%]+/gu, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/יי+/g, 'י').replace(/וו+/g, 'ו').replace(/\s+/g, ' ').trim();

const HE = /[\u05d0-\u05ea]/;
/** Different foods that a stem would merge: cauliflower is not cabbage, halva is not milk. */
const OWN = new Set(['כרובית', 'חלבה']);
/** Rough stem: enough to join ביצה/ביצים/ביצת and egg/eggs. Exact matches always score higher, so a wrong join (חלב/חלבה) never wins. */
export function stem(w: string) {
  if (OWN.has(w)) return w;
  if (HE.test(w)) { for (const e of ['יות', 'ימ', 'ות', 'יה', 'ית', 'ה', 'ת', 'י']) if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length); return w; }
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`; if (w.length > 4 && /(?:[sxz]|ch|sh|to)es$/.test(w)) return w.slice(0, -2); return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}
const STOP = new Set(['של', 'עמ', 'את', 'או', 'כל', 'ללא', 'בלי', 'לא', 'of', 'the', 'a', 'an', 'with', 'and', 'or', 'in', 'without', 'no', 'not']);
export interface Word { w: string; s: string }
const word = (w: string): Word => ({ w, s: stem(w) });
export const words = (s: string): Word[] => normFood(s).split(' ').filter(Boolean).map(word);

/** 0 = no match. Also tries the word without the one-letter Hebrew prefixes (ו, ה, ב, ל, מ, ש, כ). */
function hit(q: Word, d: Word, typing: boolean, min = 2): number {
  if (q.w === d.w) return 10; if (q.s === d.s) return 8;
  if (typing && q.w.length >= min && d.w.startsWith(q.w)) return 7;
  if (/^\d/.test(q.w)) return d.w === `${q.w}%` ? 9 : 0;
  if (HE.test(q.w) && q.w.length >= 4 && /^[והבלמשכ]/.test(q.w)) { const x = word(q.w.slice(1)); if (x.w === d.w) return 7.5; if (x.s === d.s) return 6; }
  if (HE.test(d.w) && d.w.length >= 4 && /^[והבלמשכ]/.test(d.w) && d.w.slice(1) === q.w) return 6;
  return q.w.length >= 4 && d.w.includes(q.w) ? 3 : 0;
}
/** One typo in a word of five letters or more, or one letter left out of such a word (שנצל). */
function near(a: string, b: string) {
  if (Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)]; return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

export interface Doc { /** Every phrase the food can be found by; the first is the official name. */ phrases: Word[][]; boost: number }
export const doc = (phrases: string[], boost = 0): Doc => ({ phrases: phrases.filter(Boolean).map(words), boost });

const phraseScore = (q: Word[], d: Word[], typing: boolean, fuzzy: boolean): number => {
  let total = 0; const used = new Set<number>(); let first = false;
  for (let i = 0; i < q.length; i++) {
    let best = 0, at = -1;
    for (let j = 0; j < d.length; j++) { if (used.has(j)) continue; let v = hit(q[i]!, d[j]!, typing && i === q.length - 1, i ? 1 : 2); if (!v && fuzzy && near(q[i]!.w, d[j]!.w)) v = 4; if (v > best) { best = v; at = j; } }
    if (!best) return 0; used.add(at); total += best; if (at === 0) first = true;
  }
  // How much of the food's own name was asked for: "אורז" should not lead to a dish that merely contains rice.
  return total / q.length + (first ? 3 : 0) + (used.size / d.length) * 5;
};
export function score(q: Word[], d: Doc, typing = true, fuzzy = false): number {
  let best = 0; for (const p of d.phrases) best = Math.max(best, phraseScore(q, p, typing, fuzzy)); return best ? best + d.boost : 0;
}
export const queryWords = (s: string) => { const all = words(s); const kept = all.filter((x) => !STOP.has(x.w)); return kept.length ? kept : all; };

export function rank<T>(query: string, items: T[], get: (x: T) => Doc, limit = 30, typing = true): { item: T; score: number }[] {
  const q = queryWords(query); if (!q.length) return [];
  const run = (fuzzy: boolean) => items.flatMap((item) => { const s = score(q, get(item), typing, fuzzy); return s ? [{ item, score: s }] : []; }).sort((a, b) => b.score - a.score).slice(0, limit);
  const exact = run(false); return exact.length ? exact : run(true);
}

/* ------------------------------------------------------------ preparation */
export type Prep = 'raw' | 'boiled' | 'baked' | 'grilled' | 'fried';
const PREP: [Prep, RegExp][] = [
  ['raw', /(?:^|\s)לא מבושל|uncooked|\bnot cooked/],
  ['fried', /מטוגנ|טוגנימ|(?:^|\s)ציפס|\bchips\b|מוקפצ|(?:^|\s)טיגונ|\bfried\b|\bfry\b|breaded|saut/],
  ['grilled', /גריל|על האש|צלוי|צלויה|צלויימ|צלוימ|grill|roast|barbec|\bbbq\b|broil/],
  ['baked', /אפוי|אפויה|בתנור|bake|oven|toast/],
  ['boiled', /מבושל|פירה|mashed|מאוד|מאודה|חלוט|\bboil|steam|\bcooked\b|poach|stew/],
  ['raw', /(?:^|\s)(?:נא|נאה|חי|חיה|חיימ|טרי|טריה|טריימ|טריות|יבש|יבשה|יבשימ|יבשות)(?=\s|$)|\braw\b|\bfresh\b|\bdry\b/],
];
/** Reads a way of cooking from a name or a short answer. null = not stated. */
export function prepOf(s: string): Prep | null { const n = normFood(s); for (const [p, re] of PREP) if (re.test(n)) return p; return null; }
/** 1 = same, 0 = unknown, -1 = different enough to change the numbers. */
export function prepFit(want: Prep | null, have: Prep | null): -1 | 0 | 1 {
  if (!want || !have) return 0; if (want === have) return 1; const dry = (p: Prep) => p === 'boiled' || p === 'baked' || p === 'grilled'; return dry(want) && dry(have) ? 0 : -1;
}
const PREP_WORDS = /(?<=^|\s)לא מבושל\S*|מבושל\S*|מטוגנ\S*|מוקפצ\S*|אפוי\S*|צלוי\S*|מאוד(?:ה|ימ|ות)?(?=\s|$)|על האש|בגריל|בתנור|\braw\b|\bcooked\b|\bfried\b|\bgrilled\b|\bbaked\b|\bboiled\b|\bsteamed\b|\broasted\b/g;
export const withoutPrep = (s: string) => normFood(s).replace(PREP_WORDS, ' ').replace(/\s+/g, ' ').trim() || normFood(s);
/** Words in a food's name that do not make it another food: "כרובית, מבושלת, קפואה, ללא תוספת שומן" is כרובית. */
const NEUTRAL = /^(?:מבושל|מאוד|מטוגנ|מוקפצ|אפוי|צלוי|גריל|בגריל|תנור|בתנור|נא$|נאה$|חי$|חיה$|חיימ$|טרי|קפוא|משומר|יבש|שלמ|מלח$|בישול$|בבישול$|תוספת$|שומנ$|ללא$|עמ$|לא$|לפנ$|לצבע$|לסוג$)/, FRIED_IN = /^(?:ב?שמנ|בבלילה|ציפוי|סויה|קנולה|זית|תירס|חמניות)$/;
export function core(ws: Word[], fried = false): Word[] { const kept = ws.filter((x) => !NEUTRAL.test(x.w) && !(fried && FRIED_IN.test(x.w))); return kept.length ? kept : ws; }
/** Is the food itself what was asked for, apart from how it was cooked? */
export const sameFood = (q: Word[], d: Doc, fried: boolean) => { const a = new Set(core(q).map((x) => x.s)); return d.phrases.some((p) => { const b = new Set(core(p, fried).map((x) => x.s)); return a.size === b.size && [...a].every((x) => b.has(x)); }); };
