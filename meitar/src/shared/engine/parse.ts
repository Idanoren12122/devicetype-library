import type { Muscle, SetLog } from '../model';
/** Offline natural-language logging. Only returns what was literally said; missing facts stay null. */

/** One performed set. "5.5" is five full reps plus a partial; "5–6" is one set whose count is only known as a range. */
export interface SetSpec { reps: number; repsMax: number | null; partials: number }
export type Intent =
  | { type: 'log'; exercise: string | null; ambiguous: string[];
      /** Set when the user said a muscle ("יד קדמית") rather than one exercise. */
      muscles: Muscle[]; weight: number | null; reps: number[]; sets: SetSpec[]; partials: number; side: SetLog['side']; rir: number | null; failure: boolean; warmup: boolean;
      /** "כל יד" next to the reps: the count is for each side, never a sum. */
      eachSide: boolean;
      /** How the user qualified the weight ("לצד", "סך הכול"); null = the exercise default. */
      load: 'total' | 'perSide' | null;
      /** Refers back to the previous set ("גם", "שוב", "השני"). */
      again: boolean; approx: boolean; /** The other reading: the first number was the load. */ maybe?: { weight: number; sets: SetSpec[] } }
  | { type: 'edit'; weight: number | null; reps: number | null; partials?: number; repsMax?: number }
  | { type: 'undo' } | { type: 'next' } | { type: 'start' } | { type: 'finish' }
  | { type: 'previous'; exercise: string | null; muscles?: Muscle[]; ambiguous?: string[] }
  | { type: 'sleep'; minutes: number; question: boolean }
  | { type: 'body'; kg: number }
  | { type: 'water'; ml: number }
  | { type: 'food'; items: { name: string; grams: number | null; count: number | null; unit: string | null }[] };

export interface Alias { id: string; names: string[] }

export const normalize = (s: string) => s.toLowerCase().normalize('NFC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '').replace(/[״”“"׳’'`]/g, '').replace(/[\u05be–—-]/g, ' ').replace(/(\d),(\d)/g, '$1.$2').replace(/[?!,;:()]/g, ' ').replace(/\s+/g, ' ').trim();

const B = '(?<![\\p{L}\\d.])', E = '(?![\\p{L}\\d])';
const word = (alt: string) => new RegExp(`${B}(?:${alt})${E}`, 'u');

/* ---------------------------------------------------------------- numbers */
const UNIT: Record<string, number> = { אחת: 1, אחד: 1, שתיים: 2, שתים: 2, שניים: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEN: Record<string, number> = { עשר: 10, עשרה: 10, עשרים: 20, שלושים: 30, ארבעים: 40, חמישים: 50, שישים: 60, שבעים: 70, שמונים: 80, תשעים: 90, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const HUNDRED: Record<string, number> = { מאה: 100, מאתיים: 200, hundred: 100 };
type NumWord = { p: string; v: number; k: 'u' | 't' | 'h' };
const numWord = (w: string | undefined): NumWord | null => {
  if (!w) return null;
  for (const p of ['', 'ל', 'ב', 'ו', 'כ', 'ול', 'וב']) {
    if (!w.startsWith(p)) continue; const r = w.slice(p.length);
    for (const [k, m] of [['u', UNIT], ['t', TEN], ['h', HUNDRED]] as const) if (Object.hasOwn(m, r)) return { p, v: m[r]!, k };
  }
  return null;
};
/** "מאה וחמש עשרה לחמש" → "115 ל 5". Expects normalised text. */
export function numerals(text: string): string {
  const tok = text.replace(/(?<![\p{L}])(?:שתי|שני)(?= (?:חזרות|סטים|קילו|קג|ביצים))/gu, '2').split(' '); const out: string[] = [];
  for (let i = 0; i < tok.length; i++) {
    const a = numWord(tok[i]);
    if (!a) { if (/^\d+$/.test(tok[i]!) && tok[i + 1] === 'וחצי') { out.push(`${tok[i]}.5`); i++; } else out.push(tok[i]!); continue; }
    let { v } = a; let k: NumWord['k'] | 'end' = a.k; const teen = (x: string | undefined) => x === 'עשרה' || x === 'עשר';
    if (k === 'u' && (tok[i + 1] === 'מאות' || tok[i + 1] === 'hundred')) { v *= 100; k = 'h'; i++; } else if (k === 'u' && teen(tok[i + 1])) { v += 10; k = 'end'; i++; }
    if (k === 'h') {
      const skip = tok[i + 1] === 'and' ? 2 : 1; const n = numWord(tok[i + skip]); const and = n?.p === 'ו' || skip === 2;
      if (n && (n.p === '' || and)) {
        if (n.k === 'u' && teen(tok[i + skip + 1])) { v += n.v + 10; i += skip + 1; } else if (n.k === 't') { v += n.v; i += skip; k = 't'; } else if (n.k === 'u' && and) { v += n.v; i += skip; }
      }
    }
    if (k === 't' && v % 100 >= 20) { const n = numWord(tok[i + 1]); if (n?.k === 'u' && (n.p === 'ו' || (n.p === '' && /^[a-z]/.test(tok[i + 1]!)))) { v += n.v; i++; } }
    if (tok[i + 1] === 'וחצי') { v += 0.5; i++; } else if (tok[i + 1] === 'ורבע') { v += 0.25; i++; }
    if (a.p === 'ול' || a.p === 'וב') out.push('ו', a.p[1]!); else if (a.p) out.push(a.p);
    out.push(String(v));
  }
  return out.join(' ');
}
/** Marks "5–6" and "5 או 6" as one uncertain count before dashes are dropped. "5/4" is two sets. */
const span = (a: string, b: string, all: string) => (+b > +a && +b - +a <= 3 ? `${a}~${b}` : all);
const ranges = (s: string) => s.replace(/(?<!\d\s?[-–—\u05be]\s?)(?<![\d.])(\d+)\s?[-–—\u05be]\s?(\d+)(?![\d.]|\s?[-–—]\s?\d)/g, (all, a, b) => span(a, b, all));
const spoken = (s: string) => s.replace(/בין (\d+) ל ?(\d+)|between (\d+) and (\d+)/g, (all, a, b, c, d) => span(a ?? c, b ?? d, all)).replace(/(?<![\d.~])(\d+) (?:עד|או|or) (\d+)(?![\d.~])/g, (all, a, b) => span(a, b, all));
/** Every number the user literally said, for checking that nothing was made up. */
export function saidNumbers(text: string): number[] { return [...spoken(numerals(normalize(ranges(text)).replace(/(?<=^|\s)([לבוכ])(?=\d)/g, '$1 '))).matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]); }

const R = '\\d+(?:\\.5)?(?:~\\d+)?(?![\\d.~]*\\d)';
function setSpec(x: string): SetSpec | null {
  const [a, b] = x.split('~'); const n = Number(a), full = Math.floor(n); if (!(n >= 0 && n <= 200)) return null;
  if (b) return Number.isInteger(n) ? { reps: n, repsMax: +b, partials: 0 } : null;
  return n === full ? { reps: n, repsMax: null, partials: 0 } : n - full === 0.5 ? { reps: full, repsMax: null, partials: 1 } : null;
}

/* ------------------------------------------------------------- exercises */
export function matchExercise(text: string, aliases: Alias[]): { ids: string[]; rest: string; phrase: string } {
  const t = ` ${normalize(text)} `; let len = 0; let hits: { id: string; name: string }[] = [];
  for (const a of aliases) for (const raw of a.names) {
    const n = normalize(raw); if (n.length < 2 || n.length < len || / \d+$/.test(n)) continue; // a trailing number would swallow the weight
    // allow Hebrew one-letter prefixes (ב/ה/ל/ו) in front of the name
    if (!t.includes(n) || !new RegExp(`(?<=\\s)(?:[בהלו]{1,2})?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s)`, 'u').test(t)) continue;
    if (n.length > len) { hits = []; len = n.length; }
    hits.push({ id: a.id, name: n });
  }
  const ids = [...new Set(hits.map((h) => h.id))]; const name = hits[0]?.name ?? '';
  return { ids, phrase: name, rest: name ? t.replace(new RegExp(`(?<=\\s)(?:ו)?[בהל]{0,2}${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s)`, 'u'), (m) => (m.startsWith('ו') && !name.startsWith('ו') ? 'ו' : ' ')).replace(/\s+/g, ' ').trim() : t.trim() };
}
const GENERIC: [string, Muscle[]][] = [
  ['(?:יד|היד) (?:ה)?קדמית|בייספס|ביספס|biceps?', ['biceps']], ['(?:יד|היד) (?:ה)?אחורית|טרייספס|triceps?', ['triceps']], ['כתף (?:ה)?צידית|כתף צדדית|side delts?', ['side_delts']], ['הרחק(?:ת|ות) כתפ(?:יים|ות)|lateral raises?', ['side_delts']], ['כתף (?:ה)?אחורית|rear delts?', ['rear_delts']],
  ['כתף|כתפיים|shoulders?|delts', ['side_delts', 'rear_delts', 'front_delts']], ['חזה (?:ה)?עליון|upper chest', ['chest_upper']], ['חזה|chest', ['chest', 'chest_upper']], ['גב עליון|upper back', ['upper_back']], ['גב תחתון|lower back', ['lower_back']], ['גב|back|lats?', ['lats', 'upper_back']],
  ['ירך אחורית|hamstrings?', ['hamstrings']], ['ארבע ראשי|quads?', ['quads']], ['רגליים|legs?', ['quads', 'hamstrings', 'glutes']], ['ישבן|glutes?', ['glutes']], ['תאומים|calves|calf', ['calves']], ['בטן|abs', ['abs']], ['אמות|forearms?', ['forearms']], ['ידיים|זרועות|arms', ['biceps', 'triceps']],
];
/** "יד קדמית" names a muscle; which exercise is meant depends on what was actually trained. */
export function matchMuscles(text: string): { muscles: Muscle[]; phrase: string } { const t = normalize(text); for (const [re, muscles] of GENERIC) { const m = t.match(new RegExp(`(?<![\\p{L}])(?:ו)?[בהל]{0,2}(?:${re})${E}`, 'u')); if (m) return { muscles, phrase: m[0] }; } return { muscles: [], phrase: '' }; }
/** Exact alias first; the muscles are added when the phrase is generic. */
export function target(text: string, aliases: Alias[]): { ids: string[]; muscles: Muscle[]; rest: string } {
  const e = matchExercise(text, aliases); const m = matchMuscles(e.phrase || text);
  if (e.ids.length) return { ids: e.ids, rest: e.rest, muscles: m.phrase === e.phrase ? m.muscles : [] };
  return { ids: [], muscles: m.muscles, rest: m.phrase ? normalize(text).replace(m.phrase, ' ').replace(/\s+/g, ' ').trim() : normalize(text) };
}

const take = (s: string, re: RegExp): [RegExpMatchArray | null, string] => { const m = s.match(re); return m ? [m, `${s.slice(0, m.index)} ${s.slice(m.index! + m[0].length)}`.replace(/\s+/g, ' ').trim()] : [null, s]; };
const LB = 0.45359237;
const unitsOf = (t: string) => t.replace(/(?<![\p{L}])([לבכ])(?=\d)/gu, '$1 ').replace(/(?<![\p{L}])ו(?=\d)/gu, 'ו ').replace(/(\d)\s*(?:קג|קילו(?:גרם)?|kgs?|kilos?)(?![\p{L}])/gu, '$1 kg').replace(/(\d)\s*(?:lbs?|pounds?|פאונד)(?![\p{L}])/gu, '$1 lb');
const clean = (input: string) => spoken(unitsOf(numerals(normalize(ranges(input).replace(/(\d)\s*\/\s*(?=\d)/g, '$1 ')))));
const AGAIN = /^(?:(?:ו)?(?:עוד (?:סט|אחד|אחת|פעם)(?: (?:כזה|כזאת|זהה|כמו (?:ה)?קודם))?|שוב|אותו דבר|אותו (?:ה)?סט|כנל|חזרתי על זה)|same(?: again)?|again|one more(?: set)?|another(?: set| one)?|repeat)(?: (?:שוב|אותו דבר|again))?$/;
const isQuestion = (input: string) => /[?？]/.test(input) || word('למה|איך|כמה|האם|מה|why|how|should|what|when').test(normalize(input));

const NEXT = /(?<![\p{L}])ו?(?:(?:תעבור|תעברי|לעבור|נעבור|עוברים|עובר|עוברת) )?(?:ל?ה?(?:תרגיל|אימון) הבא|הלאה)(?![\p{L}])|(?<![\p{L}])מה (?:הבא|(?:יש לי |עושים |האימון )היום)(?![\p{L}])|\b(?:next (?:exercise|workout)|what['’]?s (?:next|(?:my workout )?today))\b/giu;
const FILLER = new Set('מה מהו איזה את ו ה ל של שלי לי יש אז טוב אוקיי יאללה בוא בואי קדימה אפשר רוצה עכשיו תעבור תעברי לעבור נעבור עוברים עובר עוברת the my what whats is a to on and go move lets now ok okay please show me i want'.split(' '));
export function parse(input: string, aliases: Alias[], units: 'kg' | 'lb' = 'kg'): Intent | null {
  const question = isQuestion(input); const plain = normalize(ranges(input).replace(/(\d)\s*\/\s*(?=\d)/g, '$1 ')); const t = clean(input);

  if (word('בטל|תבטל|מחק|תמחק|undo|delete last|remove last').test(t) && t.split(' ').length <= 5) return { type: 'undo' };
  const onward = input.replace(NEXT, ' ');
  if (onward !== input) {
    // "80 על 8, עוברים לתרגיל הבא": the set comes first, moving on is only the tail of the sentence.
    const kept = /\d/.test(clean(onward)) ? parse(onward, aliases, units) : null; if (kept) return kept;
    if (normalize(onward).split(' ').filter((x) => x && !FILLER.has(x)).length <= 1) return { type: 'next' };
  }
  if (/^סיימתי(?: להיום)?$/.test(t) || word('סיימתי (?:את )?(?:ה)?אימון|(?:ל)?סיים (?:את )?(?:ה)?אימון|finish (?:the |my )?workout|end (?:the |my )?workout').test(t)) return { type: 'finish' };
  if (word('(?:תתחילי?|התחל|התחילי) (?:את )?(?:ה)?אימון|(?:יאללה|בואי?|קדימה) (?:נתחיל|מתחילים|מתחיל|מתחילה)|להתחיל (?:את )?(?:ה)?אימון|מתחילים? אימון|בוא נתחיל|start (?:the |my |a )?workout').test(t)) return { type: 'start' };

  if (word('ישנתי|slept').test(t)) {
    const m = t.match(/(\d+(?:\.\d+)?)(?: (?:שעות|שעה|hours?|h))?(?: (?:ו|and) ?(חצי|\d+))?/); const hm = input.match(/(\d{1,2}):([0-5]\d)/);
    if (hm) { const min = +hm[1]! * 60 + +hm[2]!; return min > 0 && min <= 960 ? { type: 'sleep', minutes: min, question } : null; }
    if (m) { let h = +m[1]!; if (m[2] === 'חצי') h += 0.5; else if (m[2] && +m[2] < 60) h += +m[2] / 60; if (h > 0 && h <= 16) return { type: 'sleep', minutes: Math.round(h * 60), question }; }
    return null;
  }
  if (word('שקלתי|נשקלתי|משקל גוף|i weigh|weighed|body weight').test(t)) { const m = t.match(/(\d{2,3}(?:\.\d+)?)( lb)?/); if (m) return { type: 'body', kg: Math.round(+m[1]! * (m[2] || (units === 'lb' && !t.includes('kg')) ? LB : 1) * 10) / 10 }; return null; }
  if (word('שתיתי|drank').test(t) && word('מים|water|ליטר|כוס|כוסות|מל|ml|liters?|litres?|glass(?:es)?').test(t)) {
    const m = t.match(/(\d+(?:\.\d+)?)/); const U = '(?:ליטר|כוסות|כוס|liters?|litres?|glass(?:es)?)';
    const v = (word(`(?:חצי|half(?: an?)?) ${U}`).test(t) ? 0.5 : word(`(?:רבע|quarter(?: of)?(?: an?)?) ${U}`).test(t) ? 0.25 : m ? +m[1]! : word('שתי|שני').test(t) ? 2 : 1) + (word(`${U} (?:וחצי|and a half)`).test(t) ? 0.5 : 0);
    const ml = word('ליטר|liters?|litres?|l').test(t) ? v * 1000 : word('כוס|כוסות|glass(?:es)?').test(t) ? v * 240 : v; return ml >= 20 && ml <= 5000 ? { type: 'water', ml: Math.round(ml) } : null;
  }
  if (!question && word('אכלתי|שתיתי|ate|had|drank').test(t)) { const items = parseFood(input); return items.length ? { type: 'food', items } : null; }

  // Names are matched before number words are converted: "חתירה יד אחת" is a name, not a count.
  const found = target(plain, aliases); const { ids, muscles } = found; const exercise = ids.length === 1 ? ids[0]! : null; const ambiguous = ids.length > 1 ? ids : [];
  if (word('[במה]{0,2}(?:פעם|אימון) (?:ה)?(?:שעברה|קודמת|קודם|שעבר|אחרונה|אחרון)|last time|previous(?:ly)?').test(t)) return { type: 'previous', exercise, ...(muscles.length ? { muscles } : {}), ...(ambiguous.length ? { ambiguous } : {}) };
  if (question) return null;

  let s = ids.length || muscles.length ? clean(found.rest) : t; let m: RegExpMatchArray | null;
  const w = (v: number, unit?: string) => Math.round(v * (unit === 'lb' || (!unit && units === 'lb') ? LB : 1) * 100) / 100;
  [m, s] = take(s, /(?:ו )?(?:עוד )?(\d+) (?:חזרות )?(?:חלקיות|partials?)/); const partials = m ? +m[1]! : 0;
  [m, s] = take(s, /rir (\d(?:\.\d)?)/); if (!m) [m, s] = take(s, /(?:עם )?(\d) (?:ברזרבה|rir|in reserve)|(?:נשארו|יכולתי עוד|could do) (\d)(?: (?:עוד|more))?/); const rir = m ? +(m[1] ?? m[2])! : null;
  [m, s] = take(s, new RegExp(`${B}(?:עד |ל ?|to )?(?:כשל|failure)${E}`, 'u')); const failure = !!m;
  let side: SetLog['side'] = 'both';
  [m, s] = take(s, new RegExp(`${B}(?:(?:ב|ל)?(?:יד|רגל|צד) )?(?:ב|ה)?(?:ימין)${E}|${B}(?:on (?:the )?)?right(?: (?:side|arm|leg))?${E}`, 'u')); if (m) side = 'right';
  else { [m, s] = take(s, new RegExp(`${B}(?:(?:ב|ל)?(?:יד|רגל|צד) )?(?:ב|ה)?(?:שמאל)${E}|${B}(?:on (?:the )?)?left(?: (?:side|arm|leg))?${E}`, 'u')); if (m) side = 'left'; }
  [m, s] = take(s, new RegExp(`${B}(?:סט )?(?:ה)?(?:חימום|warm ?up)(?: set)?${E}`, 'u')); const warmup = !!m;
  [m, s] = take(s, new RegExp(`${B}(?:כ|בערך|משהו כמו|about|around|roughly)(?= \\d)`, 'u')); const approx = !!m;
  let load: 'total' | 'perSide' | null = null, eachSide = false;
  [m, s] = take(s, new RegExp(`${B}(?:בסך הכל|סך הכל|סהכ|ביחד|in total|total)${E}`, 'u')); if (m) load = 'total';
  const EACH = `(?:[לב]?כל (?:יד|צד|רגל|זרוע)|לצד|ליד|לרגל|לזרוע|(?:each|per|a) (?:side|hand|arm|leg)|each)`;
  if ((m = s.match(new RegExp(`(ל |x |for |^|\\s)(${R})( kg| lb)?(?: (?:חזרות|חזרה|reps?))? ${EACH}${E}`, 'u')))) { const after = s.slice(m.index! + m[0].length); if (m[3] || (/\d/.test(after) && !/ל |x |for /.test(m[1]!))) load = 'perSide'; else eachSide = true; s = `${s.slice(0, m.index)}${m[1]}${m[2]}${m[3] ?? ''} ${after}`.replace(/\s+/g, ' ').trim(); }
  else if ((m = s.match(new RegExp(`${B}${EACH}${E}`, 'u')))) { eachSide = true; s = s.replace(m[0], ' ').replace(/\s+/g, ' ').trim(); }

  let times = 1; [m, s] = take(s, /(?<![\d.])([2-6]) (?:סטים|sets)(?: של| of)?(?= )/); if (m) times = +m[1]!; else { [m, s] = take(s, new RegExp(`${B}(?:פעמיים|twice)${E}`, 'u')); if (m) times = 2; }
  const ordinal = word('(?:ה)?סט (?:ה)?(?:שני|שלישי|רביעי|אחרון)|(?:ה|ו)(?:שני|שלישי|רביעי|אחרון)|second|third|fourth|last').test(s), again = ordinal || word('שוב|גם|אותו (?:משקל|דבר)|כנל|same|again|another|also').test(s) || /(?:^|\s)עוד \d/.test(s) || AGAIN.test(plain);
  const log = (weight: number | null, list: (SetSpec | null)[]): Intent | null => {
    if (!list.length || list.some((x) => !x)) return null; let sets = list as SetSpec[]; if (times > 1 && sets.length === 1) sets = Array.from({ length: times }, () => ({ ...sets[0]! })); if (sets.length > 6) return null;
    if (partials) sets = sets.map((x, i) => (i === sets.length - 1 ? { ...x, partials } : x));
    return { type: 'log', exercise, ambiguous, muscles, weight, reps: sets.map((x) => x.reps), sets, partials, side, rir, failure, warmup, eachSide, load, again, approx };
  };
  const specs = (x: string) => (x.match(new RegExp(R, 'g')) ?? []).map(setSpec);
  const fix = (weight: number | null, r: SetSpec | null): Intent => ({ type: 'edit', weight, reps: r?.reps ?? null, ...(r?.partials ? { partials: r.partials } : {}), ...(r?.repsMax ? { repsMax: r.repsMax } : {}) });

  const isEdit = word('תקן|תתקן|טעות|טעיתי|תשנה|לתקן|התכוונתי|fix|correct|change|i meant').test(plain) || /^(?:לא|no|nope)(?: \d| זה היה| it was)/.test(t);
  // "3x10 ב-60": sets × reps at a load. "5 חזרות ב-115": reps first.
  if ((m = s.match(new RegExp(`(?<![\\d.])([1-6]) ?[x×*] ?(${R}) (?:ב|עם|at|with|@) ?(\\d+(?:\\.\\d+)?) ?(kg|lb)?`, 'u')))) { times = +m[1]!; return log(w(+m[3]!, m[4]), [setSpec(m[2]!)]); }
  if ((m = s.match(new RegExp(`(?<![\\d.])(${R}) ?(חזרות|reps?)? ?(?:ב|עם|של|at|with|of|@) ?(\\d+(?:\\.\\d+)?) ?(kg|lb)?`, 'u'))) && (m[2] || m[4])) return isEdit ? fix(w(+m[3]!, m[4]), setSpec(m[1]!)) : log(w(+m[3]!, m[4]), [setSpec(m[1]!)]);
  const wr = s.match(new RegExp(`(?<![\\d.~])(\\d+(?:\\.\\d+)?) ?(kg|lb)? ?(?:x|×|\\*|ל|על|for|by|times) ?(${R})((?: ?(?:ו|and|x|,|ואז|then)? ?${R})*)(?![\\d.~]| ?(?:kg|lb))`, 'u'));
  if (wr) { const list = [setSpec(wr[3]!), ...specs(wr[4]!)]; return isEdit ? (list[0] ? fix(w(+wr[1]!, wr[2]), list[0]) : null) : log(w(+wr[1]!, wr[2]), list); }
  const unit = s.match(/(\d+(?:\.\d+)?) (kg|lb)/); const bare = unit ? s.replace(unit[0], ' ') : s; const nums = specs(bare);
  const pure: Intent = { type: 'log', exercise, ambiguous, muscles, weight: null, reps: [], sets: [], partials, side, rir, failure, warmup, eachSide, load, again: true, approx };
  if (AGAIN.test(plain)) return pure; // "עוד אחת" is another set, not one rep
  if (isEdit && !unit) { const n = bare.match(/(?<![\d.~])\d+(?:\.\d+)?(?![\d.~])/g); if (n?.length === 1 && +n[0] > 30 && !/חזר|reps?/.test(bare)) return fix(w(+n[0]), null); } // nobody corrects a set to 112 reps
  if (/\d/.test(bare.replace(new RegExp(R, 'g'), ''))) return null; // a number that is not a plausible rep count
  if (isEdit) {
    if (unit) return fix(w(+unit[1]!, unit[2]), /(?:חזרות|חזרה|reps?)/.test(bare) ? nums[0] ?? null : null);
    if (nums.length !== 1 || !nums[0]) return null; const said = /(?:חזרות|חזרה|reps?)/.test(bare); return !said && nums[0].reps > 40 && !nums[0].partials ? fix(w(nums[0].reps), null) : fix(null, nums[0]);
  }
  if (unit) return nums.length ? log(w(+unit[1]!, unit[2]), nums) : null;
  if (!nums.length) return (ids.length || muscles.length) && AGAIN.test(s) ? pure : null;
  // "חזה עליון 115 5 5": first number is the load, the rest are reps. Only when an exercise was named. "פרפר 7 6" could be either, so both readings go on and the coach asks.
  if ((ids.length || muscles.length || load) && nums.length >= 2 && nums[0] && nums[1] && nums[0].reps > nums[1].reps && !/חזרות|reps?/.test(bare)) { const first = Number(bare.match(/\d+(?:\.\d+)?/)![0]); const asLoad = log(w(first), nums.slice(1)); if (first > 30 || !Number.isInteger(first) || load || asLoad?.type !== 'log') return asLoad; const asReps = log(null, nums); return asReps?.type === 'log' ? { ...asReps, maybe: { weight: asLoad.weight!, sets: asLoad.sets } } : asLoad; }
  if (/(?:חזרות|חזרה|reps?)/.test(bare) || again || eachSide || side !== 'both' || word('(?:ה)?(?:סט )?(?:ה)?(?:ראשון)|first').test(s) || (times > 1 && nums.length === 1) || /^\s*\d+(?:\.5)?(?:\s*\/\s*\d+(?:\.5)?)+\s*$/.test(input)) return log(null, nums);
  return null;
}

/* ------------------------------------------------- questions and requests */
export interface Part { name: string; fraction: number | null; grams: number | null }
export interface Fix { ids: string[]; muscles: Muscle[]; name: string; amount: number; unit: 'kg' | 'reps' | null; reps: number | null }
export type Ask =
  | { type: 'why_stuck' | 'why_reps' | 'advice' | 'rest' | 'warmup' | 'skip' | 'volume' | 'record'; ids: string[]; muscles: Muscle[] }
  | { type: 'correct'; parts: Fix[] }
  | { type: 'swap'; from: string[]; fromMuscles: Muscle[]; to: string[] }
  | { type: 'add'; ids: string[] }
  | { type: 'week'; days: number } | { type: 'improve' } | { type: 'short' } | { type: 'feel'; level: 'good' | 'ok' | 'bad' }
  | { type: 'compare_goals' } | { type: 'delete_set' } | { type: 'today_food'; left?: boolean } | { type: 'load_feel'; heavy: boolean } | { type: 'nudge'; by: number | null; to: number | null; lb: boolean } | { type: 'help' } | { type: 'missed' }
  | { type: 'portion'; parts: Part[] }
  | { type: 'prefer'; ids: string[]; like: boolean } | { type: 'prefer_reps'; min: number; max: number }
  | { type: 'pain'; urgent: boolean; ids: string[]; muscles: Muscle[] };

/** Requests other than logging. Kept apart from `parse` so that a question can never write a set. */
export function parseAsk(input: string, aliases: Alias[]): Ask | null {
  const n = normalize(ranges(input)); const t = clean(input); const on = () => { const x = target(n, aliases); return { ids: x.ids, muscles: x.muscles }; };
  // Safety first: these outrank everything else in the sentence.
  if (word('(?:כאב|כאבים|לחץ) (?:חזק |חד )?(?:ב|ה)?חזה|התעלפתי|(?:כמעט |עומד )התעלף|לא מצליח(?:ה)? לנשום|קוצר נשימה|נימול|chest pain|faint(?:ed|ing)?|cant breathe|short(?:ness)? of breath|numb(?:ness)?').test(n) || (word('כואב|כאב').test(n) && word('(?:ב|ה|בה)?חזה').test(n) && word('לחץ|לוחץ|מקרין|נשימה').test(n))) return { type: 'pain', urgent: true, ids: [], muscles: [] };
  if (word('כואב|כואבת|כאב|כאבים|נתפס|נתפסה|נקרע|hurts?|pain|painful|tweaked').test(n) && !word('שרירים|soreness').test(n)) return { type: 'pain', urgent: false, ...on() };

  if (word('(?:תמחק|מחק|למחוק|תוריד|delete|remove) (?:את )?(?:(?:ה)?סט (?:ה)?אחרון|(?:the |my )?last set)').test(n)) return { type: 'delete_set' };
  if (word('תקוע|תקועה|נתקעתי|לא (?:גדלה?|גדלים|גדלות|משתפרת?|מתחזקת?|מתקדם|מתקדמת|עולה|מצליח להתקדם)|plateau(?:ed)?|stuck|stall(?:ed|ing)?|not (?:progressing|growing)').test(n)) return { type: 'why_stuck', ...on() };
  if (word('למה|מדוע|why').test(n) && word('טווח|חזרות|rep range|reps').test(n)) return { type: 'why_reps', ...on() };
  if (word('[בל]?(?:ה)?(?:מסה|עלייה)|bulk(?:ing)?|gain(?:ing)?').test(n) && word('[בל]?(?:ה)?(?:ניטרלי|תחזוקה|שמירה|חיטוב)|maintenance|maintain|cut(?:ting)?').test(n) || (word('[בל]?(?:ה)?חיטוב|cut(?:ting)?').test(n) && word('[בל]?(?:ה)?(?:ניטרלי|תחזוקה|שמירה)|maintenance').test(n))) return { type: 'compare_goals' };
  if (word('פספסתי|החמצתי|פיספסתי|לא הספקתי|לא התאמנתי|missed|didnt (?:train|work ?out)').test(n) && word('(?:ה)?אימון|אימונים|יום|להתאמן|אתמול|השבוע|workouts?|sessions?|day|yesterday').test(n)) return { type: 'missed' };
  if (!/\d/.test(t) && word('(?:אני )?(?:עייף|עייפה|(?:חלש|חלשה) היום|מותשת?|גמורה?|סחוטה?|בלי כוח)|אין לי כוח|ישנתי (?:רע|גרוע|לא טוב|מעט)|tired|exhausted|slept (?:badly|poorly)').test(n)) return { type: 'feel', level: 'bad' };
  if (!/\d/.test(t) && word('(?:מה|איפה|במה) (?:כדאי|אפשר|צריך|עוד|אני יכולה?)? ?(?:לי )?(?:לשפר|להשתפר)|(?:מה|על מה) (?:כדאי |צריך )?(?:לי )?(?:לעבוד|להתמקד|לשים דגש)|במה (?:כדאי )?להתמקד|(?:הכי|ה)? ?(?:חלש|חלשה)|נקודות? (?:ה)?(?:חולשה|תורפה)|איך אני (?:מתקדם|מתקדמת|בהתקדמות|עומדת?)|אני (?:מתקדם|מתקדמת)|(?:ה)?צעד הבא|what (?:should|can|could) i (?:improve|work on|focus on|do better)|how am i (?:doing|progressing)|weak(?:est)? (?:points?|spots?)|(?:my )?next step|am i (?:progressing|improving)').test(n) && !on().ids.length && !on().muscles.length) return { type: 'improve' };
  if (word('(?:ה)?שיא|(?:ה)?שיאים|הכי הרבה שהרמתי|pr|personal best|my (?:best|record|max)').test(n) && !/\d/.test(t)) return { type: 'record', ...on() };
  if (word('השבוע|this week').test(n)) {
    const d = word('יומיים').test(n) ? 2 : word('יום אחד|יום 1|one day|פעם אחת').test(n) ? 1 : +(t.match(/([1-6]) (?:ימים|אימונים|פעמים|days|workouts|sessions|times)/)?.[1] ?? 0);
    if (d && word('רק|יש לי|אפשר|מספיק|יכול|יכולה|only|just|have|can').test(n) && !word('עשיתי|התאמנתי|did|trained').test(n)) return { type: 'week', days: d };
  }
  if (word('כמה זמן|how long').test(n) && word('לחכות|להמתין|בין (?:ה)?סטים|between sets|wait').test(n)) return { type: 'rest', ...on() };
  // Before volume: “how long to rest between sets” has “sets” in it too.
  if (word('כמה (?:זמן )?(?:לנוח|מנוחה)|how long (?:should i |do i |to |do i need to )?rest').test(n) && !word('לאכול|אוכל|חלבון|קלוריות|פחמימות|שומן|protein|calories|eat').test(n)) return { type: 'rest', ...on() };
  if (word('כמה').test(n) && word('סטים').test(n) || (word('how many').test(n) && word('sets').test(n))) return { type: 'volume', ...on() };
  if (word('(?:ת|ל?ה)עלה|תעלי|להעלות|תעביר|תוסיף|תוסיפי|להוסיף|תוריד|תורידי|להוריד|raise|increase|add|lower|drop|reduce').test(n) && word('(?:[הבל]|ב?ה)?משקל|קג|קילו|kg|lb|lbs|weight|load').test(n) && !word('סטים?|sets?|חזרות|reps?').test(n)) {
    const said = saidNumbers(input); const down = word('תוריד|תורידי|להוריד|lower|drop|reduce').test(n); const abs = /(?:^| )(?:ל ?|to )\d/.test(numerals(n));
    if (said.length === 1 && said[0]! > 0) return { type: 'nudge', by: abs ? null : down ? -said[0]! : said[0]!, to: abs ? said[0]! : null, lb: word('lbs?').test(n) };
  }
  if (word('כמה|how much').test(n) && word('נשאר|נשארו|left').test(n) && word('לאכול|אוכל|eat|food|קלוריות|calories|חלבון|protein').test(n)) return { type: 'today_food', left: true };
  if (word('מה אכלתי|what did i eat|what have i eaten').test(n)) return { type: 'today_food' };
  if ((word('כמה|נשאר|נשארו').test(n) && word('קלוריות|חלבון|אכלתי|פחמימות|שומן').test(n)) || (word('how (?:much|many)').test(n) && word('calories|protein|eat(?:en)?|ate').test(n) && word('today|left').test(n))) return word('לאכול|[בל]?מסה|[בל]?חיטוב|should').test(n) && !word('היום|נשאר').test(n) ? { type: 'compare_goals' } : { type: 'today_food' };
  if (word('כמה|מה').test(n) && word('חימום|להתחמם|warm ?up').test(n) || word('what(?:s| is)? (?:the |my )?warm ?up|how (?:do i|should i) warm ?up').test(n)) return { type: 'warmup', ...on() };
  if (word('כמה|how long').test(n) && word('לנוח|מנוחה|rest').test(n)) return { type: 'rest', ...on() };
  if (word('כמה (?:לשים|להעמיס|להרים|קילו לשים)|(?:איזה|באיזה|מה) (?:ה)?משקל|להעלות (?:ב)?משקל|what weight|how (?:heavy|much weight)|should i (?:go up|add weight)').test(n)) return { type: 'advice', ...on() };

  const fixes = corrections(input, aliases); if (fixes) return { type: 'correct', parts: fixes };
  if (word('(?:ה)?(?:מכונה|מתקן|ספסל|מוט) (?:תפוסה?|לא פנויה?|מקולקלת?|שבורה?)|תפוס|תפוסה|(?:machine|bench|rack) (?:is )?(?:taken|busy|broken|occupied)').test(n)) return { type: 'swap', from: on().ids, fromMuscles: on().muscles, to: [] };
  if (word('תחליף|להחליף|החלף|תחליפי|במקום|swap|replace|instead of').test(n)) {
    const swap = n.match(/(?:swap|replace) (.+?) (?:for|with|to) (.+)|(?:תחליף|תחליפי|להחליף|החלף) (?:את )?(.+?) (?:ל|ב|עם )(?=\S{2})(.+)/u), instead = n.match(/(.*?)(?:במקום|instead of) (.+)/u);
    const a = swap ? (swap[1] ?? swap[3])! : instead ? instead[2]! : n, b = swap ? (swap[2] ?? swap[4])! : instead ? instead[1]! : ''; const from = target(a, aliases);
    let to = b ? matchExercise(b, aliases).ids : []; let f = from; if (swap && !to.length) { to = []; f = target(n, aliases); }
    return { type: 'swap', from: f.ids, fromMuscles: f.muscles, to: to.filter((x) => !f.ids.includes(x)) };
  }
  if (word('דלג|תדלג|תדלגי|לדלג|מדלג|מדלגת|לוותר על|מוותרת? על|skip').test(n)) return { type: 'skip', ...on() };
  if (word('(?:אני )?(?:לא אוהב|לא אוהבת|שונא|שונאת|לא רוצה לעשות|hate|dont like|do not like)').test(n)) { const x = matchExercise(n, aliases); if (x.ids.length) return { type: 'prefer', ids: x.ids, like: false }; }
  if (word('(?:אוהב|אוהבת) (?:את )?|תרגיל מועדף|i (?:really )?(?:like|love)').test(n) || /אוהבת? /.test(n)) { const x = matchExercise(n, aliases); if (x.ids.length) return { type: 'prefer', ids: x.ids, like: true }; }
  if (word('מעדיף|מעדיפה|תזכור|prefer|remember').test(n)) { const r = t.match(/(\d+)~(\d+)/) ?? t.match(/(\d+) (?:to|עד) (\d+)/); if (r && +r[2]! <= 50) return { type: 'prefer_reps', min: +r[1]!, max: +r[2]! }; }
  if (word('תוסיף|תוסיפי|להוסיף|add').test(n) && !/\d/.test(t)) { const x = matchExercise(n, aliases); if (x.ids.length) return { type: 'add', ids: x.ids }; }
  // Last of the workout phrases: “too heavy, swap it” is a swap.
  if (!/\d/.test(numerals(n)) && word('כבד מדי|קל מדי|too heavy|too light').test(n) && !word('גוף|אני|body|i am|im').test(n)) return { type: 'load_feel', heavy: word('כבד מדי|too heavy').test(n) };
  const parts = portions(input); if (parts) return { type: 'portion', parts };
  if (word('(?:רק )?(?:חצי שעה|שעה|(?:1[05]|[2-5]\\d) דק(?:ות)?)|(?:half an hour|(?:1[05]|[2-5]\\d) min(?:utes)?)').test(n) && word('יש לי|רק|אין לי זמן|have|only|just').test(n) || word('אין לי (?:הרבה )?זמן|short on time|no time').test(n)) return { type: 'short' };
  if (word('עזרה|help|מה אתה יודע לעשות|what can you do').test(n)) return { type: 'help' };
  return null;
}

/** "לא, 70 ביד קדמית ו־45 בכתף" → one correction per named record. Null unless every number belongs to a name. */
function corrections(input: string, aliases: Alias[]): Fix[] | null {
  const n = normalize(ranges(input)); if (!/^(?:לא|no|nope|sorry|סליחה)(?= )/.test(n) && !word('תקן|תתקן|טעות|טעיתי|תשנה|לתקן|התכוונתי|fix|correct|change|i meant').test(n)) return null;
  const s = clean(input).replace(/^(?:לא|no|nope|סליחה|sorry) /, '').replace(new RegExp(`${B}(?:תקן|תתקן|טעות|טעיתי|תשנה|לתקן|התכוונתי|fix|correct|change|i meant|זה היה|היה|it was)${E}`, 'gu'), ' ').replace(/\s+/g, ' ').trim();
  const found = [...s.matchAll(new RegExp(`(?<![\\d.~])(\\d+(?:\\.\\d+)?)( kg| lb| חזרות| reps?)?(?: ?(?:ל|x|for) ?(${R}))?`, 'gu'))]; if (!found.length) return null;
  const before = s.slice(0, found[0]!.index).trim(); const nameFirst = !!before && (() => { const x = target(before, aliases); return x.ids.length + x.muscles.length > 0; })();
  const out: Fix[] = [];
  for (let i = 0; i < found.length; i++) {
    const f = found[i]!; const text = nameFirst ? s.slice(i ? found[i - 1]!.index! + found[i - 1]![0].length : 0, f.index) : s.slice(f.index! + f[0].length, found[i + 1]?.index ?? s.length);
    const x = target(text, aliases); if (!x.ids.length && !x.muscles.length) return null;
    const lb = f[2] === ' lb'; const reps = f[3] ? setSpec(f[3])?.reps ?? null : null;
    out.push({ ids: x.ids, muscles: x.muscles, name: text.trim().replace(/^(?:ו )?(?:[בל] )?|(?: ו)$/gu, '').trim(), amount: lb ? Math.round(+f[1]! * LB * 100) / 100 : +f[1]!, unit: f[2] ? (/kg|lb/.test(f[2]) ? 'kg' : 'reps') : reps !== null ? 'kg' : null, reps });
  }
  return out;
}

const FRACTIONS: [string, number][] = [['שלושה רבעים|שלושת רבעי|three quarters', 0.75], ['שני שליש(?:ים)?|two thirds', 0.67], ['חצי|מחצית|half', 0.5], ['שליש|a? ?third', 0.33], ['רבע|a? ?quarter', 0.25], ['בלי|ללא|לא אכלתי|without|no', 0], ['(?:את )?(?:ה)?כל|all|whole|the whole', 1]];
/** "חצי אורז, כל העוף ובלי רוטב" → how much of each served item was eaten. Null when no share is mentioned. */
export function portions(input: string): Part[] | null {
  const s = input.toLowerCase().normalize('NFC').replace(/[״”"!.?]/g, ' ').replace(/(\d),(\d)/g, '$1.$2'); const left = word('השארתי|נשאר(?:ה|ו)?(?: לי)?|left').test(s);
  if (word('שתיתי|drank|ישנתי').test(s)) return null; let shares = 0;
  const parts = s.split(/,|\n|\+|\s(?:and|but|אבל)\s|\sו-?(?=(?:את )?(?:ה)?(?:חצי|כל|בלי|ללא|רבע|שליש|שני שליש|שלושה רבעים|לא )|\d)/u).flatMap((raw): Part[] => {
    let p = ` ${raw} `.replace(/\s(?:אכלתי|השארתי|נשאר(?:ה|ו)?|לי|היום|i|ate|left|had|עכשיו)(?=\s)/gu, ' ').replace(/\s(?:אכלתי|השארתי)(?=\s)/gu, ' ').trim(); if (!p) return []; let fraction: number | null = null, grams: number | null = null;
    const g = p.match(/(\d+(?:\.\d+)?)\s*(?:גרם|גר'?|g|grams?)(?![\p{L}])/u), pct = p.match(/(\d{1,3})\s*%/);
    if (g) { grams = +g[1]!; p = p.replace(g[0], ' '); } else if (pct && +pct[1]! <= 100) { fraction = +pct[1]! / 100; p = p.replace(pct[0], ' '); }
    else for (const [re, v] of FRACTIONS) { const m = p.match(new RegExp(`^(?:את )?(?:${re})(?=\\s)`, 'u')); if (m) { fraction = v; p = p.slice(m[0].length); break; } }
    if (raw.includes('לא אכלתי')) fraction = 0;
    if (fraction !== null) { shares++; if (left) fraction = Math.round((1 - fraction) * 100) / 100; }
    const name = p.replace(/^\s*(?:של|את|of|the|from)\s+/u, '').replace(/^\s*(?:the)\s+/, '').replace(/\s+/g, ' ').trim().replace(/^מה(?=[\u05d0-\u05ea]{2})/u, '').replace(/^ה(?=[\u05d0-\u05ea]{3})/u, '');
    return name.length >= 2 || (fraction !== null && !name) ? [{ name, fraction, grams }] : [];
  });
  return shares && parts.length ? parts : null;
}

const FOOD_NUM: [string, string][] = [['שלושת רבעי|שלושה רבעים|three quarters(?: of)?', '0.75'], ['חצי|half(?: an?| of)?', '0.5'], ['רבע|(?:a )?quarter(?: of)?(?: an?)?', '0.25'], ['אחת|אחד|one', '1'], ['שתי|שני|שתיים|שניים|two', '2'], ['שלוש|שלושה|שלושת|three', '3'], ['ארבע|ארבעה|ארבעת|four', '4'], ['חמש|חמישה|five', '5'], ['שש|שישה|six', '6'], ['שבע|שבעה|seven', '7'], ['שמונה|eight', '8'], ['תשע|תשעה|nine', '9'], ['עשר|עשרה|ten', '10']];
const SHARE: Record<string, number> = { חצי: 0.5, רבע: 0.25, שליש: 0.33 };
const FOOD_UNIT = 'כוסות|כוס|כפות|כף|כפיות|כפית|פרוסות|פרוסה|יחידות|יחידה|גביע|מנות|מנה|cups?|tbsp|tsp|slices?|pieces?|servings?';
/** Everyday words that begin with the letter vav, so "and" is not cut out of them. */
const VAV_WORDS = '(?:וו?א?פל(?:ים)?|וניל|ויטמין|ויטמינים|ורוד(?:ה|ים|ות)?|ויסקי|וו?דקה|ווק|וינר|ויניגרט|וו?סאבי)(?![\\p{L}])';
/** "200 גרם חזה עוף ו-2 ביצים" → structured items. Values come later from a food database, never from here. */
export function parseFood(input: string): { name: string; grams: number | null; count: number | null; unit: string | null }[] {
  const said = input.toLowerCase().replace(/[״”"]/g, '"').replace(/(\d),(\d)/g, '$1.$2').replace(/([,\n+])/g, ' $1 ').replace(new RegExp(`${B}(?:היום|אכלתי|שתיתי|i|ate|had|drank|today|בצהריים|בערב|בבוקר|עכשיו|now)${E}`, 'gu'), ' ')
    .replace(new RegExp(`${B}(ו?)(?:שלושת|שלושה) (?:רבעי|רבעים)${E}`, 'gu'), '$10.75').replace(new RegExp(`${B}(ו?)(?:שתי|שני)(?=\\s)`, 'gu'), '$12');
  const s = numerals(said.replace(/[^\S\n]+/g, ' ')).replace(/(?<=^|\s)ו (?=\d)/g, 'ו')
    // "כוס וחצי אורז", "פיתה וחצי": the part belongs to the word before it.
    .replace(new RegExp(`${B}(\\d+ )?(${FOOD_UNIT}) ו(חצי|רבע|שליש)${E}`, 'gu'), (_, n: string | undefined, u: string, f: string) => `${(n ? +n : 1) + SHARE[f]!} ${u}`)
    .replace(/(?<=^|[,\n+]|\s(?:עם|and|with)\s)\s*(\d+ )?([\p{L}]+) ו(חצי|רבע)(?=\s*(?:$|[,\n+]|\s(?:עם|with)\s|\sו))/gu, (_, n: string | undefined, w: string, f: string) => ` ${(n ? +n : 1) + SHARE[f]!} ${w}`);
  return s.split(new RegExp(`,|\\n|\\+|\\s(?:and|with|עם)\\s|\\sוגם\\s|\\s(?!${VAV_WORDS})ו-?(?=\\d|[א-ת]{2})`, 'u')).flatMap((part) => {
    let p = part.trim().replace(/^ו-?(?=\d)/, ''); if (!p) return [];
    for (const [re, v] of FOOD_NUM) { const lead = new RegExp(`^(?:${re})(?=\\s)`, 'u'); if (lead.test(p)) { p = p.replace(lead, v); break; } }
    p = p.replace(/^(\S+(?: \S+)?) (?:אחת|אחד|1)$/u, '1 $1');
    let grams: number | null = null, count: number | null = null, unit: string | null = null;
    let m = p.match(/(\d+(?:\.\d+)?)\s*(?:גרם|גר'?|ג'|grams?|gr?|מ"ל|מל|ml)(?![\p{L}])/u);
    if (m) { grams = +m[1]!; p = p.replace(m[0], ' '); }
    else if ((m = p.match(/^(\d+(?:\.\d+)?)\s+/u))) { count = +m[1]!; p = p.replace(m[0], ''); }
    const u = p.match(new RegExp(`^(${FOOD_UNIT})\\s+`, 'u')); if (u) { unit = u[1]!; p = p.replace(u[0], ''); count ??= 1; }
    const name = p.replace(/\s+/g, ' ').replace(/^(?:של|of|a|an)\s+/u, '').trim();
    return name.length >= 2 ? [{ name, grams, count, unit }] : [];
  });
}
