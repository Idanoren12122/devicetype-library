import { createPublicKey, verify } from 'node:crypto';
import { describe, expect, inject, it } from 'vitest';
import type { Logged } from './mock';
import { member } from './client';

const received = async (name: string): Promise<Logged[]> => (await fetch(`${inject('mockUrl')}/_log?contains=${name}`)).json() as Promise<Logged[]>;
async function waitFor(name: string, count: number, ms = 6000) {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 50))) {
    const log = await received(name);
    if (log.length >= count || Date.now() > end) return log;
  }
}
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

describe('push', () => {
  it('wakes up on time with an empty, correctly signed push', async () => {
    const user = await member();
    const endpoint = `${inject('mockUrl')}/push/${user.username}`;
    expect((await user.get('/push/key')).body.key).toBe(inject('vapidPublic'));
    expect((await user.post('/push/subscription', { endpoint, keys: { p256dh: 'x', auth: 'y' } })).status).toBe(200);

    const first = Date.now() + 1000;
    const scheduled = await user.call('PUT', '/push/schedule', { at: [first + 1000, first, first, 5] });
    expect(scheduled.body.at).toEqual([first, first + 1000]);
    const log = await waitFor(user.username, 2);
    expect(log).toHaveLength(2);
    for (const [i, due] of [first, first + 1000].entries()) {
      expect(log[i]!.at - due).toBeGreaterThanOrEqual(-250);
      expect(log[i]!.at - due).toBeLessThan(1000);
    }

    const { body, headers } = log[0]!;
    expect(body).toBe('');
    expect(headers.ttl).toBe('600');
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(headers.authorization!)!;
    expect(key).toBe(inject('vapidPublic'));
    const [head, claims, signature] = token!.split('.') as [string, string, string];
    expect(decode(head)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(decode(claims)).toMatchObject({ aud: inject('mockUrl'), sub: 'https://meitar.test' });
    expect(decode(claims).exp).toBeLessThanOrEqual(Date.now() / 1000 + 24 * 3600);
    const point = Buffer.from(key!, 'base64url');
    const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('replaces and cancels a schedule, and forgets dead subscriptions', async () => {
    const [cancelled, gone] = [await member(), await member()];
    await cancelled.post('/push/subscription', { endpoint: `${inject('mockUrl')}/push/${cancelled.username}` });
    await cancelled.call('PUT', '/push/schedule', { at: [Date.now() + 800] });
    await cancelled.call('PUT', '/push/schedule', { at: [] });

    await gone.post('/push/subscription', { endpoint: `${inject('mockUrl')}/push/gone-${gone.username}` });
    await gone.call('PUT', '/push/schedule', { at: [Date.now() + 300] });
    expect(await waitFor(gone.username, 1)).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 1000));
    expect((await gone.get('/account/export')).body.push).toEqual({ subscriptions: [], schedule: [] });
    expect(await received(cancelled.username)).toEqual([]);
  });

  it('accepts real push services only', async () => {
    const user = await member();
    const status = async (endpoint: string) => (await user.post('/push/subscription', { endpoint })).status;
    expect(await status('https://web.push.apple.com/abc')).toBe(200);
    expect(await status('https://fcm.googleapis.com/fcm/send/abc')).toBe(200);
    expect(await status('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(200);
    for (const bad of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evilpush.apple.com.co/x',
      'https://notpush.apple.community/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'http://169.254.169.254/', 'nope']) {
      expect([bad, await status(bad)]).toEqual([bad, 400]);
    }
    expect((await user.call('PUT', '/push/schedule', { at: Array.from({ length: 65 }, (_, i) => i) })).status).toBe(400);
  });
});
