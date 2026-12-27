/**
 * AI proxy. The server owns the model, the system prompt and the tool list; the client owns the conversation.
 *
 * ── POST /api/ai/coach ─────────────────────────────────────────────────────────────────────────────────────
 * Request  { messages, context, lang }
 *   messages  Raw provider messages, oldest first, last one from the user. At most 80 messages / 200 KB.
 *             user content:      a string, or [{type:'text',text}], or [{type:'tool_result',tool_use_id,content,is_error?}, …]
 *             assistant content: exactly the `content` array of an earlier `done` event.
 *   context   JSON string (≤ 12 KB) with the app snapshot, or ''. Send it with the first question of a conversation and
 *             again only when it has changed noticeably; tools can fetch the rest. Ignored on tool_result turns.
 *   lang      'he' | 'en', the app language. The model still answers in the language of the message.
 *
 * Response  Before the model starts: a normal JSON error (400 ai_bad_request, 429 ai_limit | rate_limited,
 *           502 ai_failed, 503 ai_busy | ai_unavailable). Otherwise `text/event-stream`:
 *   event: text   {delta}
 *   event: done   {input, content, stop_reason, usage}
 *   event: error  {code}   ai_interrupted | ai_truncated | ai_busy | ai_failed. Nothing from this call may be stored.
 *
 * What to store (ChatMessage.raw), only on `done` and only if stop_reason !== 'refusal':
 *   1. `input`    replaces the last user message you sent. The server has put the context block into it, and later
 *                 requests must repeat that text byte for byte.
 *   2. `content`  the assistant message {role:'assistant', content}. Never edit, reorder, filter or summarise it, and
 *                 keep empty `thinking` and `fallback` blocks: the API checks that everything before a thinking block
 *                 is unchanged. History is append-only. To shorten it, start a new conversation.
 *
 * stop_reason
 *   'tool_use'    Validate and run every tool_use block, then call again with history + input + content + ONE user message
 *                 that holds only tool_result blocks, one per call (is_error:true for failures). `context: ''`.
 *   'end_turn'    Finished. 'max_tokens': finished but cut short.
 *   'refusal'     Discard the streamed text, show a neutral message, and drop this user turn (back to and including the
 *                 question that started it) from the raw history. `content` is [].
 *
 * Quota: a question costs one turn, tool_result continuations cost none (they have their own, higher ceiling).
 *
 * ── POST /api/ai/meal ──────────────────────────────────────────────────────────────────────────────────────
 * { text?, image?: {media_type: image/jpeg|png|webp, data: base64 ≤ 1.5 MB}, lang } → { items: MealItem[] }
 * Downscale photos to about 1024 px first. An empty list means no food was recognised.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Hono } from 'hono';
import { z } from 'zod';
import { COACH_TOOLS } from '../shared/coach-tools';
import { MealItem } from '../shared/model';
import { requireUser } from './auth';
import { COACH_SYSTEM, MEAL_SYSTEM } from './coach-prompt';
import { ApiError, DAY, intVar, type AppEnv, type Ctx, type Env } from './env';
import { limit } from './ratelimit';
import { parseBody, readJson } from './util';

type Beta = Anthropic.Beta.Messages.MessageCreateParamsStreaming;
type MessageParam = { role: 'user' | 'assistant'; content: string | Anthropic.Beta.Messages.BetaContentBlockParam[] };
type StreamEvent = Anthropic.Beta.Messages.BetaRawMessageStreamEvent;

const MAX_MESSAGES = 80;
const MAX_HISTORY = 200 * 1024;
const MAX_CONTEXT = 12 * 1024;
/** Tool rounds per question that the daily ceiling on raw calls allows for. */
const CALLS_PER_TURN = 6;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

/* ------------------------------------------------------------------ client */

export const aiEnabled = (env: Env) => !!env.ANTHROPIC_API_KEY;

const client = (env: Env) => {
  if (!aiEnabled(env)) throw new ApiError(503, 'ai_unavailable', 'The AI coach is not configured on this server.');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 120_000 });
};

const effort = (env: Env) => EFFORTS.find((e) => e === env.COACH_EFFORT) ?? 'low';

/** Settings shared by both calls. */
function common(env: Env) {
  const model = env.COACH_MODEL || 'claude-opus-5-6';
  // Models that tie thinking blocks to the exact conversation. After a deploy that edits the prompt or tools, an open
  // conversation should lose old reasoning, not fail with a 400 until the user starts over.
  const bindsThinking = /^claude-(?:opus|sonnet|haiku|fable)-5-\d/.test(model);
  return {
    model,
    fallbacks: 'default' as const, // a declined request is retried on the model Anthropic recommends for it
    betas: ['server-side-fallback-2026-07-01', ...(bindsThinking ? ['thinking-binding-controls-2026-08-01'] : [])],
    ...(bindsThinking ? { thinking: { type: 'adaptive' as const, block_binding: { prefix_mismatch_behavior: 'drop_block' as const } } } : {}),
  };
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    console.error(`anthropic status ${error.status}`); // never the message: it can quote the conversation
    if (error.status === 400 || error.status === 413) return new ApiError(400, 'ai_bad_request', 'The AI service refused this conversation. Start a new one.');
    if (error.status === 401 || error.status === 402 || error.status === 403) return new ApiError(503, 'ai_unavailable', 'The AI coach is not configured correctly on this server.');
    if (error.status === 429 || error.status === 503 || error.status === 529) return new ApiError(503, 'ai_busy', 'The AI service is busy. Try again shortly.');
  } else {
    console.error(`anthropic ${error instanceof Error ? error.name : 'error'}`);
  }
  return new ApiError(502, 'ai_failed', 'The AI service did not answer.');
}

/* ------------------------------------------------------------------- quota */

const today = () => new Date().toISOString().slice(0, 10);
const dailyLimit = (env: Env) => intVar(env.AI_DAILY_LIMIT, 40);

/** Counts before calling, atomically, so parallel requests cannot overrun the limit. Returns a refund. */
async function spend(c: Ctx, isNewTurn: boolean) {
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

/* ----------------------------------------------------------------- history */

const TextBlock = z.looseObject({ type: z.literal('text'), text: z.string().min(1) });
const ToolResult = z.looseObject({
  type: z.literal('tool_result'), tool_use_id: z.string().max(200),
  content: z.union([z.string(), z.array(TextBlock)]).optional(), is_error: z.boolean().optional(),
});
const AssistantBlock = z.discriminatedUnion('type', [
  TextBlock,
  z.looseObject({ type: z.literal('tool_use'), id: z.string().max(200), name: z.string().max(100), input: z.record(z.string(), z.unknown()) }),
  z.looseObject({ type: z.literal('thinking'), thinking: z.string(), signature: z.string() }),
  z.looseObject({ type: z.literal('redacted_thinking'), data: z.string() }),
  z.looseObject({ type: z.literal('fallback') }),
]);
const History = z.array(z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), content: z.union([z.string().min(1), z.array(z.discriminatedUnion('type', [TextBlock, ToolResult])).min(1)]) }),
  z.object({ role: z.literal('assistant'), content: z.array(AssistantBlock).min(1) }),
])).min(1).max(MAX_MESSAGES);

const CoachBody = z.object({ messages: History, context: z.string().max(MAX_CONTEXT), lang: z.enum(['he', 'en']) });

/** Cache breakpoints are ours to place. */
function dropCacheControl(messages: MessageParam[]) {
  for (const message of messages) {
    if (typeof message.content === 'string') continue;
    for (const block of message.content) delete (block as { cache_control?: unknown }).cache_control;
  }
}

/** Puts the snapshot in front of the question it belongs to. The result is stored and replayed by the client. */
function withContext(message: MessageParam, context: string, lang: string): MessageParam {
  if (!context.trim()) return message;
  // Escaping "<" keeps the text valid JSON and stops notes inside it from closing the tag.
  const text = `<app_context lang="${lang}">\n${context.replace(/</g, '\\u003c')}\n</app_context>`;
  const question = typeof message.content === 'string' ? [{ type: 'text' as const, text: message.content }] : message.content;
  return { role: 'user', content: [{ type: 'text', text }, ...question] };
}

/* ------------------------------------------------------------------ stream */

type Block = { type: string; text?: string; thinking?: string; signature?: string; input?: unknown };

/** Rebuilds the message from raw events. Cheaper than the SDK's stream helper, which re-parses partial JSON per delta. */
function collector() {
  const blocks: Block[] = [];
  const toolJson = new Map<number, string>();
  let stopReason: string | null = null;
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const addUsage = (u: object) => {
    for (const key of Object.keys(usage) as (keyof typeof usage)[]) {
      const value = (u as Record<string, unknown>)[key];
      if (typeof value === 'number') usage[key] = value;
    }
  };
  return {
    usage,
    get stopReason() { return stopReason; },
    /** Returns text to forward, if any. */
    add(event: StreamEvent): string {
      if (event.type === 'message_start') addUsage(event.message.usage);
      else if (event.type === 'message_delta') {
        stopReason = event.delta.stop_reason ?? stopReason;
        addUsage(event.usage);
      } else if (event.type === 'content_block_start') {
        const block = { ...event.content_block } as Block;
        blocks[event.index] = block;
        return block.type === 'text' ? block.text ?? '' : '';
      } else if (event.type === 'content_block_delta') {
        const block = blocks[event.index];
        const { delta } = event;
        if (!block) return '';
        if (delta.type === 'text_delta') {
          block.text = (block.text ?? '') + delta.text;
          return delta.text;
        }
        if (delta.type === 'thinking_delta') block.thinking = (block.thinking ?? '') + delta.thinking;
        else if (delta.type === 'signature_delta') block.signature = delta.signature;
        else if (delta.type === 'input_json_delta') toolJson.set(event.index, (toolJson.get(event.index) ?? '') + delta.partial_json);
      }
      return '';
    },
    /** Throws when a tool input is not valid JSON. */
    content(): Block[] {
      for (const [index, json] of toolJson) if (json) blocks[index]!.input = JSON.parse(json);
      // After a mid-reply switch to a fallback model, the first model's reasoning and calls must not be sent back.
      const last = blocks.findLastIndex((b) => b.type === 'fallback');
      return blocks.filter((b, i) => (i > last || b.type === 'text' || b.type === 'fallback') && !(b.type === 'text' && !b.text));
    },
  };
}

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function relay(upstream: AsyncIterable<StreamEvent> & { controller: AbortController }, input: MessageParam) {
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      send(': open\n\n');
      heartbeat = setInterval(() => send(': wait\n\n'), 10_000); // thinking can be silent for a while
      const message = collector();
      try {
        for await (const event of upstream) {
          const delta = message.add(event);
          if (delta) send(sse('text', { delta }));
        }
        send(finish(message, input));
      } catch (error) {
        const code = error instanceof Anthropic.APIError && typeof error.status === 'number' ? toApiError(error).code : 'ai_interrupted';
        try { send(sse('error', { code })); } catch { /* the client is gone */ }
      } finally {
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* already cancelled */ }
      }
    },
    cancel() {
      clearInterval(heartbeat);
      upstream.controller.abort();
    },
  });
}

function finish(message: ReturnType<typeof collector>, input: MessageParam) {
  const { stopReason, usage } = message;
  if (!stopReason) return sse('error', { code: 'ai_interrupted' });
  if (stopReason === 'refusal') return sse('done', { input, content: [], stop_reason: 'refusal', usage });
  let content: Block[];
  try {
    content = message.content();
  } catch {
    return sse('error', { code: 'ai_truncated' });
  }
  const calls = content.some((b) => b.type === 'tool_use');
  // A call that did not end in 'tool_use' may be cut off, and a reply with neither text nor a call is useless.
  if (calls !== (stopReason === 'tool_use') || !content.some((b) => b.type === 'text' || b.type === 'tool_use')) return sse('error', { code: 'ai_truncated' });
  return sse('done', { input, content, stop_reason: stopReason, usage });
}

/* ------------------------------------------------------------------- meals */

const MealBody = z.object({
  text: z.string().trim().max(1000).optional(),
  image: z.object({ media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().min(1).max(1_500_000) }).optional(),
  lang: z.enum(['he', 'en']),
}).refine((b) => b.text || b.image, { path: ['text'] });

const MealEstimate = z.object({
  items: z.array(z.object({
    name: z.string(), grams: z.number(), kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number(), fiber: z.number().nullable(),
  })),
});

/** The model's answer is untrusted: anything outside the schema or physically impossible is dropped. */
function toMealItem(item: z.infer<typeof MealEstimate>['items'][number]): MealItem | null {
  const { name, grams, kcal, protein, carbs, fat, fiber } = item;
  if (grams <= 0 || protein + carbs + fat > grams * 1.05 || kcal > grams * 9.05) return null;
  const r = (n: number) => Math.round(n * 10) / 10;
  const parsed = MealItem.safeParse({
    name: name.trim().slice(0, 200), foodId: null, grams: Math.round(grams), source: 'ai', estimated: true,
    macros: { kcal: Math.round(kcal), protein: r(protein), carbs: r(carbs), fat: r(fat), fiber: fiber === null ? null : r(fiber) },
  });
  return parsed.success && parsed.data.name ? parsed.data : null;
}

/* ------------------------------------------------------------------ routes */

export const ai = new Hono<AppEnv>()
  .use(requireUser)

  .get('/usage', async (c) => {
    const row = await c.env.DB.prepare('SELECT turns FROM ai_usage WHERE user_id = ?1 AND day = ?2').bind(c.get('user').id, today()).first<{ turns: number }>();
    return c.json({ used: row?.turns ?? 0, limit: aiEnabled(c.env) ? dailyLimit(c.env) : 0, resetsAt: (Math.floor(Date.now() / DAY) + 1) * DAY });
  })

  .post('/coach', async (c) => {
    const anthropic = client(c.env);
    const body = CoachBody.safeParse(await readJson(c, MAX_HISTORY + MAX_CONTEXT * 2));
    const last = body.data?.messages.at(-1);
    if (!body.success || body.data.messages[0]!.role !== 'user' || last?.role !== 'user') {
      throw new ApiError(400, 'ai_bad_request', 'This conversation cannot be continued. Start a new one.');
    }
    await limit(c, ['ai_user', c.get('user').id]);

    const messages = body.data.messages as unknown as MessageParam[];
    dropCacheControl(messages);
    const isContinuation = typeof last.content !== 'string' && last.content.some((b) => b.type === 'tool_result');
    const input = isContinuation ? messages.at(-1)! : withContext(messages.at(-1)!, body.data.context, body.data.lang);
    messages[messages.length - 1] = input;

    const params: Beta = {
      ...common(c.env),
      stream: true,
      max_tokens: 16_000, // includes thinking
      output_config: { effort: effort(c.env) },
      // Tools + system are identical for everyone and get their own cache entry; the second one follows the conversation.
      system: [{ type: 'text', text: COACH_SYSTEM, cache_control: { type: 'ephemeral' } }],
      cache_control: { type: 'ephemeral' },
      tools: COACH_TOOLS,
      messages,
    };
    const refund = await spend(c, !isContinuation);
    let upstream;
    try {
      upstream = await anthropic.beta.messages.create(params);
    } catch (error) {
      await refund();
      throw toApiError(error);
    }
    return c.body(relay(upstream, input), 200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  })

  .post('/meal', async (c) => {
    const anthropic = client(c.env);
    const { text, image, lang } = await parseBody(c, MealBody, 1_600_000);
    await limit(c, ['ai_user', c.get('user').id]);
    const refund = await spend(c, true);
    const failed = new ApiError(502, 'ai_failed', 'The meal could not be estimated. Try describing it differently.');
    let items: z.infer<typeof MealEstimate>['items'];
    try {
      const response = await anthropic.beta.messages.create({
        ...common(c.env),
        max_tokens: 8000,
        output_config: { effort: 'low', format: betaZodOutputFormat(MealEstimate) },
        system: MEAL_SYSTEM,
        messages: [{
          role: 'user',
          content: [
            ...(image ? [{ type: 'image' as const, source: { type: 'base64' as const, ...image } }] : []),
            { type: 'text' as const, text: `Language for food names: ${lang === 'he' ? 'Hebrew' : 'English'}\n<description>${(text || '(none, see the photo)').replace(/</g, '‹')}</description>` },
          ],
        }],
      });
      // Only end_turn guarantees output that matches the schema.
      const reply = response.stop_reason === 'end_turn' ? response.content.findLast((b) => b.type === 'text') : undefined;
      if (!reply) throw failed;
      items = MealEstimate.parse(JSON.parse(reply.text)).items;
    } catch (error) {
      await refund();
      throw error instanceof SyntaxError || error instanceof z.ZodError ? failed : toApiError(error);
    }
    return c.json({ items: items.slice(0, 30).map(toMealItem).filter((i) => i !== null) });
  });
