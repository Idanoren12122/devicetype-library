import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Client, member, ownerClient } from './client';

/** Who may call what. A new route has to be added here, so none can appear without deciding who it is for. */
const PUBLIC = ['GET /health', 'POST /auth/register', 'POST /auth/login', 'POST /auth/recover', 'GET /catalog', 'GET /invites/:code', 'GET /shares/:code', 'POST /errors'];
const MEMBERS = ['POST /auth/logout', 'GET /auth/me', 'POST /auth/password', 'POST /sync', 'GET /account/export', 'DELETE /account', 'GET /invites', 'POST /invites', 'DELETE /invites/:code', 'GET /shares', 'POST /shares', 'DELETE /shares/:code',
  'GET /foods/search', 'GET /foods/barcode/:code', 'GET /research/search', 'GET /ai/usage', 'POST /ai/coach', 'POST /ai/meal', 'POST /ai/meal-scan', 'GET /push/key', 'POST /push/subscription', 'DELETE /push/subscription', 'PUT /push/schedule'];
const ADMIN = ['GET /admin/overview', 'GET /admin/users', 'POST /admin/users/:id/disabled', 'PUT /admin/catalog', 'GET /admin/errors'];

const call = (c: Client, route: string) => { const [method, path] = route.split(' ') as [string, string]; return c.call(method, path.replace(/:\w+/, '12345678'), method === 'GET' ? undefined : {}); };

describe('who may call what', () => {
  it('lists every route the server has', () => {
    const verbs = readdirSync('src/worker').filter((f) => f.endsWith('.ts')).map((f) => readFileSync(`src/worker/${f}`, 'utf8').match(/\.(get|post|put|patch|delete)\('\/[^']*', (?=requireUser|\(c\)|async \(c\))/g)?.length ?? 0).reduce((a, b) => a + b, 0);
    expect(verbs).toBe(PUBLIC.length + MEMBERS.length + ADMIN.length);
  });

  it('refuses visitors everywhere but the public routes, and members in administration', async () => {
    const user = await member(); const wrong: string[] = [];
    for (const r of [...MEMBERS, ...ADMIN]) { const s = (await call(new Client(), r)).status; if (s !== 401) wrong.push(`visitor ${r}: ${s}`); }
    for (const r of ADMIN) { const s = (await call(user, r)).status; if (s !== 403) wrong.push(`member ${r}: ${s}`); }
    for (const r of PUBLIC) { const s = (await call(new Client(), r)).status; if (s === 401 || s === 403 || s >= 500) wrong.push(`public ${r}: ${s}`); }
    expect(wrong).toEqual([]);
  });

  it('shuts a disabled account out of everything at once', async () => {
    const [user, owner] = [await member(), await ownerClient()];
    await owner.post(`/admin/users/${user.id}/disabled`, { disabled: true });
    const open: string[] = []; for (const r of [...MEMBERS, ...ADMIN]) { const s = (await call(user, r)).status; if (s !== 401) open.push(`${r}: ${s}`); }
    expect(open).toEqual([]);
  });
});
