import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { inject } from 'vitest';
import type { Change, EntityType, ProgramItem, SharedProgram } from '../../src/shared/model';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Reply { status: number; body: any; headers: Headers }

export const keyOf = (password: string) => createHash('sha256').update(password).digest('hex');
export const uniqueName = (prefix = 'u') => `${prefix}_${randomBytes(6).toString('hex')}`;
const randomIp = () => `10.${randomBytes(3).join('.')}`;

/** A browser: one cookie jar, one IP address (so rate limits of different tests never interact). */
export class Client {
  cookie = '';
  username = '';
  id = '';
  cursor = 0;
  constructor(readonly baseUrl = inject('baseUrl'), readonly ip = randomIp()) {}

  raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    return fetch(`${this.baseUrl}/api${path}`, {
      method,
      headers: {
        Origin: this.baseUrl, 'X-Meitar': '1', 'CF-Connecting-IP': this.ip,
        ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers,
      },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
  }

  async call(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply> {
    const response = await this.raw(method, path, body, headers);
    const set = response.headers.getSetCookie()[0];
    if (set) this.cookie = /Max-Age=0/i.test(set) ? '' : set.split(';')[0]!;
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  get = (path: string, headers?: Record<string, string>) => this.call('GET', path, undefined, headers);
  post = (path: string, body: unknown = {}) => this.call('POST', path, body);

  async register(codes: { inviteCode?: string; setupCode?: string }, username = uniqueName()) {
    const reply = await this.post('/auth/register', { username, name: `Name ${username}`, key: keyOf('password'), recoveryKey: keyOf('recovery'), ...codes });
    if (reply.status === 201) {
      this.username = username;
      this.id = reply.body.user.id;
    }
    return reply;
  }

  async sync(changes: Change[] = [], cursor = this.cursor) {
    const reply = await this.post('/sync', { cursor, changes });
    if (reply.status !== 200) throw new Error(`sync ${reply.status} ${JSON.stringify(reply.body)}`);
    this.cursor = reply.body.cursor;
    return reply.body as { cursor: number; changes: Change[]; more: boolean; conflicts: Change[]; rejected: { id: string; code: string }[] };
  }
}

/** A signed-in member, invited by the shared owner account. */
export async function member() {
  const owner = await ownerClient();
  const invite = await owner.post('/invites');
  const client = new Client();
  const reply = await client.register({ inviteCode: invite.body.code });
  if (reply.status !== 201) throw new Error(`register ${reply.status} ${JSON.stringify(reply.body)}`);
  return client;
}

/** The owner is created in setup.ts; every test file signs in once. */
let owner: Promise<Client> | undefined;
export const ownerClient = () => (owner ??= (async () => {
  const client = new Client();
  const reply = await client.post('/auth/login', { username: 'owner', key: keyOf('password') });
  if (reply.status !== 200) throw new Error(`owner login ${reply.status}`);
  client.id = reply.body.user.id;
  client.username = 'owner';
  return client;
})());

/* ---------------------------------------------------------------- fixtures */

let counter = 0;
export const hlc = (ms = Date.now(), device = 'aaaaaaaa') => `${String(ms).padStart(13, '0')}-${String(counter++ % 10_000).padStart(4, '0')}-${device}`;
export const change = (type: EntityType, data: unknown, over: Partial<Change> = {}): Change => ({ id: randomUUID(), type, hlc: hlc(), deleted: false, data, ...over });
export const water = (ml: number, over: Partial<Change> = {}) => change('water', { date: '2026-01-02', ml, at: 1 }, over);

const item = (note: string): ProgramItem => ({
  id: 'i1', exerciseId: 'bench', machineId: 'my-machine', sets: 3, repMin: 6, repMax: 10, rir: 1, restSec: null, warmup: null, note,
});
export const program = (note = ''): SharedProgram => ({ v: 1, name: 'Push', kind: 'custom', days: [{ id: 'd1', name: 'Day A', items: [item(note)] }], exercises: {} });
