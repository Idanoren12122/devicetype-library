import type { Context } from 'hono';
import type { UserAlarm } from './push';

export interface Env {
  DB: D1Database;
  USER_ALARM: DurableObjectNamespace<UserAlarm>;
  /** Secret, required. Keys every credential hash; the API refuses to run without it. */
  PEPPER?: string;
  SETUP_CODE?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  /** One model for everything, or unset: src/worker/ai-models.ts picks by task. */
  COACH_MODEL?: string;
  COACH_EFFORT?: string;
  /** Overrides for one kind of task each. */
  COACH_QUICK_MODEL?: string;
  COACH_DEEP_MODEL?: string;
  MEAL_MODEL?: string;
  SCAN_MODEL?: string;
  SCAN_EFFORT?: string;
  AI_DAILY_LIMIT?: string;
  AI_SCAN_DAILY_LIMIT?: string;
  /** Ceiling for the whole server per UTC month, in dollars. '0' turns AI off. */
  AI_MONTHLY_BUDGET_USD?: string;
  AI_USER_SHARE_PERCENT?: string;
  /** How long to wait for a photo reading. */
  AI_SCAN_TIMEOUT_MS?: string;
  FDC_API_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /** Overrides used by the tests; leave unset in production. */
  PUSH_ALLOW_ORIGIN?: string;
  OFF_SEARCH_URL?: string;
  OFF_URL?: string;
  FDC_URL?: string;
  EPMC_URL?: string;
  MAX_USER_BYTES?: string;
}

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: 'user' | 'admin';
  createdAt: number;
  bytes: number;
  tokenHash: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser } };
export type Ctx = Context<AppEnv>;

export class ApiError extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 502 | 503 | 504, readonly code: string, message: string, readonly retryAfter?: number) {
    super(message);
  }
}

export const DAY = 86_400_000;

export const intVar = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};
