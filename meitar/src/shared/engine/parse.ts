import type { SetLog } from '../model';
/** Offline natural-language logging. Only returns what was literally said; missing facts stay null. */

export type Intent =
  | { type: 'log'; exercise: string | null; ambiguous: string[]; weight: number | null; reps: number[]; partials: number; side: SetLog['side']; rir: number | null; failure: boolean; warmup: boolean }
  | { type: 'edit'; weight: number | null; reps: number | null }
  | { type: 'undo' } | { type: 'next' } | { type: 'start' } | { type: 'finish' }
  | { type: 'previous'; exercise: string | null }
  | { type: 'sleep'; minutes: number; question: boolean }
  | { type: 'body'; kg: number }
  | { type: 'water'; ml: number }
  | { type: 'food'; items: { name: string; grams: number | null; count: number | null; unit: string | null }[] };

export interface Alias { id: string; names: string[] }

export const normalize = (s: string) => s.toLowerCase().normalize('NFC').replace(/[\u0591-\u05c7]/g, '').replace(/[״”“"׳’'`]/g, '').replace(/[־–—-]/g, ' ').replace(/(\d),(\d)/g, '$1.$2').replace(/[?!,;:()]/g, ' ').replace(/\s+/g, ' ').trim();

const WORDS: Record<string, number> = { אחת: 1, אחד: 1, שתיים: 2, שתים: 2, שניים: 2, שלוש: 3, ארבע: 4, חמש: 5, שש: 6, שבע: 7, שמונה: 8, תשע: 9, עשר: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const B = '(?<![\\p{L}\\d.])', E = '(?![\\p{L}\\d])';
const word = (alt: string) => new RegExp(`${B}(?:${alt})${E}`, 'u');

export function matchExercise(text: string, aliases: Alias[]): { ids: string[]; rest: string } {
  const t = ` ${normalize(text)} `; let len = 0; let hits: { id: string; name: string }[] = [];
  for (const a of aliases) for (const raw of a.names) {
    const n = normalize(raw); if (n.length < 2 || n.length < len) continue;
    // allow Hebrew one-letter prefixes (ב/ה/ל/ו) in front of the name
    const i = t.search(new RegExp(`(?<=\\s)(?:[בהלו]{1,2})?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s)`, 'u')); if (i < 0) continue;
    if (n.length > len) { hits = []; len = n.length; }
    hits.push({ id: a.id, name: n });
  }
  const ids = [...new Set(hits.map((h) => h.id))];
  return { ids, rest: hits[0] ? t.replace(hits[0].name, ' ').trim() : t.trim() };
}

const take = (s: string, re: RegExp): [RegExpMatchArray | null, string] => { const m = s.match(re); return m ? [m, `${s.slice(0, m.index)} ${s.slice(m.index! + m[0].length)}`.replace(/\s+/g, ' ').trim()] : [null, s]; };
const LB = 0.45359237;

export function parse(input: string, aliases: Alias[], units: 'kg' | 'lb' = 'kg'): Intent | null {
  const question = /[?？]/.test(input) || word('למה|איך|כמה|האם|מה|why|how|should|what|when').test(normalize(input));
  let t = normalize(input);
  for (const [w, n] of Object.entries(WORDS)) t = t.replace(new RegExp(`${B}(ל)?${w}(?=\\s|$)`, 'gu'), (_m, l) => `${l ? 'ל ' : ''}${n}`);
  t = t.replace(/ל(?=\d)/g, 'ל ').replace(/(\d)\s*(?:קג|קילו(?:גרם)?|kgs?|kilos?)(?![\p{L}])/gu, '$1 kg').replace(/(\d)\s*(?:lbs?|pounds?|פאונד)(?![\p{L}])/gu, '$1 lb');

  if (word('בטל|תבטל|מחק|תמחק|undo|delete last|remove last').test(t) && t.split(' ').length <= 5) return { type: 'undo' };
  if (word('(?:ה)?תרגיל הבא|מה הבא|next exercise|whats next').test(t)) return { type: 'next' };
  if (word('סיימתי (?:את )?(?:ה)?אימון|סיים אימון|finish workout|end workout').test(t)) return { type: 'finish' };
  if (word('(?:ת)?התחל (?:את )?(?:ה)?אימון|להתחיל אימון|בוא נתחיל|start (?:the |my )?workout').test(t)) return { type: 'start' };

  if (word('ישנתי|slept').test(t)) {
    const m = t.match(/(\d+(?:\.\d+)?)(?: (?:שעות|שעה|hours?|h))?(?: ו ?(חצי|\d+))?/);
    if (m) { let h = +m[1]!; if (m[2] === 'חצי') h += 0.5; if (h > 0 && h <= 16) return { type: 'sleep', minutes: Math.round(h * 60), question }; }
    return null;
  }
  if (word('שקלתי|נשקלתי|משקל גוף|i weigh|weighed|body weight').test(t)) { const m = t.match(/(\d{2,3}(?:\.\d+)?)( lb)?/); if (m) return { type: 'body', kg: Math.round(+m[1]! * (m[2] || (units === 'lb' && !t.includes('kg')) ? LB : 1) * 10) / 10 }; return null; }
  if (word('שתיתי|drank').test(t) && word('מים|water|ליטר|כוס|כוסות|מל|ml|liters?|litres?|glass(?:es)?').test(t)) {
    const m = t.match(/(\d+(?:\.\d+)?)/); const half = word('חצי ליטר|half a? ?lit(?:er|re)').test(t); const v = half ? 0.5 : m ? +m[1]! : 1;
    const ml = word('ליטר|liters?|litres?|l').test(t) || half ? v * 1000 : word('כוס|כוסות|glass(?:es)?').test(t) ? v * 240 : v; return ml >= 20 && ml <= 5000 ? { type: 'water', ml: Math.round(ml) } : null;
  }
  if (word('אכלתי|שתיתי|ate|had|drank').test(t)) { const items = parseFood(input); return items.length ? { type: 'food', items } : null; }

  const { ids, rest } = matchExercise(t, aliases); const exercise = ids.length === 1 ? ids[0]! : null; const ambiguous = ids.length > 1 ? ids : [];
  if (word('[במה]?(?:פעם|אימון) (?:ה)?(?:שעברה|קודמת|קודם|שעבר)|last time|previous').test(t)) return { type: 'previous', exercise };
  if (question) return null;

  let s = ids.length ? rest : t; let m: RegExpMatchArray | null;
  [m, s] = take(s, /(\d+) (?:חזרות )?(?:חלקיות|partials?)/); const partials = m ? +m[1]! : 0;
  [m, s] = take(s, /rir (\d(?:\.\d)?)/); if (!m) [m, s] = take(s, /(\d) (?:ברזרבה|rir|in reserve)/); const rir = m ? +m[1]! : null;
  [m, s] = take(s, new RegExp(`${B}(?:עד |ל ?|to )?(?:כשל|failure)${E}`, 'u')); const failure = !!m;
  const side: SetLog['side'] = word('(?:יד |רגל |צד )?(?:ב|ה)?ימין|right').test(s) ? 'right' : word('(?:ב|ה)?שמאל|left').test(s) ? 'left' : 'both';
  const warmup = word('חימום|warm ?up').test(s);
  const w = (v: number, unit?: string) => Math.round(v * (unit === 'lb' || (!unit && units === 'lb') ? LB : 1) * 100) / 100;
  const base = { type: 'log' as const, exercise, ambiguous, partials, side, rir, failure, warmup };
  const ok = (r: number[]) => r.length > 0 && r.length <= 6 && r.every((x) => Number.isInteger(x) && x >= 0 && x <= 200);

  const isEdit = word('תקן|תתקן|טעות|תשנה|לתקן|fix|correct|change').test(s);
  const wr = s.match(/(\d+(?:\.\d+)?) ?(kg|lb)? ?(?:x|×|\*|ל|על|for|by|times) ?(\d+)((?: ?(?:ו|and|x|,)? ?\d+)*)(?![\d.]| ?(?:kg|lb))/u);
  if (wr) {
    const reps = [+wr[3]!, ...(wr[4]!.match(/\d+/g) ?? []).map(Number)]; if (!ok(reps)) return null;
    return isEdit ? { type: 'edit', weight: w(+wr[1]!, wr[2]), reps: reps[0]! } : { ...base, weight: w(+wr[1]!, wr[2]), reps };
  }
  const unit = s.match(/(\d+(?:\.\d+)?) (kg|lb)/); const nums = [...s.matchAll(/(?<![\d.])\d+(?:\.\d+)?/g)].map((x) => +x[0]);
  if (isEdit) { const r = s.match(/(\d+) (?:חזרות|חזרה|reps?)/); if (unit) return { type: 'edit', weight: w(+unit[1]!, unit[2]), reps: r ? +r[1]! : null }; return nums.length === 1 ? { type: 'edit', weight: null, reps: nums[0]! } : null; }
  if (unit) { const reps = nums.filter((_, i) => i !== nums.indexOf(+unit[1]!)); return ok(reps) ? { ...base, weight: w(+unit[1]!, unit[2]), reps } : null; }
  if (/\d ?(?:חזרות|חזרה|reps?)/.test(s) || word('גם|עוד|שוב|(?:ה)?(?:סט )?(?:ה)?(?:שני|ראשון|שלישי|אחרון)|אותו משקל|same|again|second|another|first|third').test(s)) return nums.length === 1 && ok(nums) ? { ...base, weight: null, reps: nums } : null;
  // "חזה עליון 115 5 5": first number is the load, the rest are reps. Only when an exercise was named.
  if (ids.length && nums.length >= 2 && nums[0]! > nums[1]! && ok(nums.slice(1))) return { ...base, weight: w(nums[0]!), reps: nums.slice(1) };
  return null;
}

/** "200 גרם חזה עוף ו-2 ביצים" → structured items. Values come later from a food database, never from here. */
export function parseFood(input: string): { name: string; grams: number | null; count: number | null; unit: string | null }[] {
  const s = input.toLowerCase().replace(/[״”"]/g, '"').replace(/(\d),(\d)/g, '$1.$2').replace(new RegExp(`${B}(?:היום|אכלתי|שתיתי|i|ate|had|drank|today|בצהריים|בערב|בבוקר|עכשיו|now)${E}`, 'gu'), ' ');
  return s.split(/,|\n|\+|\s(?:and|with|עם)\s|\sו-?(?=\d|חצי)|\sוגם\s/u).flatMap((part) => {
    let p = part.trim().replace(/^ו-?(?=\d)/, ''); if (!p) return [];
    let grams: number | null = null, count: number | null = null, unit: string | null = null;
    let m = p.match(/(\d+(?:\.\d+)?)\s*(?:גרם|גר'?|ג'|grams?|gr?|מ"ל|מל|ml)(?![\p{L}])/u);
    if (m) { grams = +m[1]!; p = p.replace(m[0], ' '); }
    else if ((m = p.match(/^(\d+(?:\.\d+)?|חצי|half)\s+/u))) { count = m[1] === 'חצי' || m[1] === 'half' ? 0.5 : +m[1]!; p = p.replace(m[0], ''); }
    const u = p.match(/^(כוסות|כוס|כפות|כף|כפיות|כפית|פרוסות|פרוסה|יחידות|יחידה|גביע|מנות|מנה|cups?|tbsp|tsp|slices?|pieces?|servings?)\s+/u); if (u) { unit = u[1]!; p = p.replace(u[0], ''); count ??= 1; }
    const name = p.replace(/\s+/g, ' ').replace(/^(?:של|of|a|an)\s+/u, '').trim();
    return name.length >= 2 ? [{ name, grams, count, unit }] : [];
  });
}
