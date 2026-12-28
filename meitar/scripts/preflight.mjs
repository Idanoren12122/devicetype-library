// Checks before publishing. It only reads: it never publishes, creates or changes anything.
//   node scripts/preflight.mjs            files and bundle, no account needed
//   node scripts/preflight.mjs --account  also the sign-in, the secrets and the database at Cloudflare (`npm run deploy` runs this)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

let failed = false;
const say = (ok, what, fix = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || !fix ? '' : `\n      ${fix}`}`); if (!ok) failed = true; return ok; };
const run = (...args) => { try { return { ok: true, out: execFileSync(args[0], args.slice(1), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }; } };
const account = process.argv.includes('--account');
const config = readFileSync('wrangler.jsonc', 'utf8');

const id = /"database_id":\s*"([^"]*)"/.exec(config)?.[1] ?? '';
const real = /^[0-9a-f-]{36}$/.test(id) && !/^[0-]+$/.test(id);
if (account || real) say(real, 'the database id is filled in', 'npx wrangler d1 create meitar, then paste database_id into wrangler.jsonc');
else console.log('todo  the database id is still the placeholder (npx wrangler d1 create meitar)');

const tracked = run('git', 'ls-files').out.split('\n');
say(!tracked.some((f) => /\.local\.json$|(^|\/)\.dev\.vars$|(^|\/)\.env$/.test(f)), 'no private file or local secret is in git');
if (say(existsSync('dist/index.html'), 'the app is built', 'npm run build')) {
  const files = readdirSync('dist', { recursive: true }).map(String);
  say(!files.some((f) => /\.local\.json$|\.dev\.vars|\.map$/.test(f)), 'no private file or source map is in the build');
  const text = files.filter((f) => /\.(js|css|html|json|webmanifest)$/.test(f)).map((f) => readFileSync(`dist/${f}`, 'utf8')).join('\n');
  say(!/sk-ant-[\w-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(text), 'no key is in the build');
  const dry = run('npx', 'wrangler', 'deploy', '--dry-run', '--outdir', 'node_modules/.cache/dry-run');
  say(dry.ok, `the server bundles (${/gzip: [\d.]+ \w+/.exec(dry.out)?.[0] ?? 'dry run'})`, dry.out.slice(-600));
}

if (account) {
  if (say(run('npx', 'wrangler', 'whoami').out.includes('Account ID'), 'signed in to Cloudflare', 'npx wrangler login')) {
    const names = run('npx', 'wrangler', 'secret', 'list').out;
    say(/"PEPPER"/.test(names), 'PEPPER is set', 'npx wrangler secret put PEPPER   (value: node scripts/gen-vapid.mjs --all)');
    for (const [name, gives] of [['SETUP_CODE', 'the first account cannot be created'], ['ANTHROPIC_API_KEY', 'no AI, the coach on the device still works'], ['FDC_API_KEY', 'no USDA foods'], ['VAPID_PRIVATE_KEY', 'no notifications while the app is closed']])
      if (!names.includes(`"${name}"`)) console.log(`note  ${name} is not set: ${gives}`);
  }
}
process.exit(failed ? 1 : 0);
