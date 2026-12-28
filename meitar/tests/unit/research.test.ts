import { describe, expect, it } from 'vitest';
import { checkNew } from '../../src/app/coach/ai';
import { type NewStudy, researchQuery } from '../../src/shared/research';
import { coachTask, modelFor } from '../../src/worker/ai-models';

const study: NewStudy = { pmid: '401', doi: '10.1000/x401', title: 'T', authors: 'Núñez A, Cohen B', year: 2025, journal: 'J', kind: 'rct', conclusion: 'C' };

describe('research search words', () => {
  it.each([
    ['מה המחקר אומר על זמן מנוחה בין סטים והיפרטרופיה', 'rest interval hypertrophy'], ['נפח לחזה', 'volume chest'], ['Is creatine better than protein?', 'creatine protein'],
    ['אני שוקל 83.5 ורוצה לדעת על שינה', 'sleep'], ['me@home.com sleep', 'sleep'], ['טווח חזרות', 'repetition range'],
  ])('%s', (text, out) => expect(researchQuery(text)).toBe(out));
  it('has nothing to send without a topic', () => { for (const x of ['', 'שלום', '83 100', 'a the']) expect(researchQuery(x)).toBeNull(); });
  it('does not read a word inside another', () => expect(researchQuery('הגבינה והכוחות')).toBeNull());
});

describe('citations of new studies', () => {
  it('count only when the search on this device returned them', () => {
    const r = checkNew(['Nunez 2025', 'Nunez 2024', 'PMID: 401', 'PMID 999', '10.1000/x401', 'Smith 2025'], [study]);
    expect(r.known).toEqual([study]); expect(r.unknown).toEqual(['Nunez 2024', 'PMID 999', 'Smith 2025']);
  });
});

describe('model by task', () => {
  const ask = (text: string) => ({ role: 'user' as const, content: text });
  it('keeps the dear model for the questions that need it', () => {
    for (const x of ['80 על 8', 'תרשום לי 3 סטים', 'what is next', 'מה אכלתי היום']) expect(coachTask([ask(x)]), x).toBe('quick');
    for (const x of ['תבנה לי תוכנית', 'למה אני תקוע בלחיצה', 'מה אומר המחקר על מנוחה', 'why did my bench stall?', 'כואב לי הברך']) expect(coachTask([ask(x)]), x).toBe('deep');
  });
  it('stays with it for the rest of the conversation and ignores the app context', () => {
    expect(coachTask([ask('למה אני תקוע'), { role: 'assistant', content: 'x' }, ask('ok')])).toBe('deep');
    expect(coachTask([{ role: 'user', content: [{ type: 'text', text: '<app_context lang="en">\nprogram plan\n</app_context>' }, { type: 'text', text: '80x8' }] }])).toBe('quick');
    expect(coachTask([{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'program plan why' }] }])).toBe('quick');
  });
  it('can be set for one task or for all', () => {
    expect(modelFor({ COACH_MODEL: 'a' }, 'meal')).toBe('a'); expect(modelFor({ COACH_MODEL: 'a', MEAL_MODEL: 'b' }, 'meal')).toBe('b'); expect(modelFor({}, 'meal')).toMatch(/haiku/);
  });
});
