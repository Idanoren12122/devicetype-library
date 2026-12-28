/**
 * Which model does which job. The app answers what it can on the device first (src/app/coach/brain.ts, the local food
 * table), so a call here is already the exception. Prices and the reasoning: docs/COSTS.md.
 * None of these choices has been compared on real conversations or photos yet; every one can be overridden in wrangler.jsonc.
 */

export type Task = 'quick' | 'deep' | 'meal' | 'scan';

const DEFAULTS: Record<Task, string> = {
  quick: 'claude-sonnet-5-6', // everyday questions and logging, with tools
  deep: 'claude-opus-5-6', // programs, plateaus and research: a wrong answer costs weeks
  meal: 'claude-haiku-5-5', // one sentence into a small fixed form, which the user then approves
  scan: 'claude-sonnet-5-6', // photos, also approved item by item
};
const OVERRIDE: Record<Task, 'COACH_QUICK_MODEL' | 'COACH_DEEP_MODEL' | 'MEAL_MODEL' | 'SCAN_MODEL'> = { quick: 'COACH_QUICK_MODEL', deep: 'COACH_DEEP_MODEL', meal: 'MEAL_MODEL', scan: 'SCAN_MODEL' };

type Settings = { [K in (typeof OVERRIDE)[Task] | 'COACH_MODEL']?: string };

export const modelFor = (env: Settings, task: Task) => env[OVERRIDE[task]] || env.COACH_MODEL || DEFAULTS[task];

const DEEP = /תוכנית|תכנית|לבנות לי|פיצול|מחזור אימונים|תקוע|תקיעות|לא מתקדם|פלטו|למה |מדוע|מחקר|ראיות|להשוות|השוואה|ניתוח|לנתח|לשפר|נקוד(?:ה|ת|ות) (?:ה)?(?:חולשה|תורפה)|כאב|כואב|פציעה|\b(?:program|routine|split|plan|plateau|stuck|stall(?:ed|ing)?|why|stud(?:y|ies)|research|evidence|compare|analy[sz]e|weak ?points?|pain|hurts?|injur(?:y|ed))\b/i;

type Message = { role: string; content: string | { type: string; [field: string]: unknown }[] };
/** What the person wrote in the conversation, without the app's own context block and tool results. */
const written = (m: Message) => (m.role !== 'user' ? '' : typeof m.content === 'string' ? m.content : m.content.map((b) => ('text' in b && typeof b.text === 'string' && !b.text.startsWith('<app_context') ? b.text : '')).join('\n'));

/**
 * Once a conversation has needed the stronger model it stays there. Switching back and forth would pay for a new prompt
 * cache each time and drop the reasoning of the round in progress.
 */
export const coachTask = (messages: Message[]): Task => (messages.some((m) => DEEP.test(written(m))) ? 'deep' : 'quick');
