import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const WRANGLER = join('node_modules', 'wrangler', 'bin', 'wrangler.js');

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Runs the real Worker locally with throw-away state. Only `vars` are set: .dev.vars is never read. */
export async function startWorker(vars: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), 'meitar-api-'));
  const state = join(dir, 'state');
  const dist = join(dir, 'dist');
  const envFile = join(dir, 'vars.env');
  await mkdir(dist);
  await writeFile(join(dist, 'index.html'), '<!doctype html><title>Meitar</title>');
  await promisify(execFile)('cp', [join('public', '_headers'), dist]);
  await writeFile(envFile, Object.entries(vars).map(([k, v]) => `${k}=${JSON.stringify(v)}\n`).join(''));

  // Local traffic must not go through an outbound proxy.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy$/i.test(k)));
  Object.assign(env, { CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' });
  await promisify(execFile)(process.execPath, [WRANGLER, 'd1', 'migrations', 'apply', 'meitar', '--local', '--persist-to', state], { env });

  const port = await freePort();
  const child = spawn(process.execPath, [
    WRANGLER, 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--persist-to', state,
    '--assets', dist, '--env-file', envFile, '--show-interactive-dev-session', 'false',
  ], { env, detached: true });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const stop = async () => {
    // wrangler starts workerd as a child: end the whole group we created.
    const exited = new Promise((resolve) => child.once('exit', resolve));
    try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* already gone */ }
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))]);
    try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ }
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  };

  const url = `http://localhost:${port}`;
  for (const deadline = Date.now() + 45_000; ; ) {
    try {
      const response = await fetch(`${url}/api/health`);
      if ((response.headers.get('content-type') ?? '').includes('json')) break;
    } catch { /* not listening yet */ }
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`wrangler dev did not start:\n${log}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return { url, stop, log: () => log };
}
