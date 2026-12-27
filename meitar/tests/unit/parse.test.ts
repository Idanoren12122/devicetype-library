import { describe, expect, it } from 'vitest';
import { parse, parseFood } from '../../src/shared/engine/parse';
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
