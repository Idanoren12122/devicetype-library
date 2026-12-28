import type { L10n, Muscle, Principles } from '../model';
import { L } from '../engine/util';

/** Ways of training a user can pick. They set editable principles; the planner still fits exercises to gear, limits and schedule. */
export interface Method { id: string; version: number; name: L10n; text: L10n; for: L10n; principles: Partial<Principles>; sourceIds: string[]; caution?: L10n }
export const METHODS: Method[] = [
  { id: 'evidence', version: 1, name: L('מותאם לפי המטרה', 'Matched to your goal'), text: L('סטים, חזרות וקרבה לכשל לפי המטרה והניסיון. הכול ניתן לעריכה.', 'Sets, reps and effort set by goal and experience. All editable.'), for: L('מתאים לרוב המתאמנים', 'Suits most people'), principles: {}, sourceIds: ['acsm-2026-position', 'pelland-2026-dose-response'] },
  { id: 'low-volume', version: 1, name: L('מעט סטים, עצימות גבוהה', 'Few sets, high effort'), text: L('שני סטי עבודה באותו משקל, 4–6 חזרות, עד כשל טכני. עולים במשקל רק כששני הסטים עוברים 6.', 'Two work sets at one load, 4–6 reps, to technical failure. Add load only when both sets beat 6.'), for: L('למתאמנים מנוסים עם מעט זמן', 'For experienced lifters short on time'),
    principles: { workSets: 2, repMin: 4, repMax: 6, rir: 0, minHoursBetweenDirect: 48, compoundFirst: true, scheduledDeload: false }, sourceIds: ['hermann-2025-single-set', 'robinson-2024-proximity', 'coleman-2024-deload', 'pelland-2026-dose-response'],
    caution: L('יעיל בזמן, אבל נפח שבועי נמוך מגדיל שריר בממוצע פחות מנפח בינוני. למתחילים עדיף להתחיל רחוק יותר מכשל.', 'Time-efficient, but low weekly volume grows less muscle on average than moderate volume. Beginners should start further from failure.') },
  { id: 'moderate', version: 1, name: L('נפח בינוני', 'Moderate volume'), text: L('שלושה סטים, 8–12 חזרות, חזרה אחת לפני כשל.', 'Three sets of 8–12, one rep short of failure.'), for: L('למי שנוח עם אימון ארוך יותר', 'If longer sessions are fine'), principles: { workSets: 3, repMin: 8, repMax: 12, rir: 1 }, sourceIds: ['schoenfeld-2017-volume', 'lopez-2021-load'] },
];
/** Muscles offered as priorities, grouped the way people talk about them. */
export const PRIORITY: Muscle[] = ['chest_upper', 'chest', 'upper_back', 'lats', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];
