import type { FoodRef } from './calc';
import { type Doc, type Prep, type Word, prepFit, prepOf, normFood, queryWords, score, withoutPrep } from './text';

/** A food with everything matching needs, prepared once. */
export interface Indexed { ref: FoodRef; doc: Doc; prep: Prep | null }
export interface Wanted { names: string[]; preparation?: string; /** A complete dish: only a row for the whole dish will do, never one of its parts. */ whole?: boolean }
export interface Match { best: FoodRef | null; others: FoodRef[] }

/** Below this a hit shares words with the request without being the same food. */
const SAME = 12;
/** First clause of a description: "עוף בגריל עם עשבי תיבול" → "עוף בגריל". */
const head = (s: string) => s.split(/\s+(?:עם|ברוטב|בתוספת|with)\s+|[,(/]/)[0]!.trim();

/** Words that describe a serving, not a different food. */
const FILLER = /(?<=\s)(?:קצוצ|חתוכ|פרוס|מעורב|טרי|קטנ|גדול|בינוני|ביתי|chopped|sliced|mixed|fresh|diced)(?:ה|ימ|ות)?(?=\s|$)|^(?:chopped|sliced|mixed|fresh|diced|small|large)\s/g;
const plain = (s: string) => normFood(s).replace(FILLER, ' ').replace(/\s+/g, ' ').trim();

/** Finds the database row for a recognised or typed food. The way of cooking decides between rows, and a row that contradicts it is never the automatic choice. */
export function matchFood(want: Wanted, index: Indexed[], limit = 6): Match {
  const prep = prepOf(want.preparation ?? '') ?? want.names.map(prepOf).find((p) => p !== null) ?? null; const seen = new Map<string, { ref: FoodRef; s: number; clash: boolean }>();
  const tries: [string, number][] = want.names.flatMap((n) => (want.whole ? [[n, 0], [withoutPrep(n), 0], [plain(n), 0]] : [[n, 0], [withoutPrep(n), 0], [plain(n), 0], [head(n), -1], [withoutPrep(head(n)), -1]]) as [string, number][]); const done = new Set<string>();
  for (const [text, cost] of tries) {
    if (!text || done.has(text)) continue; done.add(text); const q: Word[] = queryWords(text); if (!q.length) continue;
    for (const x of index) {
      const s = score(q, x.doc, false); if (!s) continue; const fit = prepFit(prep, x.prep); const total = s + cost + fit * 5; const old = seen.get(x.ref.id);
      if (!old || total > old.s) seen.set(x.ref.id, { ref: x.ref, s: total, clash: fit < 0 });
    }
  }
  const list = [...seen.values()].sort((a, b) => b.s - a.s); const top = list.find((x) => !x.clash && x.s >= SAME) ?? null;
  return { best: top?.ref ?? null, others: list.filter((x) => x !== top).slice(0, limit).map((x) => x.ref) };
}
