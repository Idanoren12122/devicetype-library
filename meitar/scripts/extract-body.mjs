// One-off: extracts body polygons from body-highlighter's source (MIT, © 2020 GV79) into src/shared/content/body.ts
import { readFileSync, writeFileSync } from 'node:fs';
const s = readFileSync(process.argv[2], 'utf8');
const grab = (name) => {
  const part = s.slice(s.indexOf(name)); const end = part.indexOf('\n];'); const body = part.slice(0, end);
  return [...body.matchAll(/muscle: MuscleType\.(\w+),\s*svgPoints: \[([\s\S]*?)\]/g)].map((m) => [m[1].toLowerCase(),
    [...m[2].matchAll(/'([^']+)'/g)].map((p) => p[1].trim().split(/\s+/).map((v) => +(+v).toFixed(1)).join(' '))]);
};
writeFileSync('src/shared/content/body.ts', `/** Muscle polygons from body-highlighter (MIT, © 2020 GV79, github.com/giavinh79/react-body-highlighter). viewBox 0 0 100 200. */
export const BODY: { front: [string, string[]][]; back: [string, string[]][] } = ${JSON.stringify({ front: grab('anteriorData'), back: grab('posteriorData') }, null, 1)};
`);
