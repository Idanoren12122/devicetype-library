import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/shared/content/exercises';
import { BONES, type Body, type Demo, type Gear, type V3, demoFor, draw, frame, place, poseAt, solve } from '../../src/shared/content/demos';

const TIMES = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1]; const SIDES = ['R', 'L'] as const;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const dist = (a: V3, b: V3) => Math.hypot(...sub(a, b));
const deg = (r: number) => (r * 180) / Math.PI; const angle = (a: V3, b: V3) => deg(Math.acos(Math.min(1, Math.max(-1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))));
const toSegment = (p: V3, a: V3, b: V3) => { const d = sub(b, a); const k = Math.min(1, Math.max(0, dot(sub(p, a), d) / (dot(d, d) || 1))); return dist(p, [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]); };
/** Distance from a point to the nearest part of something that can be held. */
function toGear(b: Body, g: Gear, p: V3): number {
  if (g.k === 'rod') return toSegment(p, place(b, g.a), place(b, g.b));
  if (g.k === 'cable' || g.k === 'band') return Math.min(...g.pts.slice(1).map((x, i) => toSegment(p, place(b, g.pts[i]!), place(b, x))));
  if (g.k === 'box') return Infinity;
  return dist(p, place(b, g.at));
}
const all = EXERCISES.map((e) => ({ e, id: e.id, demo: demoFor(e) })); const demos = all.filter((x): x is typeof x & { demo: Demo } => !!x.demo);
const each = (f: (b: Body, where: string, d: Demo) => void) => { for (const { id, demo } of demos) for (const t of TIMES) f(solve(poseAt(demo.poses, t)), `${id} @${t}`, demo); };

/** Hands that hold nothing: free, on the body, or (lateral raise machine) resting while the elbows push. */
const EMPTY = new Set(['machine-lateral-raise', 'bodyweight-squat', 'reverse-lunge', 'reverse-nordic', 'nordic-curl', 'copenhagen-plank', 'side-plank', 'band-lateral-walk', 'crunch', 'plank', 'back-extension', 'machine-back-extension', 'single-leg-calf-raise']);

describe('movement drawings', () => {
  it('cover every built-in exercise that is not a mobility drill', () => { expect(all.filter((x) => !x.demo && x.e.pattern !== 'mobility').map((x) => x.id)).toEqual([]); });

  it('describe the movement in both languages', () => { for (const { id, demo } of demos) { expect(demo.say.he, id).toMatch(/^[֐-׿].{25,}\.$/); expect(demo.say.en, id).toMatch(/^[A-Z].{25,}\.$/); } });

  it('really move', () => { for (const { id, demo } of demos) { const [a, b] = [0, 1].map((t) => solve(poseAt(demo.poses, t)).j) as [Body['j'], Body['j']]; const far = Math.max(...Object.keys(a).map((k) => dist(a[k]!, b[k]!))); expect(far, id).toBeGreaterThan(5); } });

  it('keep every bone at one length', () => each((b, at) => {
    for (const k of SIDES) for (const [p, q, l] of [['shoulder', 'elbow', BONES.upperArm], ['elbow', 'wrist', BONES.foreArm], ['wrist', 'grip', BONES.grip], ['hip', 'knee', BONES.thigh], ['knee', 'ankle', BONES.shin]] as const) expect(dist(b.j[p + k]!, b.j[q + k]!), `${at} ${p}${k}`).toBeCloseTo(l, 3);
  }));

  it('reach every planted hand and foot', () => { for (const { id, demo } of demos) for (const t of TIMES) { const p = poseAt(demo.poses, t); const b = solve(p); for (const k of SIDES) {
    const a = p[`arm${k}`], l = p[`leg${k}`]; if ('to' in a) expect(dist(a.to, b.j[`grip${k}`]!), `${id} @${t} hand ${k}`).toBeLessThan(1.5); if ('to' in l) expect(dist(l.to, b.j[`${l.ball ? 'ball' : 'ankle'}${k}`]!), `${id} @${t} foot ${k}`).toBeLessThan(1.5);
  } } });

  it('keep the hands on what they hold', () => each((b, at, d) => {
    if (EMPTY.has(d.id) || d.palms) return;
    for (const k of d.only ? [d.only] : SIDES) expect(Math.min(...d.gear.map((g) => toGear(b, g, b.j[`grip${k}`]!))), `${at} ${k}`).toBeLessThan(5.5); // half a hand's width
  }));

  it('put open hands on the floor or the wall', () => each((b, at, d) => {
    if (!d.palms) return; const [r, l] = SIDES.map((k) => b.j[`grip${k}`]!) as [V3, V3]; const flat = (p: V3) => p[1] < 7 || (d.palms![1] === 1 && p[0] > 38 && p[0] < 46);
    expect(flat(r) || flat(l), at).toBe(true); if (d.id !== 'bird-dog') expect(flat(r) && flat(l), at).toBe(true);
  }));

  it('stay above the floor', () => each((b, at) => { for (const [k, p] of Object.entries(b.j)) if (!/^(toe|heel)/.test(k)) expect(p[1], `${at} ${k}`).toBeGreaterThan(-1); }));

  it('bend joints only the way people do', () => each((b, at) => {
    for (const k of SIDES) {
      expect(b.elbowFlex[k], `${at} elbow ${k}`).toBeGreaterThanOrEqual(0); expect(b.elbowFlex[k], `${at} elbow ${k}`).toBeLessThanOrEqual(152);
      if (b.elbowFlex[k] > 20) expect(Math.abs(b.armRot[k]), `${at} shoulder rotation ${k}`).toBeLessThanOrEqual(115);
      expect(b.kneeFlex[k], `${at} knee ${k}`).toBeGreaterThanOrEqual(0); expect(b.kneeFlex[k], `${at} knee ${k}`).toBeLessThanOrEqual(145);
      const thigh = sub(b.j[`knee${k}`]!, b.j[`hip${k}`]!), shin = sub(b.j[`ankle${k}`]!, b.j[`knee${k}`]!), foot = b.f[`foot${k}`]!.along, pelvis = b.f.pelvis!;
      // The foot points to the front of the shin, and the shin folds toward the back of the thigh.
      expect(dot(foot, b.f[`shin${k}`]!.front), `${at} foot ${k}`).toBeGreaterThan(-0.05); if (b.kneeFlex[k] > 5) expect(dot(shin, b.f[`thigh${k}`]!.front), `${at} knee forward ${k}`).toBeLessThan(0);
      const ankle = angle(foot, shin); expect(ankle, `${at} ankle ${k}`).toBeGreaterThan(5); expect(ankle, `${at} ankle ${k}`).toBeLessThan(130);
      const flex = deg(Math.atan2(dot(thigh, pelvis.front), -dot(thigh, pelvis.along))); expect(flex, `${at} hip ${k}`).toBeGreaterThan(-35); expect(flex, `${at} hip ${k}`).toBeLessThan(135);
    }
  }));

  it('draw a steady set of finite shapes inside the frame', () => { for (const { id, demo } of demos) {
    const f = frame(demo); const n = draw(demo, 0).map((s) => s.c).join(); expect(f.box[2] / f.box[3], id).toBeCloseTo(4 / 3, 1);
    for (const t of [0, 0.37, 1]) { const s = draw(demo, t); expect(s.map((x) => x.c).join(), id).toBe(n); for (const x of s) expect(x.d, `${id} ${x.c}`).not.toMatch(/NaN|Infinity|undefined/); }
  } });

  it('tell look-alikes apart', () => {
    const at = (id: string, t: number) => solve(poseAt(demoFor(EXERCISES.find((e) => e.id === id)!)!.poses, t));
    expect(at('leg-extension', 0).kneeFlex.R).toBeGreaterThan(80); expect(at('leg-extension', 1).kneeFlex.R).toBeLessThan(15);
    for (const id of ['lying-leg-curl', 'seated-leg-curl']) { expect(at(id, 0).kneeFlex.R, id).toBeLessThan(15); expect(at(id, 1).kneeFlex.R, id).toBeGreaterThan(90); }
    for (const id of ['romanian-deadlift', 'dumbbell-romanian-deadlift', 'band-romanian-deadlift']) for (const t of TIMES) expect(at(id, t).kneeFlex.R, `${id} @${t}`).toBeLessThan(35);
    expect(at('lat-pulldown', 0).j.gripR![1]).toBeGreaterThan(at('lat-pulldown', 0).j.head![1] + 20); expect(at('seated-cable-row', 0).j.gripR![1]).toBeLessThan(at('seated-cable-row', 0).j.shoulderR![1]);
    expect(at('incline-dumbbell-press', 0).j.chest![1]).toBeGreaterThan(at('incline-dumbbell-press', 0).j.hip![1] + 20); expect(Math.abs(at('dumbbell-bench-press', 0).j.chest![1] - at('dumbbell-bench-press', 0).j.hip![1])).toBeLessThan(3);
  });

  it('have nothing for an exercise they cannot be true to', () => {
    const base = { unilateral: false, primary: ['quads'] as const };
    const own = (pattern: Parameters<typeof demoFor>[0]['pattern'], equipment: Parameters<typeof demoFor>[0]['equipment'], unilateral = false) => demoFor({ ...base, primary: ['quads'], pattern, equipment, unilateral, id: '0a1b2c3d-1' })?.id ?? null;
    expect(own('mobility', ['bodyweight'])).toBeNull(); expect(own('knee_flexion', ['machine'])).toBeNull(); expect(own('hinge', ['barbell'])).toBeNull(); expect(own('knee_extension', ['machine'], true)).toBeNull();
    expect(own('squat', ['barbell'])).toBe('back-squat'); expect(own('horizontal_press', ['bench', 'dumbbell'])).toBe('dumbbell-bench-press'); expect(own('vertical_pull', ['pullup_bar', 'bodyweight'])).toBe('pull-up');
  });
});
