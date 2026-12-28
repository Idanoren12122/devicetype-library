import { describe, expect, it } from 'vitest';
import { parse, parseAsk, parseFood, portions, saidNumbers } from '../../src/shared/engine/parse';
import { EXERCISES } from '../../src/shared/content/exercises';
const A = EXERCISES.map((e) => ({ id: e.id, names: [e.name.he, e.name.en, ...e.aliases] }));
const p = (s: string) => parse(s, A);
describe('natural language logging', () => {
  it.each<[string, object]>([
    ['עשיתי 115 קילו ל-5.', { exercise: null, weight: 115, reps: [5] }],
    ['גם השני 5', { weight: null, reps: [5] }],
    ['חזה עליון 115 ל-5', { exercise: 'incline-machine-press', weight: 115, reps: [5] }],
    ['חזה עליון 115 5 4', { exercise: 'incline-machine-press', weight: 115, reps: [5, 4] }],
    ['פרפר 90 ק״ג ל-6 ועוד 2 חלקיות', { exercise: 'pec-deck', weight: 90, reps: [6], partials: 2 }],
    ['22.5x8', { weight: 22.5, reps: [8] }], ['pec deck 90 for 6 to failure', { exercise: 'pec-deck', weight: 90, reps: [6], failure: true }],
    ['חמש חזרות', { weight: null, reps: [5] }], ['יד ימין 40 ל 8', { side: 'right', weight: 40, reps: [8] }], ['100 ל-5 rir 2', { rir: 2, reps: [5] }],
  ])('%s', (s, o) => expect(p(s)).toMatchObject({ type: 'log', ...o }));
  it('never logs from a question', () => { expect(p('למה אני לא מתקדם ביד הקדמית?')).toBeNull(); expect(p('כדאי לי לעשות 120 ל-5?')).toBeNull(); });
  it('other intents', () => {
    expect(p('ישנתי 4 שעות, לעשות אימון?')).toEqual({ type: 'sleep', minutes: 240, question: true }); expect(p('שקלתי 78.4')).toEqual({ type: 'body', kg: 78.4 }); expect(p('שתיתי חצי ליטר מים')).toEqual({ type: 'water', ml: 500 });
    expect(p('תתקן ל-6 חזרות')).toEqual({ type: 'edit', weight: null, reps: 6 }); expect(p('בטל')).toEqual({ type: 'undo' }); expect(p('מה התרגיל הבא?')).toEqual({ type: 'next' });
    expect(p('כמה עשיתי בפעם שעברה בפרפר?')).toEqual({ type: 'previous', exercise: 'pec-deck' });
  });
  it('gibberish and lone numbers are not guessed', () => { expect(p('115')).toBeNull(); expect(p('שלום')).toBeNull(); });
  it('food text', () => expect(parseFood('אכלתי 200 גרם חזה עוף, 2 ביצים ו-1 כוס אורז')).toEqual([{ name: 'חזה עוף', grams: 200, count: null, unit: null }, { name: 'ביצים', grams: null, count: 2, unit: null }, { name: 'אורז', grams: null, count: 1, unit: 'כוס' }]));
});

const ask = (s: string) => parseAsk(s, A);
describe('more ways to say it', () => {
  it.each<[string, object]>([
    ['115 קילו ל־5', { weight: 115, reps: [5] }], ['מאה וחמש עשרה ל חמש', { weight: 115, reps: [5] }], ['שש חזרות', { reps: [6] }], ['100 ל 5–6', { weight: 100, sets: [{ reps: 5, repsMax: 6, partials: 0 }] }], ['100 ל 5.5', { weight: 100, sets: [{ reps: 5, repsMax: null, partials: 1 }] }],
  ])('%s', (s, o) => expect(p(s)).toMatchObject({ type: 'log', ...o }));
  it.each(['82 על 8, עוברים לתרגיל הבא', '82 על 8 ועובר לתרגיל הבא', '82 על 8, עוברים הלאה'])('a set said together with moving on is still a set: %s', (s) => expect(p(s)).toMatchObject({ type: 'log', weight: 82, reps: [8] }));
  it.each(['הערה לאימון הבא להוריד משקל', 'תעלה את המשקל לאימון הבא', 'תוסיף סט לאימון הבא'])('a remark about the next workout does not move on: %s', (s) => expect(p(s)?.type).not.toBe('next'));
  it.each(['מה האימון הבא?', 'מה התרגיל הבא?', 'next workout'])('next: %s', (s) => expect(p(s)).toEqual({ type: 'next' }));
  it.each<[string, object]>([
    ['יש לי רק יומיים השבוע', { type: 'week', days: 2 }], ['למה אני תקוע ביד קדמית?', { type: 'why_stuck', muscles: ['biceps'] }], ['כמה לאכול במסה לעומת ניטרלי?', { type: 'compare_goals' }], ['למה אתה ממליץ על טווח החזרות הזה?', { type: 'why_reps' }],
    ['תמחק את הסט האחרון', { type: 'delete_set' }], ['לא, 70 ביד קדמית ו־45 בכתף', { type: 'correct', parts: [{ amount: 70, muscles: ['biceps'] }, { amount: 45 }] }], ['יש לי לחץ בחזה', { type: 'pain', urgent: true }], ['כמה לנוח?', { type: 'rest' }],
  ])('%s', (s, o) => expect(ask(s)).toMatchObject(o));
  it('a finished fact about this week is not a request to change the plan', () => expect(ask('התאמנתי רק 2 אימונים השבוע')).toBeNull());
  it('shares of a meal', () => expect(portions('אכלתי חצי אורז, כל העוף ובלי רוטב')).toMatchObject([{ name: 'אורז', fraction: 0.5 }, { name: 'עוף', fraction: 1 }, { name: 'רוטב', fraction: 0 }]));
  it('numbers the user really said', () => { const n = [...saidNumbers('115 ל־5')]; expect(n).toEqual(expect.arrayContaining([115, 5])); expect(n).not.toContain(200); });
});

describe('neighbouring phrases do not take each other over', () => {
  it.each([['כבד מדי, תחליף תרגיל', 'swap'], ['swap bench press, it is too heavy', 'swap'], ['too heavy, skip it', 'skip'], ['הסט האחרון היה קל מדי, איזה משקל עכשיו?', 'advice'], ['המשקל כבד מדי', 'load_feel'], ['too light', 'load_feel'],
    ['כמה חלבון ביום מנוחה', 'today_food'], ['כמה חלבון ביום מנוחה?', 'today_food'], ['כמה סטים לחזה בלי מנוחה', 'volume'], ['כמה סטים לחזה', 'volume'], ['כמה לנוח בין סטים?', 'rest'], ['כמה מנוחה בין הסטים?', 'rest'], ['how long to rest between sets', 'rest'], ['כמה לנוח?', 'rest']])('%s → %s', (x, type) => { expect(ask(x)?.type).toBe(type); });
  it('calories on a rest day are about food', () => { expect(ask('כמה קלוריות לאכול ביום מנוחה')?.type).not.toBe('rest'); });
});
