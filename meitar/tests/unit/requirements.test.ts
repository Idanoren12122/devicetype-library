import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The table in docs/REQUIREMENTS.md points at code and tests. A renamed file or test must not leave it lying. */
const rows = readFileSync('docs/REQUIREMENTS.md', 'utf8').split('\n').filter((l) => /^\| (?:O?\d)/.test(l)).map((l) => l.split(' | ').map((x) => x.replace(/^\| | \|$/g, '').trim()));

describe('requirements table', () => {
  it('every row names a status, an existing file and an existing test', () => {
    expect(rows.length).toBeGreaterThan(200); const bad: string[] = [];
    for (const [id, what, status, code, check, note] of rows) {
      const row = `${id} ${what}`; const file = code!.replace(/`/g, '');
      if (!existsSync(file)) bad.push(`${row}: no file ${file}`);
      if (!['done', 'limited', 'blocked', 'process'].includes(status!)) bad.push(`${row}: status ${status}`);
      if (status !== 'done' && status !== 'process' && !note) bad.push(`${row}: ${status} without a reason`);
      const [, path, text] = /^`([^`]+)`: (.+)$/.exec(check!) ?? [];
      if (path) { if (!existsSync(`tests/${path}`) || !readFileSync(`tests/${path}`, 'utf8').includes(text!)) bad.push(`${row}: no test ${path} "${text}"`); }
      else if (status === 'done' && check !== 'seen') bad.push(`${row}: done without a check`);
    }
    expect(bad).toEqual([]);
  });
});
