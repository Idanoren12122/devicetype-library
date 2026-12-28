import { createHash, generateKeyPairSync } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { startMock } from './mock';
import { startWorker } from './worker';

declare module 'vitest' {
  export interface ProvidedContext { baseUrl: string; mockUrl: string; vapidPublic: string; setupCode: string }
}

export default async function setup(project: TestProject) {
  const mock = await startMock();
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = privateKey.export({ format: 'jwk' });
  const vapidPublic = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
  const setupCode = 'test-setup-code';
  const worker = await startWorker({
    PEPPER: 'test-pepper-0123456789abcdef', SETUP_CODE: setupCode,
    ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: mock.url, AI_DAILY_LIMIT: '4', AI_SCAN_DAILY_LIMIT: '3', AI_SCAN_TIMEOUT_MS: '1500', AI_MONTHLY_BUDGET_USD: '1000',
    FDC_API_KEY: 'fdc-key', FDC_URL: mock.url, OFF_URL: mock.url, OFF_SEARCH_URL: mock.url, EPMC_URL: `${mock.url}/epmc`,
    VAPID_PUBLIC_KEY: vapidPublic, VAPID_PRIVATE_KEY: jwk.d!, VAPID_SUBJECT: 'https://meitar.test', PUSH_ALLOW_ORIGIN: mock.url,
    MAX_USER_BYTES: '3000000',
  });
  // The first setup-code registration becomes the owner every test file shares.
  const key = (text: string) => createHash('sha256').update(text).digest('hex');
  const owner = await fetch(`${worker.url}/api/auth/register`, {
    method: 'POST', headers: { Origin: worker.url, 'X-Meitar': '1' },
    body: JSON.stringify({ username: 'owner', name: 'Owner', key: key('password'), recoveryKey: key('recovery'), setupCode }),
  });
  if (owner.status !== 201) throw new Error(`owner registration: ${owner.status} ${await owner.text()}\n${worker.log()}`);

  project.provide('baseUrl', worker.url);
  project.provide('mockUrl', mock.url);
  project.provide('vapidPublic', vapidPublic);
  project.provide('setupCode', setupCode);
  return async () => {
    await worker.stop();
    mock.stop();
  };
}
