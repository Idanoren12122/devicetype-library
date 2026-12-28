/** What every model call shares: the client, model settings, error mapping, quotas and the monthly spend ceiling. */
import Anthropic from '@anthropic-ai/sdk';
import { ApiError, intVar, type Ctx, type Env } from './env';

/* ------------------------------------------------------------------ client */

export const aiEnabled = (env: Env) => !!env.ANTHROPIC_API_KEY;

export const client = (env: Env) => {
  if (!aiEnabled(env)) throw new ApiError(503, 'ai_unavailable', 'AI is not configured on this server.');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 120_000 });
};

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export const effort = (value: string | undefined) => EFFORTS.find((e) => e === value) ?? 'low';

/** Settings shared by all calls. */
export function common(model: string) {
  // Models that tie thinking blocks to the exact conversation. After a deploy that edits the prompt or tools, an open
  // conversation should lose old reasoning, not fail with a 400 until the user starts over.
  const bindsThinking = /^claude-(?:opus|sonnet|haiku|fable)-5-\d/.test(model);
  const falls = !model.startsWith('claude-haiku'); // Haiku has no server-side fallback
  return {
    model,
    ...(falls ? { fallbacks: 'default' as const } : {}), // a declined request is retried on the model Anthropic recommends for it
    betas: [...(falls ? ['server-side-fallback-2026-07-01'] : []), ...(bindsThinking ? ['thinking-binding-controls-2026-08-01'] : [])],
    ...(bindsThinking ? { thinking: { type: 'adaptive' as const, block_binding: { prefix_mismatch_behavior: 'drop_block' as const } } } : {}),
  };
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new ApiError(504, 'ai_timeout', 'The AI service took too long. Try again.');
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    console.error(`anthropic status ${error.status}`); // never the message: it can quote the conversation
    if (error.status === 400 || error.status === 413) return new ApiError(400, 'ai_bad_request', 'The AI service refused this request.');
    if (error.status === 401 || error.status === 402 || error.status === 403) return new ApiError(503, 'ai_unavailable', 'AI is not configured correctly on this server.');
    if (error.status === 429 || error.status === 503 || error.status === 529) return new ApiError(503, 'ai_busy', 'The AI service is busy. Try again shortly.');
  } else {
    console.error(`anthropic ${error instanceof Error ? error.name : 'error'}`);
  }
  return new ApiError(502, 'ai_failed', 'The AI service did not answer.');
}

/** The call was given up on our side, so the provider may still have worked, and billed, for it. */
export const isCutOff = (error: unknown) => error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError;

/** The final text of a complete reply. Only `end_turn` guarantees output that matches the requested schema. */
export function lastText(response: Anthropic.Beta.Messages.BetaMessage) {
  return response.stop_reason === 'end_turn' ? response.content.findLast((b) => b.type === 'text')?.text : undefined;
}

/* ------------------------------------------------------------------ prices */

/**
 * Dollars per million tokens = millionths of a dollar per token: [model, input, output, cache read as a share of input].
 * https://platform.claude.com/docs/en/about-claude/pricing, read 2026-12-27. First match wins.
 */
const PRICES: [RegExp, number, number, number][] = [
  [/^claude-fable-5-2/, 8, 40, 0.025],
  [/^claude-opus-5-[56]/, 4, 20, 0.05],
  [/^claude-opus-(?:5|4-[5678])/, 5, 25, 0.1],
  [/^claude-sonnet-5-[56]/, 2, 10, 0.05],
  [/^claude-sonnet-5/, 2, 10, 0.1],
  [/^claude-sonnet-4/, 3, 15, 0.1],
  [/^claude-haiku-5-5/, 0.1, 0.5, 0.1],
  [/^claude-haiku-4-5/, 1, 5, 0.1],
];
/** For models missing above: overestimating stops early, underestimating overspends. */
const DEAREST: (typeof PRICES)[number] = [/^/, 10, 50, 0.1];
const LONG_HAIKU = 100_000;

export interface Usage {
  input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  /** One entry per model that ran, including one that declined before a fallback took over. */
  iterations?: unknown;
}

/** Estimated price of a call in millionths of a dollar. */
export function costOf(model: string, usage: Usage): number {
  if (Array.isArray(usage.iterations) && usage.iterations.length) {
    return (usage.iterations as (Usage & { model?: string })[]).reduce((sum, part) => sum + costOf(part.model ?? model, { ...part, iterations: undefined }), 0);
  }
  const [, input, output, cached] = PRICES.find(([name]) => name.test(model)) ?? DEAREST;
  const fresh = usage.input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  const long = model.startsWith('claude-haiku-5-5') && fresh + read + written > LONG_HAIKU ? 5 : 1;
  return Math.ceil(long * (input * (fresh + read * cached + written * 1.25) + output * (usage.output_tokens ?? 0)));
}

/** A cautious guess: Hebrew can take up to about one token per letter or two. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 2);

/* ------------------------------------------------------------------ budget */

const month = () => new Date().toISOString().slice(0, 7);
export function budgetMicros(env: Env) {
  const value = env.AI_MONTHLY_BUDGET_USD;
  const usd = value === undefined || value.trim() === '' ? 10 : Number(value);
  return Number.isFinite(usd) && usd > 0 ? Math.round(usd * 1e6) : 0; // a typo turns AI off, not the limit
}
export const spentThisMonth = async (env: Env) =>
  (await env.DB.prepare('SELECT micros FROM ai_spend WHERE month = ?1').bind(month()).first<{ micros: number }>())?.micros ?? 0;

/**
 * What one person may use of the monthly budget. The owner of the server pays for it and has no share of their own.
 * AI_USER_SHARE_PERCENT "100" removes the limit.
 */
export function shareMicros(c: Ctx) {
  const all = budgetMicros(c.env);
  return c.get('user').role === 'admin' ? all : Math.round((all * Math.min(100, intVar(c.env.AI_USER_SHARE_PERCENT, 40))) / 100);
}
export const spentByUser = async (env: Env, userId: string) =>
  (await env.DB.prepare('SELECT COALESCE(SUM(micros), 0) AS micros FROM ai_usage WHERE user_id = ?1 AND day >= ?2').bind(userId, `${month()}-01`).first<{ micros: number }>())!.micros;

/** Output assumed for a call that was cut off before it reported any. */
const CUT_OFF_OUTPUT = 2000;

export interface Charge {
  /** Replaces the reservation with the real cost. */
  settle(usage: Usage, model?: string): Promise<void>;
  /** The call may have been billed but never said how much. */
  assume(): Promise<void>;
  /** The call cost nothing. */
  cancel(): Promise<void>;
}

/** Books the worst case before calling, atomically, so parallel calls cannot run past the ceiling together. */
export async function reserve(c: Ctx, model: string, inputTokens: number, maxOutput: number): Promise<Charge> {
  const { env } = c;
  const userId = c.get('user').id;
  const key = month();
  const day = today();
  // Input is booked at the price of writing it to the cache, the dearest it can be.
  const booked = costOf(model, { cache_creation_input_tokens: inputTokens, output_tokens: maxOutput });
  const row = await env.DB.prepare(
    `INSERT INTO ai_spend (month, micros) SELECT ?1, ?2 WHERE ?2 <= ?3
     ON CONFLICT (month) DO UPDATE SET micros = micros + ?2 WHERE micros + ?2 <= ?3 RETURNING micros`,
  ).bind(key, booked, budgetMicros(env)).first();
  if (!row) throw new ApiError(503, 'ai_budget', 'The monthly AI budget of this server is used up. Everything else keeps working.');
  const own = await env.DB.prepare(
    `INSERT INTO ai_usage (user_id, day, turns, calls, micros) SELECT ?1, ?2, 0, 0, ?3
       WHERE (SELECT COALESCE(SUM(micros), 0) FROM ai_usage WHERE user_id = ?1 AND day >= ?4) + ?3 <= ?5
     ON CONFLICT (user_id, day) DO UPDATE SET micros = micros + ?3 RETURNING micros`,
  ).bind(userId, day, booked, `${key}-01`, shareMicros(c)).first();
  const correct = async (cost: number) => {
    await env.DB.batch([
      env.DB.prepare('UPDATE ai_spend SET micros = MAX(micros + ?2, 0) WHERE month = ?1').bind(key, cost - booked),
      ...(own ? [env.DB.prepare('UPDATE ai_usage SET micros = MAX(micros + ?3, 0) WHERE user_id = ?1 AND day = ?2').bind(userId, day, cost - booked)] : []),
    ]);
  };
  if (!own) {
    await correct(0);
    throw new ApiError(503, 'ai_user_budget', 'Your share of this month’s AI budget is used up. Everything else keeps working.');
  }
  const began = Date.now();
  return {
    settle: (usage, used = model) => {
      // Response time and size only: no person, no content.
      console.log(JSON.stringify({ event: 'ai_call', model: used, ms: Date.now() - began, output: usage.output_tokens ?? 0 }));
      return correct(costOf(used, usage));
    },
    assume: () => correct(costOf(model, { input_tokens: inputTokens, output_tokens: Math.min(CUT_OFF_OUTPUT, maxOutput) })),
    cancel: () => correct(0),
  };
}

/* ------------------------------------------------------------------- quota */

export const today = () => new Date().toISOString().slice(0, 10);
export const dailyLimit = (env: Env) => intVar(env.AI_DAILY_LIMIT, 40);
export const scanLimit = (env: Env) => intVar(env.AI_SCAN_DAILY_LIMIT, 15);
/** Tool rounds per question that the daily ceiling on raw calls allows for. */
const CALLS_PER_TURN = 6;

/** Counts before calling, atomically, so parallel requests cannot overrun the limit. Returns a refund. */
export async function countTurn(c: Ctx, isNewTurn: boolean) {
  const userId = c.get('user').id;
  const max = dailyLimit(c.env);
  const day = today();
  const turn = isNewTurn ? 1 : 0;
  const { DB } = c.env;
  const row = max === 0 ? null : await DB.prepare(
    `INSERT INTO ai_usage (user_id, day, turns, calls) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET turns = turns + ?3, calls = calls + 1
     WHERE turns + ?3 <= ?4 AND calls < ?5
     RETURNING turns`,
  ).bind(userId, day, turn, max, max * CALLS_PER_TURN).first();
  if (!row) throw new ApiError(429, 'ai_limit', 'The daily AI limit has been reached.');
  return async () => {
    if (turn) await DB.prepare('UPDATE ai_usage SET turns = MAX(turns - 1, 0) WHERE user_id = ?1 AND day = ?2').bind(userId, day).run();
  };
}

export async function countScan(c: Ctx) {
  const userId = c.get('user').id;
  const max = scanLimit(c.env);
  const day = today();
  const { DB } = c.env;
  const row = max === 0 ? null : await DB.prepare(
    `INSERT INTO ai_usage (user_id, day, turns, calls, scans) VALUES (?1, ?2, 0, 0, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET scans = scans + 1 WHERE scans < ?3 RETURNING scans`,
  ).bind(userId, day, max).first();
  if (!row) throw new ApiError(429, 'ai_scan_limit', 'The daily limit for photo readings has been reached.');
  return async () => {
    await DB.prepare('UPDATE ai_usage SET scans = MAX(scans - 1, 0) WHERE user_id = ?1 AND day = ?2').bind(userId, day).run();
  };
}
