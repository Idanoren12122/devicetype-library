/**
 * Live search for studies the built-in library does not have. Results are shown as new, unreviewed evidence: they are
 * never added to SOURCES and no engine rule or program change can rest on them.
 */
import { z } from 'zod';

export const NewStudy = z.object({
  pmid: z.string().regex(/^\d{1,9}$/), doi: z.string().max(200).nullable(), title: z.string().min(1).max(500), authors: z.string().min(1).max(300),
  year: z.number().int().min(1900).max(2100), journal: z.string().max(200), kind: z.enum(['meta_analysis', 'systematic_review', 'rct']),
  /** The authors' own closing words, copied from the abstract. Never rewritten. */
  conclusion: z.string().max(900),
});
export type NewStudy = z.infer<typeof NewStudy>;
export const NewStudies = z.object({ studies: z.array(NewStudy).max(12), query: z.string() });

/** Hebrew has almost no literature of its own, so common training words are turned into the terms papers use. Longest first. */
const TERMS: [RegExp, string][] = [
  [/טווח(?:י)? (?:ה)?חזרות|מספר חזרות/g, 'repetition range'], [/טווח(?:י)? (?:ה)?תנועה/g, 'range of motion'], [/(?:זמן|זמני) (?:ה)?מנוחה|מנוחה בין סטים/g, 'rest interval'], [/קרוב(?:ה)? לכשל|לכשל|כשל/g, 'failure'],
  [/נפח (?:ה)?אימונים|נפח/g, 'volume'], [/תדירות/g, 'frequency'], [/(?:אימוני|אימון) (?:ה)?כוח/g, 'resistance training'], [/היפרטרופיה|מסת (?:ה)?שריר|בניית שריר|גדילת שריר/g, 'hypertrophy'], [/כוח/g, 'strength'],
  [/חלבון/g, 'protein'], [/קריאטין/g, 'creatine'], [/קפאין/g, 'caffeine'], [/פחמימות/g, 'carbohydrate'], [/גירעון(?: קלורי)?/g, 'energy deficit'], [/עודף קלורי/g, 'energy surplus'], [/צום/g, 'fasting'],
  [/שינה/g, 'sleep'], [/התאוששות/g, 'recovery'], [/חימום/g, 'warm-up'], [/מתיחות/g, 'stretching'], [/דילואד/g, 'deload'], [/אירובי|קרדיו/g, 'aerobic'], [/סופר ?סטים?/g, 'superset'], [/אומגה ?3/g, 'omega-3'],
  [/ירידה במשקל|הרזיה/g, 'weight loss'], [/חיטוב|הרכב (?:ה)?גוף/g, 'body composition'], [/סקוואט/g, 'squat'], [/לחיצת חזה/g, 'bench press'], [/דדליפט/g, 'deadlift'], [/חזה/g, 'chest'], [/גב/g, 'back'], [/כתפיים/g, 'shoulder'], [/רגליים/g, 'leg'], [/ישבן/g, 'gluteus'], [/ברך/g, 'knee'], [/אלכוהול/g, 'alcohol'],
];
const STOP = new Set('a an and are as at be best better can compare compared different do does effect effects for from how i in is it me more my of on or per research should studies study than the there to versus vs what which why with you your'.split(' '));

/** English search words, or null when nothing searchable is left. Only topic words survive: no numbers of the user, no names in Hebrew. */
export function researchQuery(text: string): string | null {
  let s = ` ${text.normalize('NFC')} `; const found: string[] = [];
  for (const [he, en] of TERMS) s = s.replace(new RegExp(`(^|[^\\u05d0-\\u05ea])[והבלמש]{0,2}(?:${he.source})(?![\\u05d0-\\u05ea])`, 'gu'), (_m, before: string) => { found.push(en); return `${before} `; });
  const latin = s.toLowerCase().replace(/\S*@\S*/g, ' ').match(/[a-z][a-z0-9-]*[a-z0-9]/g) ?? [];
  const words = [...new Set([...found.join(' ').split(' '), ...latin].filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 7);
  return words.length ? words.join(' ').slice(0, 100) : null;
}
