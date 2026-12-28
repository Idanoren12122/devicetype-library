import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { currentCatalog } from './catalog';
import { ApiError, DAY, type AppEnv, type Ctx, type SessionUser } from './env';
import { hashKey, ipKey, limit } from './ratelimit';
import { hmac, parseBody, randomToken, safeEqual, sha256 } from './util';

const SESSION_MS = 90 * DAY;

const Username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,32}$/);
const Key = z.string().regex(/^[0-9a-f]{64}$/); // PBKDF2 output from the browser
const Code = z.string().trim().max(100);

/* ----------------------------------------------------------------- cookies */

const isHttps = (c: Ctx) => new URL(c.req.url).protocol === 'https:';
/** Browsers only accept `__Host-` cookies over HTTPS, so http://localhost needs a plain name. */
const cookieName = (c: Ctx) => (isHttps(c) ? '__Host-meitar' : 'meitar');

const writeCookie = (c: Ctx, token: string, maxAge: number) =>
  setCookie(c, cookieName(c), token, { path: '/', httpOnly: true, sameSite: 'Strict', secure: isHttps(c), maxAge });
export const clearCookie = (c: Ctx) => writeCookie(c, '', 0);

/* ---------------------------------------------------------------- sessions */

async function newSession(c: Ctx, userId: string, now: number) {
  const token = randomToken();
  const statement = c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) SELECT ?1, id, ?3, ?4 FROM users WHERE id = ?2')
    .bind(await sha256(token), userId, now, now + SESSION_MS);
  return { statement, attach: () => writeCookie(c, token, SESSION_MS / 1000) };
}

interface SessionRow { id: string; username: string; name: string; role: 'user' | 'admin'; created_at: number; bytes: number; disabled: number; expires_at: number }

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, cookieName(c));
  const tokenHash = token ? await sha256(token) : '';
  const now = Date.now();
  const row = token
    ? await c.env.DB.prepare(
        `SELECT u.id, u.username, u.name, u.role, u.created_at, u.bytes, u.disabled, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
      ).bind(tokenHash, now).first<SessionRow>()
    : null;
  if (!row) throw new ApiError(401, 'unauthorized', 'Sign in first.');
  if (row.disabled) throw new ApiError(403, 'account_disabled', 'This account is disabled.');

  // The cookie is shared by the whole browser, but the open app holds the data of one person. After an expired session someone
  // else may have signed in on this device: nothing may be read or written until both are the same account.
  const claimed = c.req.header('X-Meitar-Account');
  if (claimed && claimed !== row.id) throw new ApiError(401, 'other_account', 'Another account is signed in on this device. Sign in again.');

  // Sliding expiry, written at most once a day.
  if (row.expires_at < now + SESSION_MS - DAY) {
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE sessions SET expires_at = ?2 WHERE token_hash = ?1').bind(tokenHash, now + SESSION_MS),
      c.env.DB.prepare('UPDATE users SET seen_at = ?2 WHERE id = ?1').bind(row.id, now),
    ]);
    writeCookie(c, token!, SESSION_MS / 1000);
  }
  c.set('user', { id: row.id, username: row.username, name: row.name, role: row.role, createdAt: row.created_at, bytes: row.bytes, tokenHash });
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('user').role !== 'admin') throw new ApiError(403, 'forbidden', 'Administrators only.');
  await next();
};

/* ------------------------------------------------------------- credentials */

const digest = (c: Ctx, salt: string, key: string) => hmac(c.env.PEPPER!, `${salt}|${key}`);

/** Verifies the signed-in user's password key, for destructive or credential changes. */
export async function confirmKey(c: Ctx, key: string) {
  const user = c.get('user');
  await limit(c, ['auth_pair', await hashKey(c, `confirm|${user.id}`)]);
  const row = await c.env.DB.prepare('SELECT salt, key_hash FROM users WHERE id = ?1').bind(user.id).first<{ salt: string; key_hash: string }>();
  if (!row || !safeEqual(await digest(c, row.salt, key), row.key_hash)) throw new ApiError(403, 'bad_credentials', 'Wrong password.');
}

async function limitAuth(c: Ctx, username: string) {
  const ip = await ipKey(c);
  await limit(c, ['auth_ip', ip], ['auth_pair', await hashKey(c, `pair|${ip}|${username}`)], ['auth_user', await hashKey(c, `user|${username}`)]);
}

const publicUser = (u: Pick<SessionUser, 'id' | 'username' | 'name' | 'role'>) => ({ user: { id: u.id, username: u.username, name: u.name, role: u.role } });

/* ------------------------------------------------------------------ routes */

const Register = z.object({
  username: Username, name: z.string().trim().min(1).max(80), key: Key, recoveryKey: Key,
  inviteCode: Code.optional(), setupCode: Code.optional(),
});

export const auth = new Hono<AppEnv>()
  .post('/register', async (c) => {
    const body = await parseBody(c, Register);
    const { DB, SETUP_CODE, PEPPER } = c.env;
    await limit(c, ['register_ip', await ipKey(c)]);

    const now = Date.now();
    const id = crypto.randomUUID();
    const role = body.setupCode ? 'admin' : 'user';
    const inviteCode = body.inviteCode?.toLowerCase() ?? '';

    // The guard is evaluated inside the INSERT, so concurrent requests cannot both pass it.
    let guard = '1';
    let refused = new ApiError(403, 'forbidden', 'Registration is closed.');
    const guardArgs: (string | number)[] = [];
    if (body.setupCode) {
      refused = new ApiError(403, 'bad_setup_code', 'This setup code is not valid.');
      if (!SETUP_CODE || !safeEqual(await hmac(PEPPER!, body.setupCode), await hmac(PEPPER!, SETUP_CODE))) throw refused;
      guard = "NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')";
    } else if (inviteCode || (await currentCatalog(c.env)).registration === 'invite') {
      if (!inviteCode) throw new ApiError(403, 'invite_required', 'An invitation is required.');
      refused = new ApiError(403, 'bad_invite', 'This invitation is not valid.');
      guard = `EXISTS (SELECT 1 FROM invites i JOIN users u ON u.id = i.user_id
        WHERE i.code = ?10 AND i.uses < i.max_uses AND i.expires_at > ?9 AND u.disabled = 0)`;
      guardArgs.push(inviteCode);
    }

    const salt = randomToken(16);
    const recoverySalt = randomToken(16);
    const session = await newSession(c, id, now);
    const statements = [
      DB.prepare(
        `INSERT INTO users (id, username, name, role, salt, key_hash, recovery_salt, recovery_hash, created_at, seen_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9 WHERE ${guard}`,
      ).bind(id, body.username, body.name, role, salt, await digest(c, salt, body.key), recoverySalt, await digest(c, recoverySalt, body.recoveryKey), now, ...guardArgs),
      session.statement,
    ];
    if (inviteCode && role === 'user') {
      statements.push(DB.prepare('UPDATE invites SET uses = uses + 1 WHERE code = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?2)').bind(inviteCode, id));
    }
    let created: number;
    try {
      created = (await DB.batch(statements))[0]!.meta.changes;
    } catch (error) {
      if (String(error).includes('UNIQUE constraint failed: users.username')) throw new ApiError(409, 'username_taken', 'This username is taken.');
      throw error;
    }
    if (!created) throw refused;
    session.attach();
    return c.json(publicUser({ id, username: body.username, name: body.name, role }), 201);
  })

  .post('/login', async (c) => {
    const { username, key } = await parseBody(c, z.object({ username: Username, key: Key }));
    await limitAuth(c, username);
    const row = await c.env.DB.prepare('SELECT id, username, name, role, salt, key_hash, disabled FROM users WHERE username = ?1')
      .bind(username).first<SessionUser & { salt: string; key_hash: string; disabled: number }>();
    // An unknown username costs the same hash and gives the same answer as a wrong password.
    const hash = await digest(c, row?.salt ?? 'no-such-user-0000000000', key);
    if (!safeEqual(hash, row?.key_hash ?? '0'.repeat(64)) || !row) throw new ApiError(401, 'bad_credentials', 'Wrong username or password.');
    if (row.disabled) throw new ApiError(403, 'account_disabled', 'This account is disabled.');
    const now = Date.now();
    const session = await newSession(c, row.id, now);
    await c.env.DB.batch([session.statement, c.env.DB.prepare('UPDATE users SET seen_at = ?2 WHERE id = ?1').bind(row.id, now)]);
    session.attach();
    return c.json(publicUser(row));
  })

  .post('/recover', async (c) => {
    const body = await parseBody(c, z.object({ username: Username, recoveryKey: Key, newKey: Key, newRecoveryKey: Key }));
    await limitAuth(c, body.username);
    const { DB } = c.env;
    const row = await DB.prepare('SELECT id, username, name, role, recovery_salt, recovery_hash, disabled FROM users WHERE username = ?1')
      .bind(body.username).first<SessionUser & { recovery_salt: string; recovery_hash: string; disabled: number }>();
    const hash = await digest(c, row?.recovery_salt ?? 'no-such-user-0000000000', body.recoveryKey);
    const refused = new ApiError(401, 'bad_credentials', 'Wrong username or recovery code.');
    if (!safeEqual(hash, row?.recovery_hash ?? '0'.repeat(64)) || !row) throw refused;
    if (row.disabled) throw new ApiError(403, 'account_disabled', 'This account is disabled.');

    const now = Date.now();
    const salt = randomToken(16);
    const recoverySalt = randomToken(16);
    // Conditional on the old hash: a recovery code works once even when two requests race.
    const update = await DB.prepare('UPDATE users SET salt = ?2, key_hash = ?3, recovery_salt = ?4, recovery_hash = ?5, seen_at = ?6 WHERE id = ?1 AND recovery_hash = ?7')
      .bind(row.id, salt, await digest(c, salt, body.newKey), recoverySalt, await digest(c, recoverySalt, body.newRecoveryKey), now, row.recovery_hash).run();
    if (!update.meta.changes) throw refused;
    const session = await newSession(c, row.id, now);
    await DB.batch([DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(row.id), session.statement]);
    session.attach();
    return c.json(publicUser(row));
  })

  .post('/logout', requireUser, async (c) => {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(c.get('user').tokenHash).run();
    clearCookie(c);
    return c.json({ ok: true });
  })

  .get('/me', requireUser, (c) => c.json(publicUser(c.get('user'))))

  .post('/password', requireUser, async (c) => {
    const { key, newKey } = await parseBody(c, z.object({ key: Key, newKey: Key }));
    await confirmKey(c, key);
    const user = c.get('user');
    const salt = randomToken(16);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET salt = ?2, key_hash = ?3 WHERE id = ?1').bind(user.id, salt, await digest(c, salt, newKey)),
      c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2').bind(user.id, user.tokenHash),
    ]);
    return c.json({ ok: true });
  });

export { Key };
