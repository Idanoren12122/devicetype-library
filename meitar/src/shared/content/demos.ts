/**
 * Original movement demonstrations: a small jointed figure, drawn entirely by our own code.
 *
 * Three parts, all pure:
 *  1. the rig: a skeleton with fixed bone lengths (cm), posed by angles or by where a hand / foot is planted;
 *  2. the pencil: projects the figure and its equipment to flat SVG paths;
 *  3. the data: start and end pose for each lift, and which exercise uses which.
 *
 * World: x = the way the figure faces, y = up from the floor, z = toward the viewer (the figure's right side).
 * Something that cannot be shown honestly has no demo (`null`) rather than a wrong one.
 */
import type { Exercise, L10n, Muscle, Pattern } from '../model';

/* ------------------------------------------------------------------ vectors */

export type V3 = readonly [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
/** p + along·a + … for a list of (direction, amount) pairs. */
const go = (p: V3, ...s: (readonly [V3, number])[]): V3 => s.reduce<V3>((q, [d, k]) => add(q, mul(d, k)), p);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const cos = (d: number) => Math.cos(rad(d));
const sin = (d: number) => Math.sin(rad(d));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/* --------------------------------------------------------------------- poses */

/** Bone lengths of an average adult, in cm. `grip` = wrist to the middle of a closed hand. */
export const BONES = { upperArm: 30, foreArm: 26, grip: 8, thigh: 43, shin: 42, trunk: 52 } as const;

/**
 * An arm is either planted (`to` = where the grip is, `elbow` = the way the elbow points)
 * or posed by angles: [flexion, abduction, elbow flexion, shoulder rotation inward].
 */
export type Arm = { to: V3; elbow: V3 }
  /** Planted on the body itself: [along, front, outward] of the chest, head or pelvis. */
  | { on: V3; of: 'chest' | 'head' | 'pelvis'; elbow: V3 }
  | { a: readonly [number, number, number, number]; wrist?: number };
/**
 * A leg is planted (`to` = ankle, or the ball of the foot with `ball`; `foot` = pitch of the sole in the world,
 * or with `loose` the pointing of the toes, for a foot that does not stand on anything)
 * or posed by angles: [hip flexion, abduction, knee flexion]; `point` = pointing the toes away from the shin.
 */
export type Leg =
  | { to: V3; knee: V3; foot: number; ball: number; out: number; loose: number }
  | { a: readonly [number, number, number]; point: number };

export interface Pose {
  hip: V3;
  /** Instead of `hip`: the joint that stays put (knees on the floor, toes in a push-up) and where. */
  pin?: { j: string; to: V3 };
  /** Trunk angle from upright: + forward, −90 lying on the back, +90 face down. */
  lean: number;
  /** Rotation around the long axis of the trunk: 90 turns the chest to the viewer. */
  turn: number;
  /** Curl of the rib cage toward the pelvis (−: arch). */
  spine: number;
  neck: number;
  /** Shoulder blades: up toward the ears, and forward. */
  shrug: number; reach: number;
  armR: Arm; armL: Arm; legR: Leg; legL: Leg;
}

type Side = 'R' | 'L';
interface Frame { o: V3; along: V3; front: V3; side: V3 }
export interface Body {
  /** Joint positions by name: hipR, kneeR, ankleR, ballR, shoulderR, elbowR, wristR, gripR, head … */
  j: Record<string, V3>;
  /** Local axes of each part, for attaching pads and drawing muscles. */
  f: Record<string, Frame>;
  elbowFlex: Record<Side, number>; kneeFlex: Record<Side, number>;
  /** Shoulder rotation: + forearm turned toward the belly, − turned out. */
  armRot: Record<Side, number>;
}

/** Two bones from `a` to `b`, the middle joint pushed toward `pole`. */
function reachTo(a: V3, b: V3, l1: number, l2: number, pole: V3) {
  const line = unit(sub(b, a)); const d = clamp(len(sub(b, a)), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.001);
  const n = unit(go(pole, [line, -dot(pole, line)]));
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const mid = go(a, [line, x], [n, h]); const end = go(a, [line, d]);
  return { mid, end, line, n, flex: 180 - deg(Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1))) };
}

export function solve(pose: Pose): Body {
  if (!pose.pin) return build(pose);
  const { pin, ...rest } = pose; return build({ ...rest, hip: sub(pin.to, build({ ...rest, hip: [0, 0, 0] }).j[pin.j]!) });
}
function build(p: Pose): Body {
  const j: Record<string, V3> = {}; const f: Record<string, Frame> = {};
  const elbowFlex = { R: 0, L: 0 }; const kneeFlex = { R: 0, L: 0 }; const armRot = { R: 0, L: 0 };
  const f0: V3 = [cos(p.lean), -sin(p.lean), 0]; const u: V3 = [sin(p.lean), cos(p.lean), 0]; const s0: V3 = [0, 0, 1];
  const front = go([0, 0, 0], [f0, cos(p.turn)], [s0, sin(p.turn)]); const side = go([0, 0, 0], [s0, cos(p.turn)], [f0, -sin(p.turn)]);
  const bend = (a: number): Frame => ({ o: p.hip, along: go([0, 0, 0], [u, cos(a)], [front, sin(a)]), front: go([0, 0, 0], [front, cos(a)], [u, -sin(a)]), side });
  const mid = bend(p.spine / 2); const top = bend(p.spine);
  const belly = go(p.hip, [u, 18]); const waist = go(belly, [mid.along, 14]); const neckBase = go(waist, [top.along, BONES.trunk - 32]);
  j.hip = p.hip; j.belly = belly; j.waist = waist; j.chest = neckBase;
  f.pelvis = { ...bend(0), o: p.hip }; f.belly = { ...mid, o: belly }; f.chest = { ...top, o: neckBase };
  const hd = bend(p.spine + p.neck); f.head = { ...hd, o: go(neckBase, [top.along, 5 + p.shrug * 0.15]) }; j.head = go(f.head.o, [hd.along, 17]);

  for (const k of ['R', 'L'] as const) {
    const sg = k === 'R' ? 1 : -1; const out = mul(side, sg);
    /* arm */
    const arm = p[`arm${k}`]; const sh = go(neckBase, [out, 17], [top.along, p.shrug - 1], [top.front, p.reach]);
    let d1: V3; let d2: V3; let hinge: V3; let grip: V3; let wrist: V3; let elbow: V3;
    if (!('a' in arm)) {
      const fr = 'on' in arm ? f[arm.of]! : null; const at = (v: V3, o: V3) => go(o, [fr!.along, v[0]], [fr!.front, v[1]], [fr!.side, v[2] * sg]);
      const r = 'on' in arm ? reachTo(sh, at(arm.on, fr!.o), BONES.upperArm, BONES.foreArm + BONES.grip, at(arm.elbow, [0, 0, 0])) : reachTo(sh, arm.to, BONES.upperArm, BONES.foreArm + BONES.grip, arm.elbow);
      elbow = r.mid; grip = r.end; d1 = unit(sub(elbow, sh)); d2 = unit(sub(grip, elbow)); wrist = go(elbow, [d2, BONES.foreArm]); hinge = cross(r.line, mul(r.n, -1)); elbowFlex[k] = r.flex;
    } else {
      const [fl, ab, el, ro] = arm.a; const along = top.along;
      d1 = go([0, 0, 0], [along, -cos(ab) * cos(fl)], [top.front, cos(ab) * sin(fl)], [out, sin(ab)]);
      const h0 = go([0, 0, 0], [along, sin(fl)], [top.front, cos(fl)]); const inward = mul(cross(d1, h0), -sg);
      const h = go([0, 0, 0], [h0, cos(ro)], [inward, sin(ro)]);
      hinge = cross(d1, h); d2 = go([0, 0, 0], [d1, cos(el)], [h, sin(el)]);
      elbow = go(sh, [d1, BONES.upperArm]); wrist = go(elbow, [d2, BONES.foreArm]);
      const w = arm.wrist ?? 0; grip = go(wrist, [d2, BONES.grip * cos(w)], [cross(hinge, d2), BONES.grip * sin(w)]); elbowFlex[k] = el;
    }
    const upFront = cross(hinge, d1);
    { const a = Math.atan2(dot(d1, top.front), -dot(d1, top.along)); const h0 = go([0, 0, 0], [top.along, Math.sin(a)], [top.front, Math.cos(a)]); const inward = mul(cross(d1, h0), -sg); armRot[k] = deg(Math.atan2(dot(upFront, inward), dot(upFront, h0))); }
    j[`shoulder${k}`] = sh; j[`elbow${k}`] = elbow; j[`wrist${k}`] = wrist; j[`grip${k}`] = grip;
    // The outside of the arm: where the side of the shoulder is.
    f[`upperArm${k}`] = { o: sh, along: d1, front: upFront, side: mul(cross(d1, upFront), -sg) };
    f[`foreArm${k}`] = { o: elbow, along: d2, front: cross(hinge, d2), side: mul(cross(d2, cross(hinge, d2)), -sg) };
    f[`hand${k}`] = { o: wrist, along: unit(sub(grip, wrist)), front: cross(hinge, unit(sub(grip, wrist))), side: hinge };

    /* leg */
    const leg = p[`leg${k}`]; const hip = go(p.hip, [out, 9]); let knee: V3; let ankle: V3; let t: V3; let w: V3; let c1: V3; let c2: V3; let hg: V3;
    if ('to' in leg) {
      const head: V3 = [cos(leg.out), 0, sin(leg.out) * sg]; t = go([0, 0, 0], [head, cos(leg.foot)], [[0, 1, 0], sin(leg.foot)]); w = go([0, 0, 0], [head, sin(leg.foot)], [[0, 1, 0], -cos(leg.foot)]);
      const target = leg.ball ? go(leg.to, [t, -13], [w, -8]) : leg.to;
      const r = reachTo(hip, target, BONES.thigh, BONES.shin, leg.knee); knee = r.mid; ankle = r.end; c1 = unit(sub(knee, hip)); c2 = unit(sub(ankle, knee)); hg = cross(r.line, r.n); kneeFlex[k] = r.flex;
      if (leg.loose) { const sf = cross(hg, c2); t = go([0, 0, 0], [sf, cos(leg.foot)], [c2, sin(leg.foot)]); w = go([0, 0, 0], [c2, cos(leg.foot)], [sf, -sin(leg.foot)]); }
    } else {
      const [fl, ab, kn] = leg.a;
      c1 = go([0, 0, 0], [u, -cos(ab) * cos(fl)], [front, cos(ab) * sin(fl)], [out, sin(ab)]); const h = go([0, 0, 0], [u, sin(fl)], [front, cos(fl)]);
      hg = cross(c1, h); c2 = go([0, 0, 0], [c1, cos(kn)], [h, -sin(kn)]); knee = go(hip, [c1, BONES.thigh]); ankle = go(knee, [c2, BONES.shin]);
      const sf = cross(hg, c2); t = go([0, 0, 0], [sf, cos(leg.point)], [c2, sin(leg.point)]); w = go([0, 0, 0], [c2, cos(leg.point)], [sf, -sin(leg.point)]); kneeFlex[k] = kn;
    }
    j[`hip${k}`] = hip; j[`knee${k}`] = knee; j[`ankle${k}`] = ankle; j[`ball${k}`] = go(ankle, [t, 13], [w, 8]); j[`heel${k}`] = go(ankle, [t, -5], [w, 8]); j[`toe${k}`] = go(ankle, [t, 20], [w, 7]);
    f[`thigh${k}`] = { o: hip, along: c1, front: cross(hg, c1), side: mul(cross(c1, cross(hg, c1)), -sg) }; f[`shin${k}`] = { o: knee, along: c2, front: cross(hg, c2), side: mul(cross(c2, cross(hg, c2)), -sg) };
    f[`foot${k}`] = { o: ankle, along: t, front: mul(w, -1), side: out };
  }
  for (const m of ['shoulder', 'elbow', 'wrist', 'grip', 'knee', 'ankle', 'ball', 'heel', 'toe'] as const) { j[`${m}s`] = mul(add(j[`${m}R`]!, j[`${m}L`]!), 0.5); }
  return { j, f, elbowFlex, kneeFlex, armRot };
}

/** Every number between two poses. Planted hands and feet travel straight; joint angles travel in an arc. */
function mix<T>(a: T, b: T, t: number): T {
  if (typeof a === 'number') return (a + ((b as number) - a) * t) as T;
  if (Array.isArray(a)) return a.map((x, i) => mix(x, (b as unknown[])[i], t)) as T;
  if (a && typeof a === 'object') return Object.fromEntries(Object.keys(a).map((k) => [k, mix((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], t)])) as T;
  return a;
}
/** t: 0 = start, 1 = end. Three poses follow one smooth curve through the middle one. */
export function poseAt(poses: readonly Pose[], t: number): Pose {
  const [a, b, c] = poses as [Pose, Pose, Pose?]; if (!c) return mix(a, b, t);
  // Quadratic through the three poses, written as nested straight mixes (Neville).
  return mix(mix(a, b, t * 2), mix(b, c, t * 2 - 1), t);
}

/* ----------------------------------------------------------------- equipment */

/** A place in the scene: a fixed point, a joint, or a point carried by a body part ([along, front, outward]). */
export type Ref = V3 | string | { at: string; d?: V3; l?: V3 } | { from: Ref; to: Ref; k: number };
type Tone = 'pad' | 'metal' | 'weight' | 'frame';
export type Gear = { layer?: Layer } & (
  | { k: 'box'; at: Ref; size: V3; rot?: number; yaw?: number; tone?: Tone; r?: number }
  | { k: 'rod'; a: Ref; b: Ref; r?: number; tone?: Tone }
  | { k: 'disc'; at: Ref; r: number; w?: number; axis?: V3; along?: [Ref, Ref]; tone?: Tone; hub?: number }
  | { k: 'ball'; at: Ref; r: number; tone?: Tone }
  | { k: 'cable'; pts: Ref[] }
  | { k: 'band'; pts: Ref[] }
);
/** What is drawn over what, from the far side to the near side. */
const LAYERS = ['back', 'armL', 'far', 'legL', 'mid', 'trunk', 'near', 'legR', 'over', 'armR', 'front'] as const;
type Layer = (typeof LAYERS)[number];

export interface Demo {
  id: string;
  /** One sentence, for people who cannot see the drawing. */
  say: L10n;
  /** Where the repetition starts, (passes) and turns around. */
  poses: readonly Pose[];
  /** The first half is the lowering half, which is done slower. */
  down: boolean;
  /** Seconds held at the far end. */
  hold: number;
  gear: readonly Gear[];
  /** Direction the viewer stands in: 0 = pure side view, 90 = facing the figure, 180+ = behind it. */
  yaw: number; pitch: number;
  /** Muscles drawn in the accent colour. */
  muscles: readonly Muscle[];
  /** One-sided lifts: the side that works. */
  only?: Side;
  /** Order of the body parts, when the default (far side first) is wrong for this view. */
  order?: readonly Layer[];
  /** Which way bent toes lie, when the heel is off the floor. */
  toes?: V3;
  /** Open hands on the floor: which way the fingers point. */
  palms?: V3;
  /** Close-up for small movements: centre x, centre y (drawing units) and width. */
  zoom?: V3;
  /** Height of the ground under the figure; null = no ground. */
  ground: number | null;
}
/** `c` = css class, `o` = opacity: a muscle fades as it turns away from the viewer. */
export interface Shape { c: string; d: string; o?: number }

const isPoint = (r: Ref): r is V3 => Array.isArray(r);
export function place(b: Body, r: Ref): V3 {
  if (typeof r === 'string') return b.j[r]!;
  if (isPoint(r)) return r;
  if ('from' in r) { const a = place(b, r.from); return go(a, [sub(place(b, r.to), a), r.k]); }
  const fr = b.f[r.at]; const o = r.l && fr ? go(fr.o, [fr.along, r.l[0]], [fr.front, r.l[1]], [fr.side, r.l[2]]) : (b.j[r.at] ?? fr!.o);
  return r.d ? add(o, r.d) : o;
}

/* -------------------------------------------------------------------- pencil */

type P2 = readonly [number, number];
/** A round blob: centre and radius. Every part of the body is the skin stretched over a few of these. */
type Blob = readonly [V3, number];
const n1 = (x: number) => Math.round(x * 100) / 100;

function hull(pts: P2[]): P2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (src: P2[]) => { const h: P2[] = []; for (const q of src) { while (h.length > 1 && turn(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
const xy = (q: P2) => `${n1(q[0])} ${n1(q[1])}`;
/** Point i with its corner rounded off: line to just before it, curve to just after it. */
function corner(a: P2, p: P2, b: P2): string {
  const toward = (q: P2): P2 => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const k = Math.min(0.5, 2 / l); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
  const start = toward(a); return `${xy(start)}Q${xy(p)} ${xy(toward(b))}`;
}
const closed = (p: readonly P2[]) => (p.length > 2 ? `M${p.map((q, i) => corner(p.at(i - 1)!, q, p[(i + 1) % p.length]!)).join('L')}Z` : '');
const open = (p: readonly P2[]) => (p.length > 1 ? `M${xy(p[0]!)}${p.slice(1, -1).map((q, i) => `L${corner(p[i]!, q, p[i + 2]!)}`).join('')}L${xy(p.at(-1)!)}` : '');
const RING = Array.from({ length: 20 }, (_, i) => [Math.cos((i / 10) * Math.PI), Math.sin((i / 10) * Math.PI)] as const);

/** Straight-line (no perspective) camera. */
export function camera(yaw: number, pitch: number) {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  const at = (v: V3): P2 => { const d = v[2] * cy + v[0] * sy; return [v[0] * cy - v[2] * sy, -(v[1] * cp - d * sp)]; };
  /** The direction from the scene to the eye. */
  const eye: V3 = [sy * cp, sp, cy * cp];
  return { at, eye };
}
type Camera = ReturnType<typeof camera>;
const skin = (c: Camera, b: readonly Blob[]) => hull(b.flatMap(([v, r]) => { const [x, y] = c.at(v); return RING.map(([i, k]): P2 => [x + i * r, y + k * r]); }));
const blobs = (c: Camera, ...b: Blob[]) => closed(skin(c, b));
/** The outline of a limb where it leaves the trunk: open at the joint, so shoulder and hip read as one body. */
function root(c: Camera, a: Blob, b: Blob): string {
  const o = c.at(a[0]), e = c.at(b[0]); const d: P2 = [e[0] - o[0], e[1] - o[1]]; const l = Math.hypot(...d); const p = skin(c, [a, b]);
  if (l < 0.4 * len(sub(b[0], a[0]))) return ''; // pointing at the viewer: the joint is hidden behind the rest
  const keep = p.map((q) => ((q[0] - o[0]) * d[0] + (q[1] - o[1]) * d[1]) / l > -0.2 * a[1]); const first = keep.findIndex((k, i) => k && !keep.at(i - 1));
  return open([...p.slice(first), ...p.slice(0, first)].filter((_, i) => keep[(i + first) % p.length]));
}
/** Skin over a chain of blobs: concave where the body is. */
const chain = (c: Camera, b: Blob[]) => b.slice(1).map((x, i) => blobs(c, b[i]!, x)).join('');

const on = (f: Frame, along: number, front: number, side: number): V3 => go(f.o, [f.along, along], [f.front, front], [f.side, side]);

/** Muscle areas: on which part, and blobs of [along, front, outward, radius] in cm. `n` = the way the surface faces: [front, outward]. */
type Patch = { on: string; b: readonly (readonly [number, number, number, number])[]; n?: readonly [number, number]; both?: true };
const PATCH: Partial<Record<Muscle, Patch[]>> = {
  quads: [{ on: 'thigh', n: [1, 1.2], b: [[8, 4, 1, 4.5], [18, 4.3, 1, 4.8], [35, 2.2, 0, 3.5]] }],
  hamstrings: [{ on: 'thigh', n: [-1, 1.6], b: [[14, -4.2, 0, 4], [22, -3.8, 0, 4], [37, -2, 0, 3]] }],
  glutes: [{ on: 'thigh', n: [-1, 1.6], b: [[-3, -5.3, 0, 5.3], [6, -5.4, 0, 3.7]] }],
  calves: [{ on: 'shin', b: [[4, -1.6, 0, 3.6], [13, -2.6, 0, 4.2], [25, -1.4, 0, 2.6]] }],
  adductors: [{ on: 'thigh', b: [[4, 0, -4, 4.4], [18, 0, -4, 4.2], [34, 0, -2, 3]] }],
  abductors: [{ on: 'thigh', b: [[-6, 0.5, 2.6, 4.8], [9, 0.5, 4.4, 3.8]] }],
  biceps: [{ on: 'upperArm', n: [1, 1.5], b: [[10, 1.7, 0, 3.2], [18, 1.9, 0, 3.3], [27, 0.9, 0, 2.5]] }],
  triceps: [{ on: 'upperArm', n: [-1, 1.5], b: [[7, -2, 0, 3], [15, -1.9, 0, 3.2], [27, -1, 0, 2.4]] }],
  forearms: [{ on: 'foreArm', b: [[2, 0, 0, 3.2], [8, 0, 0, 3.8], [20, 0, 0, 2.5]] }],
  front_delts: [{ on: 'upperArm', b: [[0, 2, 0.5, 4.4], [9, 1.6, 0.5, 2.8]] }],
  side_delts: [{ on: 'upperArm', b: [[0, 0, 1.6, 4.8], [10, 0, 1.2, 2.8]] }],
  rear_delts: [{ on: 'upperArm', b: [[0, -2, 0.5, 4.4], [9, -1.6, 0.5, 2.8]] }],
  chest: [{ on: 'chest', both: true, n: [1, 0.8], b: [[-8, 6, 5.5, 4.6], [-13, 6, 5.5, 4.6], [-7, 4.4, 12, 3.6], [-14, 4, 11, 4]] }],
  chest_upper: [{ on: 'chest', both: true, n: [1, 0.8], b: [[-6, 5, 5.5, 4.2], [-10.5, 6.2, 5.5, 4.2], [-5, 4, 12, 3.4]] }],
  lats: [{ on: 'chest', both: true, n: [-1, 0.75], b: [[-10, -4.6, 10, 4.8], [-18, -4.6, 8, 4.4], [-27, -4, 4, 3]] }],
  upper_back: [{ on: 'chest', both: true, n: [-1, 0.3], b: [[-3, -5, 5, 4], [-14, -5.6, 5, 4]] }],
  traps: [{ on: 'chest', both: true, n: [-1, 0.9], b: [[4, -2, 2, 4], [0, -2, 10, 3.6], [-6, -4.6, 3, 4]] }],
  lower_back: [{ on: 'belly', both: true, n: [-1, 0.4], b: [[-10, -5, 3, 3.8], [4, -4.6, 3, 3.8]] }],
  abs: [{ on: 'belly', both: true, n: [1, 0.6], b: [[-10, 4, 2.6, 4], [0, 3.8, 2.6, 4], [10, 4.6, 2.6, 4]] }],
  obliques: [{ on: 'belly', both: true, n: [0.5, 1], b: [[-9, 1.6, 6.4, 3.8], [2, 1.4, 5.8, 3.4], [10, 1.6, 7, 3.6]] }],
};

const SHAPE = {
  thigh: [[0, 0, 0, 9.2], [15, 0.6, 0, 8.6], [36, 0.4, 0, 5.8], [43, 0, 0, 5.5]],
  shin: [[0, 0, 0, 5.4], [12, -1.2, 0, 5.7], [30, 0, 0, 3.8], [42, 0, 0, 3.4]],
  upperArm: [[0, 0, 0, 6.2], [14, 0, 0, 5], [30, 0, 0, 3.8]],
  foreArm: [[0, 0, 0, 3.8], [8, 0.2, 0, 4.2], [26, 0, 0, 2.6]],
} as const;
const limb = (f: Frame, k: keyof typeof SHAPE): Blob[] => SHAPE[k].map(([a, b, c, r]) => [on(f, a, b, c), r]);

const isFar = (k: Side, yaw: number) => k === 'L' && Math.abs(cos(yaw)) > 0.7;
function patches(c: Camera, b: Body, { muscles, only, yaw }: Demo, part: 'arm' | 'leg' | 'trunk' | 'shoulder', k: Side): Shape[] {
  const out: Shape[] = []; if (only && part !== 'trunk' && k !== only) return out; const pale = part !== 'trunk' && !only && isFar(k, yaw) ? ' far' : '';
  for (const m of muscles) for (const p of PATCH[m] ?? []) {
    const where = p.on === 'thigh' || p.on === 'shin' ? 'leg' : m.endsWith('_delts') ? 'shoulder' : p.on === 'upperArm' || p.on === 'foreArm' ? 'arm' : 'trunk'; if (where !== part) continue;
    for (const s of p.both ? (only === 'R' ? [1] : only ? [-1] : [1, -1]) : [1]) {
      const f = b.f[p.both ? p.on : `${p.on}${k}`]!; const out1 = dot(f.side, c.eye) * s;
      // On a limb both the inner and the outer side show the front or the back edge.
      const facing = !p.n ? 1 : p.n[0] * dot(f.front, c.eye) + p.n[1] * (p.both ? out1 : Math.abs(out1));
      out.push({ c: `d-hot${pale}`, d: blobs(c, ...p.b.map(([a, fr, sd, r]): Blob => [on(f, a, fr, sd * s), r])), o: n1(clamp((facing + 0.02) / 0.24, 0, 1)) });
    }
  }
  return out;
}

/** A limb is a line drawing with a flat fill laid over it; the far one is paler in a side view. */
const body = (k: Side, yaw: number, line: string, top: string, rest: string): Shape[] => { const far = isFar(k, yaw) ? ' far' : ''; return [{ c: `d-line${far}`, d: line + rest }, { c: `d-skin${far}`, d: top + rest }]; };

function arm(c: Camera, b: Body, k: Side, demo: Demo): Shape[] {
  const { palms, yaw } = demo;
  const u = limb(b.f[`upperArm${k}`]!, 'upperArm'), l = limb(b.f[`foreArm${k}`]!, 'foreArm'), h = b.f[`hand${k}`]!;
  const rest = chain(c, u.slice(1)) + chain(c, l) + (palms ? blobs(c, [h.o, 2.7], [b.j[`grip${k}`]!, 2.6]) + blobs(c, [b.j[`grip${k}`]!, 2.6], [go(b.j[`grip${k}`]!, [palms, 9]), 1.8]) : blobs(c, [h.o, 2.7], [on(h, 4, 0, 0), 3.4], [on(h, 8.4, 0, 0), 3.5]));
  return [...body(k, yaw, root(c, u[0]!, u[1]!), blobs(c, u[0]!, u[1]!), rest), ...patches(c, b, demo, 'arm', k), ...(isFar(k, yaw) || k === 'R' ? patches(c, b, demo, 'shoulder', k) : [])];
}
function leg(c: Camera, b: Body, k: Side, demo: Demo): Shape[] {
  const { toes, yaw } = demo;
  const u = limb(b.f[`thigh${k}`]!, 'thigh'), l = limb(b.f[`shin${k}`]!, 'shin'), t = b.f[`foot${k}`]!;
  const foot = blobs(c, [on(t, -3.6, -4.4, 0), 3.5], [on(t, 0, 0, 0), 3.4], [on(t, 6, -3.4, 0), 3.6], [on(t, 13, -5.2, 0), 2.8]) + blobs(c, [on(t, 13, -5.2, 0), 2.8], [toes ? go(on(t, 13, -5.6, 0), [toes, 5.5]) : on(t, 18, -5.9, 0), 2.1]);
  return [...body(k, yaw, root(c, u[0]!, u[1]!), blobs(c, u[0]!, u[1]!), chain(c, u.slice(1)) + chain(c, l) + foot), ...patches(c, b, demo, 'leg', k)];
}
function trunk(c: Camera, b: Body, demo: Demo): Shape[] {
  const p = b.f.pelvis!, w = b.f.belly!, t = b.f.chest!, h = b.f.head!; const two = (f: Frame, a: number, fr: number, s: number, r: number): Blob[] => [[on(f, a, fr, s), r], [on(f, a, fr, -s), r]];
  const sh: Blob[] = [[b.j.shoulderR!, 6.4], [b.j.shoulderL!, 6.4]];
  const d = blobs(c, ...two(p, 0, 0, 8, 9.4), ...two(p, -2, -3.4, 6.5, 8.6), ...two(p, 8, 0.4, 6.5, 8.6)) + blobs(c, ...two(p, 8, 0.4, 6.5, 8.6), ...two(w, 3, 0.2, 5.5, 8.2)) + blobs(c, ...two(w, 3, 0.2, 5.5, 8.2), ...two(t, -13, 1, 7.5, 9.8))
    + blobs(c, ...two(t, -13, 1, 7.5, 9.8), ...sh, ...two(t, -4, 0, 8, 7)) + blobs(c, ...sh, [on(t, 4, -0.5, 0), 5]) + blobs(c, [on(t, 2, -0.5, 0), 5], [on(h, 9, 0.5, 0), 4.6]);
  const head = blobs(c, [on(h, 18.5, -0.6, 0), 9.2], [on(h, 15, 1.6, 0), 8], [on(h, 9.5, 4, 0), 4.4]);
  return [{ c: 'd-line', d: d + head }, { c: 'd-skin', d: d + head }, ...patches(c, b, demo, 'trunk', 'R'), ...(isFar('L', demo.yaw) ? [] : [...patches(c, b, demo, 'shoulder', 'L'), ...patches(c, b, demo, 'shoulder', 'R')])];
}

function gear(c: Camera, b: Body, g: Gear): Shape[] {
  if (g.k === 'cable' || g.k === 'band') return [{ c: `d-${g.k}`, d: open(g.pts.map((p) => c.at(place(b, p)))) }];
  const tone = `d-${g.tone ?? (g.k === 'box' ? 'pad' : g.k === 'disc' ? 'weight' : 'metal')}`;
  if (g.k === 'rod') return [{ c: tone, d: blobs(c, [place(b, g.a), g.r ?? 1.5], [place(b, g.b), g.r ?? 1.5]) }];
  if (g.k === 'ball') return [{ c: tone, d: blobs(c, [place(b, g.at), g.r]) }];
  if (g.k === 'disc') {
    const o = place(b, g.at); const ax = unit(g.along ? sub(place(b, g.along[1]), place(b, g.along[0])) : (g.axis ?? [0, 0, 1])); const e1 = unit(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); const e2 = cross(ax, e1); const w = (g.w ?? 4) / 2; const s = dot(ax, c.eye) >= 0 ? 1 : -1;
    const ring = (r: number, off: number) => RING.concat(RING.map(([x, y]) => [x * 0.9877 - y * 0.1564, x * 0.1564 + y * 0.9877] as const)).map(([x, y]) => c.at(go(o, [e1, x * r], [e2, y * r], [ax, off])));
    return [{ c: tone, d: closed(hull([...ring(g.r, w), ...ring(g.r, -w)])) }, { c: 'd-rim', d: closed(hull(ring(g.hub ?? g.r * 0.62, w * s))) }];
  }
  const o = place(b, g.at); const r = g.r ?? 2; const yw = g.yaw ?? 0; const rt = g.rot ?? 0; const hx: V3 = [cos(yw), 0, -sin(yw)];
  const X: V3 = [hx[0] * cos(rt), sin(rt), hx[2] * cos(rt)]; const Y: V3 = [-hx[0] * sin(rt), cos(rt), -hx[2] * sin(rt)]; const Z = cross(X, Y);
  const [a, h, w] = g.size.map((x) => Math.max(0.1, x / 2 - r)) as [number, number, number];
  const vertex = (x: number, y: number, z: number, y2 = 0): V3 => go(o, [X, x * a], [Y, y * h + y2], [Z, z * w]);
  const all = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Blob => [vertex(x, y, z), r])));
  const sees = dot(Y, c.eye); const top = Math.abs(sees) > 0.06 ? closed(hull([[-1, -1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, z]) => { const q = c.at(vertex(x!, sees > 0 ? 1 : -1, z!, sees > 0 ? r : -r)); return RING.map(([i, k]): P2 => [q[0] + i * r * 0.5, q[1] + k * r * 0.5 * Math.abs(sees)]); }))) : '';
  return [{ c: tone, d: blobs(c, ...all) }, { c: `${tone} face`, d: top }];
}

/** The whole scene at time t (0 start … 1 end). Always the same number of shapes in the same order. */
export function draw(demo: Demo, t: number): Shape[] {
  const b = solve(poseAt(demo.poses, t)); const c = camera(demo.yaw, demo.pitch); const out: Shape[] = [];
  for (const l of demo.order ?? LAYERS) {
    for (const g of demo.gear) if ((g.layer ?? 'back') === l) out.push(...gear(c, b, g));
    if (l === 'armL') out.push(...arm(c, b, 'L', demo)); if (l === 'armR') out.push(...arm(c, b, 'R', demo));
    if (l === 'legL') out.push(...leg(c, b, 'L', demo)); if (l === 'legR') out.push(...leg(c, b, 'R', demo));
    if (l === 'trunk') out.push(...trunk(c, b, demo));
  }
  return out;
}

const nums = (d: string) => d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
export interface Frame2D { box: readonly [number, number, number, number]; ground: string }
/** A 4:3 window that holds the whole movement, and the patch of ground under it. */
export function frame(demo: Demo): Frame2D {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) for (const s of draw(demo, t)) { const v = nums(s.d); for (let i = 0; i < v.length; i += 2) { x0 = Math.min(x0, v[i]!); x1 = Math.max(x1, v[i]!); y0 = Math.min(y0, v[i + 1]!); y1 = Math.max(y1, v[i + 1]!); } }
  let ground = '';
  if (demo.ground !== null) {
    const c = camera(demo.yaw, demo.pitch); const mx = (x0 + x1) / 2; const rx = (x1 - x0) / 2 + 6; const g = c.at([0, demo.ground, 0])[1]; const ry = Math.max(7, 34 * sin(demo.pitch) + 4);
    ground = closed(Array.from({ length: 60 }, (_, i): P2 => [mx + rx * cos(i * 6), g + ry * sin(i * 6)])); y1 = Math.max(y1, g + ry); x0 = mx - rx; x1 = mx + rx;
  }
  if (demo.zoom) { const [zx, zy, zw] = demo.zoom; return { box: [n1(zx - zw / 2), n1(zy - (zw * 3) / 8), zw, n1(zw * 0.75)], ground }; }
  const w = Math.max(x1 - x0 + 12, ((y1 - y0 + 12) * 4) / 3, 150); const h = (w * 3) / 4; const cx = (x0 + x1) / 2;
  return { box: [n1(cx - w / 2), n1(y1 + 6 - h + Math.max(0, h - (y1 - y0 + 12)) / 2), n1(w), n1(h)], ground };
}

/* ------------------------------------------------------------ building blocks */

const flip = (v: V3): V3 => [v[0], v[1], -v[2]];
/** Hands: a point to hold (right hand; the left mirrors it) and the way the elbow points. */
const hold = (to: V3, elbow: V3 = [0, -1, 0.4]): Arm => ({ to, elbow });
const onBody = (of: 'chest' | 'head' | 'pelvis', on: V3, elbow: V3): Arm => ({ on, of, elbow });
const bendArm = (flex: number, out: number, elbow: number, inward = 0, wrist = 0): Arm => ({ a: [flex, out, elbow, inward], wrist });
/** Feet flat (ankle position), or on the ball of the foot. */
const foot = (to: V3, o: { knee?: V3; pitch?: number; ball?: true; out?: number; loose?: true } = {}): Leg => ({ to, knee: o.knee ?? [1, 0, 0.25], foot: o.pitch ?? 0, ball: o.ball ? 1 : 0, out: o.out ?? 10, loose: o.loose ? 1 : 0 });
const bendLeg = (flex: number, out: number, knee: number, point = 0): Leg => ({ a: [flex, out, knee], point });
const mirrorArm = (a: Arm): Arm => ('to' in a ? { to: flip(a.to), elbow: flip(a.elbow) } : a);
const mirrorLeg = (l: Leg): Leg => ('to' in l ? { ...l, to: flip(l.to), knee: flip(l.knee) } : l);

type Draft = Partial<Omit<Pose, 'armR' | 'armL' | 'legR' | 'legL'>> & { arms?: Arm; armR?: Arm; armL?: Arm; legs?: Leg; legR?: Leg; legL?: Leg };
const REST = bendArm(2, 7, 14); const STAND = foot([-4, 8, 11]);
const pose = (d: Draft): Pose => {
  const { arms = REST, legs = STAND, armR = arms, armL = mirrorArm(arms), legR = legs, legL = mirrorLeg(legs), ...p } = d;
  return { hip: [-2, 92.4, 0], lean: 0, turn: 0, spine: 0, neck: 0, shrug: 0, reach: 0, ...p, armR, armL, legR, legL };
};
/** Poses that share everything except what is listed for each. */
const moves = (same: Draft, ...each: Draft[]): Pose[] => each.map((e) => pose({ ...same, ...e }));

const off = (at: string, ...d: [number, number, number]): Ref => ({ at, d });
const loc = (at: string, ...l: [number, number, number]): Ref => ({ at, l });
const box = (at: Ref, size: V3, o: Partial<Extract<Gear, { k: 'box' }>> = {}): Gear => ({ k: 'box', at, size, ...o });
const rod = (a: Ref, b: Ref, o: Partial<Extract<Gear, { k: 'rod' }>> = {}): Gear => ({ k: 'rod', a, b, ...o });
const disc = (at: Ref, r: number, o: Partial<Extract<Gear, { k: 'disc' }>> = {}): Gear => ({ k: 'disc', at, r, ...o });
const cable = (pts: Ref[], layer: Layer = 'near'): Gear => ({ k: 'cable', pts, layer });
const band = (pts: Ref[], layer: Layer = 'near'): Gear => ({ k: 'band', pts, layer });

/** A bar through both hands (or resting on `at`), with a plate on each side. */
const barbell = (o: { at?: string; half?: number; plate?: number; layer?: Layer; l?: V3 } = {}): Gear[] => {
  const at = o.at ?? 'grips'; const h = o.half ?? 58; const r = o.plate ?? 16; const p = (z: number): Ref => (o.l ? { at, l: [o.l[0], o.l[1], z] } : { at, d: [0, 0, z] });
  return [disc(p(-h + 9), r, { layer: 'back' }), rod(p(-h), p(h), { r: 1.3, layer: o.layer ?? 'near' }), ...(r ? [disc(p(h - 9), r, { layer: 'front' })] : [])];
};
const shortBar = (half: number, layer: Layer = 'near'): Gear[] => [rod(off('grips', 0, 0, -half), off('grips', 0, 0, half), { r: 1.3, layer })];
/** Dumbbells: `z` = lying across, `front` = thumbs-up grip, `x` = along the body. */
const dumbbell = (k: Side, axis: 'z' | 'x' | 'front'): Gear[] => {
  const p = (d: number): Ref => (axis === 'z' ? { at: `grip${k}`, d: [0, 0, d] } : axis === 'x' ? { at: `grip${k}`, d: [d, 0, 0] } : { at: `hand${k}`, l: [8.4, d, 0] });
  const under: Layer = k === 'R' ? 'over' : 'back'; const over: Layer = k === 'R' ? 'front' : 'far'; const along: [Ref, Ref] = [p(-9), p(9)];
  return [disc(p(-10), 6.4, { w: 7, along, layer: under }), rod(p(-10), p(10), { r: 1.5, layer: under }), disc(p(10), 6.4, { w: 7, along, layer: axis === 'z' ? over : under })];
};
const dumbbells = (axis: 'z' | 'x' | 'front' = 'z') => [...dumbbell('L', axis), ...dumbbell('R', axis)];

const flatBench = (x: number, l: number, top = 43): Gear[] => [
  rod([x - l / 2 + 16, 3, -15], [x - l / 2 + 16, 3, 15], { tone: 'frame' }), rod([x + l / 2 - 16, 3, -15], [x + l / 2 - 16, 3, 15], { tone: 'frame' }),
  rod([x - l / 2 + 16, 3, 0], [x - l / 2 + 16, top - 8, 0], { tone: 'frame', r: 2 }), rod([x + l / 2 - 16, 3, 0], [x + l / 2 - 16, top - 8, 0], { tone: 'frame', r: 2 }), box([x, top - 4, 0], [l, 8, 28], { r: 3 })];
/** A seat with a backrest behind a trunk that leans by `lean`; `hip` is the pose's hip. */
const seat = (hip: V3, lean: number, o: { back?: number; long?: number; x?: number } = {}): Gear[] => {
  const top = hip[1] - 9.5; const u: V3 = [sin(lean), cos(lean), 0]; const fr: V3 = [cos(lean), -sin(lean), 0]; const b = o.back ?? 62; const sx = hip[0] + (o.x ?? 9);
  return [rod([hip[0] - 26, 3, 0], [hip[0] + 34, 3, 0], { tone: 'frame', r: 2 }), rod([hip[0] + 4, 3, 0], [hip[0] + 4, top - 6, 0], { tone: 'frame', r: 2.4 }),
    ...(b ? [box(go(hip, [u, b / 2 + 2], [fr, -16]), [b, 7, 30], { rot: 90 - lean, r: 3 })] : []), box([sx, top - 4, 0], [o.long ?? 44, 8, 34], { r: 3 })];
};
/** A cable column. `y` is the pulley height. */
const tower = (x: number, y: number, z = 0, h = 196, inside = -1): Gear[] => [
  box([x, 2.5, z], [30, 5, 34], { tone: 'frame', r: 1.5 }), box([x - inside * 9, h / 2, z], [6, h, 8], { tone: 'frame', r: 1.5 }), box([x - inside * 9, 26, z], [13, 42, 18], { tone: 'weight', r: 1.5 }), disc([x, y, z], 5, { w: 3, tone: 'metal', hub: 1.6 })];
const rails = (x: number, h = 190, z = 50): Gear[] => [-z, z].map((q) => rod([x, 2, q], [x, h, q], { tone: 'frame', r: 1.6 }));
/** A padded roller across both shins. */
const roller = (at: 'front' | 'back', along = 34): Gear[] => {
  const f = at === 'front' ? 8 : -8.5; const p = (k: Side, s: number): Ref => ({ at: `shin${k}`, l: [along, f, s] });
  return [rod(p('L', 7), p('R', 7), { r: 4, tone: 'pad', layer: 'over' })];
};

/** A lift as written below: poses go from the hard end to the easy end when `down` is set, and are turned around on the way out. */
type Spec = Pick<Demo, 'poses' | 'gear' | 'order' | 'toes' | 'palms' | 'zoom' | 'only'> & Partial<Pick<Demo, 'yaw' | 'pitch' | 'ground' | 'down' | 'hold'>> & { he: string; en: string; also?: Muscle[] };

/* --------------------------------------------------------------------- lifts */

const flatFeet = foot([40, 8, 19], { knee: [0.4, 1, 0.2] });
const sitFeet = (x = 46): Leg => foot([x, 8, 15], { knee: [0.6, 1, 0.1] });
const LYING: Draft = { hip: [0, 55, 0], lean: -90, neck: 6, legs: flatFeet };
/** Straight body on the toes, from the ball of the foot to the shoulders, `rise` degrees above level. */
const plankLine = (rise: number, toe: V3, d: Draft = {}): Draft => ({ pin: { j: 'balls', to: toe }, lean: 90 - rise, legs: bendLeg(0, 0, 0), neck: -8, ...d });
/** Kneeling, shins flat on the floor. */
const kneel = (d: Draft): Draft => ({ pin: { j: 'knees', to: [0, 6, 0] }, ...d });
const SIT_UP: V3 = [0, 52, 0];

const LIFTS: Record<string, Spec> = {
  /* ---- chest ---- */
  'incline-machine-press': {
    he: 'יושבים במשענת מוטה לאחור ודוחפים את הידיות מהחזה העליון קדימה ולמעלה.', en: 'Seated against a reclined pad, pressing the handles from the upper chest forward and up.',
    poses: moves({ hip: SIT_UP, lean: -32, neck: 14, legs: sitFeet() }, { arms: hold([-6, 113, 32], [-0.3, -1, 1.1]) }, { arms: hold([14, 142, 22], [-0.3, -1, 1.1]) }),
    gear: [...seat(SIT_UP, -32), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 42 : -42; const l: Layer = k === 'R' ? 'over' : 'back'; return [rod([-62, 118, z], { at: `grip${k}`, d: [0, 0, z / 6] }, { tone: 'frame', r: 2 }), rod({ at: `grip${k}`, d: [0, 0, -7] }, { at: `grip${k}`, d: [0, 0, 7] }, { layer: l }), rod([-62, 118, z], [-62, 4, z], { tone: 'frame', r: 2, layer: 'back' })]; })],
  },
  'incline-dumbbell-press': {
    he: 'שוכבים על ספסל בשיפוע ודוחפים שתי משקולות יד מצידי החזה העליון אל מעל הכתפיים.', en: 'Lying on an incline bench, pressing two dumbbells from beside the upper chest to over the shoulders.',
    down: true, poses: moves({ hip: SIT_UP, lean: -58, neck: 12, legs: sitFeet() }, { arms: hold([-30, 97, 36], [0.1, -1, 1]) }, { arms: hold([-40, 141, 21], [0.1, -1, 1]) }),
    gear: [...seat(SIT_UP, -58, { back: 74 }), rod([-38, 3, 0], [-38, 60, 0], { tone: 'frame', r: 2 }), ...dumbbells()], yaw: 22,
  },
  'incline-smith-press': {
    he: 'שוכבים על ספסל בשיפוע ודוחפים מוט שנע על מסילות, מהחזה העליון ישר למעלה.', en: 'Lying on an incline bench, pressing a bar that runs on rails straight up from the upper chest.',
    down: true, poses: moves({ hip: SIT_UP, lean: -58, neck: 12, legs: sitFeet() }, { arms: hold([-32, 94, 32], [0.1, -1, 0.9]) }, { arms: hold([-32, 140, 32], [0.1, -1, 0.9]) }),
    gear: [...rails(-32, 172, 54), ...seat(SIT_UP, -58, { back: 74 }), rod([-38, 3, 0], [-38, 60, 0], { tone: 'frame', r: 2 }), ...barbell({ half: 66, plate: 14 })],
  },
  'feet-elevated-push-up': {
    he: 'שכיבת סמיכה כשכפות הרגליים על ספסל: החזה יורד אל בין הידיים והגוף נשאר ישר.', en: 'A push-up with the feet on a bench: the chest drops between the hands while the body stays straight.',
    down: true, poses: moves({ arms: hold([64, 3, 27], [-1, 0.6, 0.9]) }, plankLine(-11, [-72, 39, 0]), plankLine(6, [-72, 39, 0])),
    gear: flatBench(-90, 60, 38), toes: [1, 0, 0], palms: [1, 0, 0], also: ['triceps'],
  },
  'machine-chest-press': {
    he: 'יושבים זקוף מול הידיות ודוחפים אותן מהחזה ישר קדימה.', en: 'Seated upright, pressing the handles straight forward from the chest.',
    poses: moves({ hip: SIT_UP, lean: -8, legs: sitFeet() }, { arms: hold([10, 94, 33], [-0.7, -0.5, 1]) }, { arms: hold([50, 98, 22], [-0.7, -0.5, 1]) }),
    gear: [...seat(SIT_UP, -8), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const s = k === 'R' ? 1 : -1; const l: Layer = k === 'R' ? 'over' : 'back'; return [rod([18, 158, 36 * s], { at: `grip${k}`, d: [2, 8, 4 * s] }, { tone: 'frame', r: 2 }), rod({ at: `grip${k}`, d: [2, 8, 4 * s] }, { at: `grip${k}`, d: [0, -7, 0] }, { layer: l })]; }), rod([-26, 158, -36], [18, 158, -36], { tone: 'frame', r: 2 }), rod([-26, 158, 36], [18, 158, 36], { tone: 'frame', r: 2 }), rod([-26, 158, -36], [-26, 158, 36], { tone: 'frame', r: 2 }), rod([-26, 4, 0], [-26, 158, 0], { tone: 'frame', r: 2.4 })], yaw: 40, pitch: 12,
  },
  'barbell-bench-press': {
    he: 'שוכבים על ספסל שטוח, מורידים מוט אל החזה ודוחפים אותו עד שהוא מעל הכתפיים.', en: 'Lying on a flat bench, lowering a barbell to the chest and pressing it back over the shoulders.',
    down: true, poses: moves(LYING, { arms: hold([-35, 72, 34], [0.2, -1, 0.9]) }, { arms: hold([-46, 115, 32], [0.2, -1, 0.9]) }),
    gear: [...flatBench(-22, 124), ...barbell()], yaw: 22,
  },
  'close-grip-bench-press': {
    he: 'שוכבים על ספסל שטוח באחיזה ברוחב הכתפיים, המרפקים קרובים לגוף, ודוחפים את המוט מהחזה למעלה.', en: 'Lying on a flat bench with a shoulder-width grip and elbows close to the body, pressing the bar up from the chest.',
    down: true, poses: moves(LYING, { arms: hold([-32, 72, 17], [1, -1, 0.15]) }, { arms: hold([-46, 117, 17], [1, -1, 0.15]) }),
    gear: [...flatBench(-22, 124), ...barbell()], yaw: 22,
  },
  'dumbbell-bench-press': {
    he: 'שוכבים על ספסל שטוח ודוחפים שתי משקולות יד מצידי החזה אל מעל הכתפיים.', en: 'Lying on a flat bench, pressing two dumbbells from beside the chest to over the shoulders.',
    down: true, poses: moves(LYING, { arms: hold([-35, 73, 38], [0.2, -1, 0.9]) }, { arms: hold([-48, 117, 20], [0.2, -1, 0.9]) }),
    gear: [...flatBench(-22, 124), ...dumbbells()], yaw: 20,
  },
  'dumbbell-floor-press': {
    he: 'שוכבים על הרצפה בברכיים כפופות, הזרוע נוגעת ברצפה למטה, ודוחפים שתי משקולות יד למעלה.', en: 'Lying on the floor with bent knees, the upper arms touching the floor at the bottom, pressing two dumbbells up.',
    down: true, poses: moves({ ...LYING, hip: [0, 12, 0], legs: foot([44, 8, 14], { knee: [0, 1, 0.1] }) }, { arms: hold([-36, 38, 38], [0.5, -1, 0.8]) }, { arms: hold([-48, 74, 20], [0.5, -1, 0.8]) }),
    gear: dumbbells(), yaw: 22, pitch: 14,
  },
  'push-up': {
    he: 'שכיבת סמיכה על הרצפה: הגוף ישר מהעקבים עד הראש, החזה יורד כמעט עד הרצפה וחוזר למעלה.', en: 'A push-up on the floor: the body stays straight from heels to head while the chest drops almost to the floor and rises.',
    down: true, poses: moves({ arms: hold([68, 3, 27], [-1, 0.6, 0.9]) }, plankLine(3, [-66, 0, 0]), plankLine(20, [-66, 0, 0])),
    gear: [], toes: [1, 0, 0], palms: [1, 0, 0], also: ['triceps'],
  },
  dips: {
    he: 'נתמכים בידיים על מקבילים, יורדים עד שהזרועות כמעט מקבילות לרצפה ודוחפים חזרה למעלה.', en: 'Supported on parallel bars, lowering until the upper arms are about level and pushing back up.',
    down: true, poses: moves({ legs: bendLeg(14, 2, 78, 25) }, { pin: { j: 'chest', to: [12, 122, 0] }, lean: 28, neck: -14, arms: hold([0, 100, 27], [-1, 0.5, 0.25]) }, { pin: { j: 'chest', to: [3, 161, 0] }, lean: 12, neck: -4, arms: hold([0, 100, 27], [-1, 0.5, 0.25]) }),
    gear: [-27, 27].flatMap((z): Gear[] => { const l: Layer = z > 0 ? 'over' : 'back'; return [rod([-34, 98, z], [34, 98, z], { r: 2, layer: l }), rod([30, 2, z], [30, 98, z], { tone: 'frame', r: 2, layer: l }), rod([18, 3, z], [44, 3, z], { tone: 'frame', r: 2, layer: l })]; }),
  },
  'pec-deck': {
    he: 'יושבים עם הגב למשענת וסוגרים את הזרועות בקשת עד שהידיות נפגשות מול החזה.', en: 'Seated with the back on the pad, sweeping the arms together until the handles meet in front of the chest.',
    poses: moves({ hip: SIT_UP, lean: -4, legs: sitFeet(44) }, { arms: bendArm(86, 80, 24, 80) }, { arms: bendArm(86, 2, 24, 80) }),
    gear: [...seat(SIT_UP, -4), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 17 : -17; const l: Layer = k === 'R' ? 'over' : 'far'; return [rod([-4, 156, z], { at: `grip${k}`, d: [0, 54, 0] }, { tone: 'frame', r: 2, layer: l }), rod({ at: `grip${k}`, d: [0, 54, 0] }, { at: `grip${k}`, d: [0, -8, 0] }, { r: 1.8, layer: l })]; }), rod([-4, 156, -17], [-4, 156, 17], { tone: 'frame', r: 2.4 }), rod([-26, 156, 0], [-4, 156, 0], { tone: 'frame', r: 2.4 }), rod([-26, 3, 0], [-26, 156, 0], { tone: 'frame', r: 2.4 })],
    yaw: 70, pitch: 15,
  },
  'cable-fly': {
    he: 'עומדים בין שני כבלים בגובה הכתפיים ומקרבים את הידיים בקשת עד מול החזה.', en: 'Standing between two shoulder-height cables, bringing the hands together in an arc in front of the chest.',
    poses: moves({ hip: [-2, 90, 0], lean: 6, legR: foot([14, 8, 15]), legL: foot([-9, 0, -16], { ball: true, pitch: -20, out: 0 }) }, { arms: bendArm(84, 80, 22, 80) }, { arms: bendArm(84, 2, 22, 80) }),
    toes: [1, 0, 0], gear: [...tower(-20, 146, -104, 176, 0), ...tower(-20, 146, 104, 176, 0), cable([[-20, 146, -100], 'gripL'], 'back'), cable([[-20, 146, 100], 'gripR'], 'over')], yaw: 74, pitch: 13,
  },
  'low-to-high-cable-fly': {
    he: 'עומדים בין שני כבלים נמוכים ומניפים את הידיים בקשת מלמטה עד גובה הסנטר.', en: 'Standing between two low cables, sweeping the hands up and together to chin height.',
    poses: moves({ hip: [-2, 90, 0], lean: 4, legR: foot([14, 8, 15]), legL: foot([-9, 0, -16], { ball: true, pitch: -20, out: 0 }) }, { arms: bendArm(8, 36, 16, 60) }, { arms: bendArm(104, 3, 20, 80) }),
    toes: [1, 0, 0], gear: [...tower(-20, 22, -100, 176, 0), ...tower(-20, 22, 100, 176, 0), cable([[-20, 22, -96], 'gripL'], 'back'), cable([[-20, 22, 96], 'gripR'], 'over')], yaw: 74, pitch: 13,
  },
  'dumbbell-fly': {
    he: 'שוכבים על ספסל ופותחים את הזרועות לצדדים בקשת רחבה, במרפק כפוף מעט, וסוגרים מעל החזה.', en: 'Lying on a bench, opening the arms wide to the sides with softly bent elbows and closing them over the chest.',
    down: true, poses: moves({ ...LYING, legs: foot([38, 8, 24], { knee: [0.4, 1, 0.5] }) }, { arms: bendArm(86, 78, 24, 88) }, { arms: bendArm(88, 2, 22, 80) }),
    gear: [...flatBench(-22, 124), ...dumbbells('x')], yaw: 52, pitch: 20,
  },

  /* ---- shoulders ---- */
  'machine-shoulder-press': {
    he: 'יושבים צמוד למשענת ודוחפים את הידיות מגובה הכתפיים אל מעל הראש.', en: 'Seated against the pad, pressing the handles from shoulder height to overhead.',
    poses: moves({ hip: SIT_UP, lean: -8, legs: sitFeet() }, { arms: hold([12, 112, 34], [0.3, -1, 0.7]) }, { arms: hold([0, 160, 26], [0.3, -1, 0.7]) }),
    gear: [...seat(SIT_UP, -8), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 40 : -40; const l: Layer = k === 'R' ? 'over' : 'back'; return [rod([-52, 128, z], { at: `grip${k}`, d: [0, 0, z / 6] }, { tone: 'frame', r: 2 }), rod({ at: `grip${k}`, d: [-7, 0, 0] }, { at: `grip${k}`, d: [7, 0, 0] }, { layer: l }), rod([-52, 4, z], [-52, 128, z], { tone: 'frame', r: 2 })]; })],
  },
  'dumbbell-shoulder-press': {
    he: 'יושבים כמעט זקוף ודוחפים שתי משקולות יד מגובה האוזניים אל מעל הכתפיים.', en: 'Sitting almost upright, pressing two dumbbells from ear height to over the shoulders.',
    poses: moves({ hip: SIT_UP, lean: -8, legs: sitFeet() }, { arms: hold([2, 120, 42], [0.25, -1, 0.9]) }, { arms: hold([-4, 163, 22], [0.25, -1, 0.9]) }),
    gear: [...seat(SIT_UP, -8), ...dumbbells()], yaw: 50, pitch: 10,
  },
  'overhead-press': {
    he: 'עומדים ודוחפים מוט מהכתפיים, קרוב לפנים, עד שהוא מעל הראש.', en: 'Standing, pressing a barbell from the shoulders, close to the face, to overhead.',
    poses: moves({}, { lean: -5, neck: -4, arms: hold([13, 149, 26], [0.5, -1, 0.2]) }, { lean: 0, arms: hold([2, 204, 26], [0.5, -1, 0.3]) }),
    gear: barbell({ plate: 14 }), yaw: 34,
  },
  'landmine-press': {
    he: 'עומדים מול מוט שקצהו מעוגן ברצפה ודוחפים את הקצה השני ביד אחת מהכתף קדימה ולמעלה.', en: 'Standing in front of a bar anchored to the floor, pressing its free end from the shoulder forward and up with one hand.',
    poses: moves({ legR: foot([-8, 0, 11], { ball: true, pitch: -20, out: 0 }), legL: foot([18, 8, -11]), armL: bendArm(4, 8, 20) }, { hip: [-6, 89, 0], lean: 8, armR: hold([22, 137, 16], [-0.4, -1, 0.3]) }, { hip: [-2, 90, 0], lean: 12, reach: 4, armR: hold([64, 164, 10], [-0.4, -1, 0.3]) }),
    toes: [1, 0, 0], only: 'R', gear: [box([140, 4, 8], [16, 8, 18], { tone: 'frame' }), rod([140, 7, 8], { from: [140, 7, 8], to: 'gripR', k: 1.05 }, { r: 1.5, layer: 'over' }), disc({ from: [140, 7, 8], to: 'gripR', k: 0.9 }, 13, { along: ['gripR', [140, 7, 8]], layer: 'near' })],
  },
  'band-overhead-press': {
    he: 'עומדים על גומייה ודוחפים את שני קצותיה מגובה הכתפיים אל מעל הראש.', en: 'Standing on a band, pressing its ends from shoulder height to overhead.',
    poses: moves({}, { arms: hold([12, 150, 30], [0.4, -1, 0.5]) }, { arms: hold([2, 204, 22], [0.4, -1, 0.5]) }),
    gear: [band(['ballL', 'gripL'], 'back'), band(['ballR', 'gripR'], 'over')], yaw: 50,
  },
  'machine-lateral-raise': {
    he: 'יושבים במכונה, המרפקים כפופים נגד כריות, ומרימים את הזרועות לצדדים עד גובה הכתפיים.', en: 'Seated in the machine with bent elbows against the pads, raising the upper arms sideways to shoulder height.',
    poses: moves({ hip: SIT_UP, lean: 0, legs: sitFeet(42) }, { arms: bendArm(6, 10, 80) }, { arms: bendArm(6, 86, 80) }),
    gear: [...seat(SIT_UP, 0), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 17 : -17; const p = (a: number): Ref => ({ at: `foreArm${k}`, l: [a, 0, 7] }); return [rod([-14, 102, z], { at: `foreArm${k}`, l: [2, 0, 9] }, { tone: 'frame', r: 2 }), rod(p(1), p(15), { r: 3.4, tone: 'pad', layer: 'back' })]; }), rod([-14, 102, -17], [-14, 102, 17], { tone: 'frame', r: 2 })],
    yaw: 74, pitch: 10,
  },
  'cable-lateral-raise': {
    he: 'עומדים לצד כבל נמוך ומרימים את היד הרחוקה ממנו לצד עד גובה הכתף.', en: 'Standing beside a low cable, raising the far arm out to the side to shoulder height.',
    poses: moves({ armL: bendArm(4, 10, 10) }, { armR: bendArm(16, -8, 12) }, { armR: bendArm(14, 86, 12) }),
    gear: [...tower(4, 44, -84, 150, 0), cable([[4, 44, -80], 'gripR'], 'over')], yaw: 78, pitch: 13, only: 'R',
  },
  'dumbbell-lateral-raise': {
    he: 'עומדים ומרימים שתי משקולות יד לצדדים, במרפק רך, עד גובה הכתפיים.', en: 'Standing, raising two dumbbells out to the sides with soft elbows to shoulder height.',
    poses: moves({}, { arms: bendArm(8, 9, 14) }, { arms: bendArm(16, 86, 14) }),
    gear: dumbbells('front'), yaw: 80, pitch: 13,
  },
  'band-lateral-raise': {
    he: 'עומדים על גומייה ומרימים את קצותיה לצדדים עד גובה הכתפיים.', en: 'Standing on a band, raising its ends out to the sides to shoulder height.',
    poses: moves({}, { arms: bendArm(8, 12, 12) }, { arms: bendArm(14, 84, 12) }),
    gear: [band(['ballL', 'gripL'], 'far'), band(['ballR', 'gripR'], 'over')], yaw: 80, pitch: 13,
  },
  'reverse-pec-deck': {
    he: 'יושבים עם החזה למשענת ופותחים את הזרועות לאחור בקשת עד שהן בקו הגוף.', en: 'Seated facing the pad, sweeping the arms back in a wide arc until they are in line with the body.',
    poses: moves({ hip: SIT_UP, lean: 4, legs: foot([30, 8, 26], { knee: [0.6, 1, 0.6] }) }, { arms: bendArm(88, 2, 12, 60) }, { arms: bendArm(88, 84, 12, 60) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 2 }), box([19.5, 86, 0], [7, 40, 26], { r: 3, layer: 'back' }), rod([24, 3, 0], [24, 142, 0], { tone: 'frame', r: 2.4 }), rod([24, 142, 0], [4, 142, 0], { tone: 'frame', r: 2.4 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 17 : -17; return [rod([4, 142, 0], [4, 142, z], { tone: 'frame', r: 2 }), rod([4, 142, z], { at: `grip${k}`, d: [0, 38, 0] }, { tone: 'frame', r: 2 }), rod({ at: `grip${k}`, d: [0, 38, 0] }, { at: `grip${k}`, d: [0, -8, 0] }, { r: 1.8 })]; })],
    yaw: -56, pitch: 14, order: ['back', 'armL', 'far', 'armR', 'legL', 'legR', 'mid', 'trunk', 'near', 'over', 'front'],
  },
  'cable-rear-delt-fly': {
    he: 'עומדים מול שני כבלים מוצלבים בגובה הכתפיים ופותחים את הזרועות לצדדים ולאחור.', en: 'Standing before two crossed shoulder-height cables, opening the arms out and back.',
    poses: moves({ hip: [-2, 92, 0] }, { arms: bendArm(88, -6, 8, 60) }, { arms: bendArm(88, 82, 8, 60) }),
    gear: [...tower(62, 150, -62, 176, 0), ...tower(62, 150, 62, 176, 0), cable([[62, 150, -60], 'gripR'], 'back'), cable([[62, 150, 60], 'gripL'], 'back')],
    yaw: -58, pitch: 12, order: ['back', 'armL', 'far', 'armR', 'legL', 'legR', 'mid', 'trunk', 'near', 'over', 'front'],
  },
  'dumbbell-rear-delt-fly': {
    he: 'שוכבים על הבטן על ספסל בשיפוע ומרימים שתי משקולות יד לצדדים בקשת רחבה.', en: 'Lying chest-down on an incline bench, raising two dumbbells out to the sides in a wide arc.',
    poses: moves({ hip: [-14, 66, 0], lean: 56, neck: -10, legs: foot([-42, 0, 14], { ball: true, knee: [1, -0.2, 0.3], pitch: -40, out: 0 }) }, { arms: bendArm(56, 4, 14, 40) }, { arms: bendArm(72, 80, 14, 60) }),
    toes: [1, 0, 0], gear: [box({ at: 'chest', l: [-24, 15.5, 0] }, [84, 7, 28], { rot: 34, r: 3, layer: 'far' }), rod([26, 3, 0], [26, 62, 0], { tone: 'frame', r: 2 }), rod([-20, 3, 0], [-20, 32, 0], { tone: 'frame', r: 2 }), rod([-34, 3, 0], [44, 3, 0], { tone: 'frame', r: 2 }), ...dumbbells('front')],
    yaw: 48, pitch: 16, order: ['back', 'armL', 'far', 'legL', 'legR', 'trunk', 'mid', 'near', 'over', 'armR', 'front'],
  },
  'face-pull': {
    he: 'מושכים חבל מכבל גבוה אל הפנים, במרפקים גבוהים ופתוחים לצדדים.', en: 'Pulling a rope from a high cable toward the face with high, wide elbows.',
    poses: moves({ hip: [-6, 91, 0], lean: -3, legR: foot([-14, 8, 11]), legL: foot([10, 8, -11]) }, { arms: hold([54, 150, 6], [-0.1, -0.2, 1]) }, { arms: hold([15, 163, 25], [-0.1, -0.3, 1]) }),
    gear: [...tower(112, 156, 0, 186, -1), cable([[108, 156, 0], off('grips', 14, 0, 0)], 'far'), rod(off('grips', 14, 0, 0), 'gripL', { r: 1.2, layer: 'back' }), rod(off('grips', 14, 0, 0), 'gripR', { r: 1.2, layer: 'near' })], yaw: 30,
  },
  'banded-pull-apart': {
    he: 'מחזיקים גומייה מול החזה בזרועות כמעט ישרות ופותחים אותן לצדדים.', en: 'Holding a band in front of the chest with nearly straight arms and opening them to the sides.',
    poses: moves({}, { arms: bendArm(88, 3, 8, 60) }, { arms: bendArm(88, 78, 8, 60) }),
    gear: [band([off('gripL', 0, 3, 0), off('gripR', 0, 3, 0)], 'back'), band([off('gripL', 0, 3, 0), off('gripL', 0, -7, 0), off('gripR', 0, -7, 0), off('gripR', 0, 3, 0)], 'back')], yaw: -52, pitch: 14, order: ['back', 'armL', 'far', 'armR', 'legL', 'legR', 'mid', 'trunk', 'near', 'over', 'front'],
  },
  shrug: {
    he: 'עומדים עם משקולות יד ומרימים את הכתפיים ישר למעלה אל האוזניים, בזרועות ישרות.', en: 'Standing with dumbbells, lifting the shoulders straight up toward the ears with straight arms.',
    poses: moves({ arms: bendArm(3, 7, 4) }, { shrug: -2 }, { shrug: 9 }), gear: dumbbells('front'), yaw: -62, pitch: 8,
  },

  /* ---- back ---- */
  'lat-pulldown': {
    he: 'יושבים מול הכבל, הירכיים מתחת לכריות, ומושכים מוט רחב מלמעלה אל החזה העליון.', en: 'Seated with the thighs under the pads, pulling a wide bar from overhead to the upper chest.',
    poses: moves({ hip: SIT_UP, legs: foot([34, 8, 15], { knee: [0.6, 1, 0.1] }) }, { lean: -4, shrug: 3, arms: hold([12, 160, 40], [-0.2, -1, 0.5]) }, { lean: -14, shrug: -1, arms: hold([8, 110, 40], [-0.2, -1, 0.5]) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 4 }), box([54, 98, 0], [6, 196, 9], { tone: 'frame', r: 1.5 }), rod([54, 192, 0], [14, 192, 0], { tone: 'frame', r: 2 }), disc([14, 188, 0], 5, { w: 3, tone: 'metal', hub: 1.6 }), cable([[14, 186, 0], 'grips'], 'far'), ...shortBar(52, 'far'), rod([26, 72, -17], [26, 72, 17], { tone: 'pad', r: 4.5, layer: 'over' }), rod([26, 72, 0], [54, 72, 0], { tone: 'frame', r: 1.8 })],
    yaw: -32,
  },
  'neutral-grip-pulldown': {
    he: 'יושבים מול הכבל ומושכים ידית צרה מלמעלה אל החזה, כפות הידיים זו מול זו והמרפקים לפני הגוף.', en: 'Seated at the cable, pulling a narrow handle from overhead to the chest, palms facing each other and elbows in front.',
    poses: moves({ hip: SIT_UP, legs: foot([34, 8, 15], { knee: [0.6, 1, 0.1] }) }, { lean: -4, shrug: 3, arms: hold([14, 163, 9], [0.4, -1, 0.3]) }, { lean: -14, shrug: -1, arms: hold([10, 107, 9], [0, -1, 0.3]) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 4 }), box([54, 98, 0], [6, 196, 9], { tone: 'frame', r: 1.5 }), rod([54, 192, 0], [14, 192, 0], { tone: 'frame', r: 2 }), disc([14, 188, 0], 5, { w: 3, tone: 'metal', hub: 1.6 }), cable([[14, 186, 0], off('grips', 0, 8, 0)], 'far'), rod(off('grips', 0, 8, 0), off('gripL', 0, 0, 0), { layer: 'far' }), rod(off('grips', 0, 8, 0), off('gripR', 0, 0, 0), { layer: 'over' }), rod([26, 72, -17], [26, 72, 17], { tone: 'pad', r: 4.5, layer: 'over' }), rod([26, 72, 0], [54, 72, 0], { tone: 'frame', r: 1.8 })],
    yaw: 24,
  },
  'single-arm-pulldown': {
    he: 'יושבים מול כבל גבוה ומושכים ידית ביד אחת באלכסון, המרפק אל הירך.', en: 'Seated at a high cable, pulling a handle down diagonally with one hand, the elbow toward the hip.',
    poses: moves({ hip: SIT_UP, legs: foot([34, 8, 15], { knee: [0.6, 1, 0.1] }), armL: hold([26, 70, -15], [-1, 0, -0.6]) }, { lean: 6, shrug: 2, armR: hold([40, 146, 14], [0, -1, 0.4]) }, { lean: -4, armR: hold([12, 92, 20], [-1, -0.6, 0.2]) }),
    only: 'R', gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 4 }), ...tower(84, 188, 8, 196, -1), cable([[80, 188, 8], 'gripR'], 'near'), rod(off('gripR', 0, 0, -6), off('gripR', 0, 0, 6), { layer: 'over' })], yaw: -26,
  },
  'pull-up': {
    he: 'נתלים ממוט גבוה בזרועות ישרות ומושכים את הגוף למעלה עד שהסנטר מעל המוט.', en: 'Hanging from a high bar with straight arms, pulling the body up until the chin clears the bar.',
    poses: moves({ arms: hold([0, 208, 33], [0, -1, 0.9]), legs: bendLeg(8, 2, 58, 25) }, { pin: { j: 'chest', to: [-3, 144, 0] }, lean: 2, shrug: 4 }, { pin: { j: 'chest', to: [-12, 194, 0] }, lean: 14, neck: -18 }),
    gear: [rod([0, 208, -60], [0, 208, 60], { r: 1.8, layer: 'back' }), rod([0, 2, -60], [0, 208, -60], { tone: 'frame', r: 2 }), rod([0, 2, 60], [0, 208, 60], { tone: 'frame', r: 2 })], yaw: -52, pitch: 6, order: ['back', 'armL', 'armR', 'legL', 'legR', 'trunk', 'mid', 'near', 'over', 'far', 'front'],
  },
  'straight-arm-pulldown': {
    he: 'עומדים מול כבל גבוה בהטיה קלה ומורידים מוט בזרועות כמעט ישרות אל הירכיים.', en: 'Standing at a high cable with a slight hinge, sweeping a bar down to the thighs with nearly straight arms.',
    poses: moves({ hip: [-12, 89, 0], lean: 20, neck: -12, legs: foot([-6, 8, 12]) }, { arms: bendArm(134, 1, 12) }, { arms: bendArm(30, 1, 12) }),
    gear: [...tower(92, 186, 0, 196, -1), cable([[88, 186, 0], 'grips'], 'far'), ...shortBar(26, 'near')], yaw: 22,
  },
  'dumbbell-pullover': {
    he: 'שוכבים על ספסל ומעבירים משקולת יד בקשת ממעל החזה אל מאחורי הראש ובחזרה.', en: 'Lying on a bench, moving one dumbbell in an arc from above the chest to behind the head and back.',
    down: true, poses: moves(LYING, { arms: bendArm(168, 0, 26, 66) }, { arms: bendArm(92, 0, 26, 66) }),
    gear: [...flatBench(-22, 124), rod('grips', { from: 'elbows', to: 'grips', k: 1.45 }, { r: 1.5, layer: 'near' }), disc({ from: 'elbows', to: 'grips', k: 1.12 }, 6.4, { w: 6, along: ['elbows', 'grips'], layer: 'near' }), disc({ from: 'elbows', to: 'grips', k: 1.6 }, 6.4, { w: 6, along: ['elbows', 'grips'], layer: 'near' })],
  },
  'band-pulldown': {
    he: 'כורעים מול גומייה שמעוגנת גבוה ומושכים את המרפקים מטה אל צידי הגוף.', en: 'Kneeling before a band anchored high, pulling the elbows down to the sides.',
    poses: moves(kneel({ legs: bendLeg(0, 6, 90, 70) }), { lean: 6, shrug: 2, arms: hold([34, 154, 16], [0, -1, 0.6]) }, { lean: 0, arms: hold([14, 98, 26], [-1, -1, 0.3]) }),
    gear: [box([88, 92, -4], [6, 184, 60], { tone: 'frame', r: 1.5 }), disc([84, 184, 0], 4, { tone: 'metal', w: 6, hub: 1.5 }), band([[83, 184, -2], 'gripL'], 'back'), band([[83, 184, 2], 'gripR'], 'near')], yaw: -24,
  },
  'seated-cable-row': {
    he: 'יושבים מול כבל נמוך, הרגליים על המשטח, ומושכים ידית אל הבטן בגב זקוף.', en: 'Sitting at a low cable with the feet on the plate, pulling a handle to the abdomen with an upright back.',
    poses: moves({ hip: [0, 40, 0], legs: foot([72, 26, 12], { knee: [0, 1, 0.1], pitch: 72 }) }, { lean: 14, reach: 5, arms: hold([68, 70, 7], [-0.3, -1, 0.3]) }, { lean: -3, reach: -2, arms: hold([19, 62, 7], [-1, -0.2, 0.25]) }),
    gear: [box([-2, 26, 0], [52, 8, 32], { r: 3 }), rod([-2, 3, 0], [-2, 22, 0], { tone: 'frame', r: 2.4 }), rod([-22, 3, 0], [104, 3, 0], { tone: 'frame', r: 2 }), box([84, 28, 0], [4, 34, 40], { rot: -18, tone: 'frame', r: 1.5 }), ...tower(112, 66, 0, 150, -1), cable([[108, 66, 0], off('grips', 9, 0, 0)], 'mid'), rod(off('grips', 9, 0, 0), 'gripL', { layer: 'mid' }), rod(off('grips', 9, 0, 0), 'gripR', { layer: 'over' })], yaw: -26,
  },
  'single-arm-cable-row': {
    he: 'עומדים מול כבל בגובה הבטן ומושכים ידית ביד אחת, המרפק קרוב לגוף ולכיוון הירך.', en: 'Standing at a waist-height cable, rowing a handle with one hand, the elbow close to the body toward the hip.',
    poses: moves({ hip: [-10, 86, 0], legR: foot([-24, 8, 11]), legL: foot([16, 8, -11]), armL: bendArm(6, 8, 40) }, { lean: 14, reach: 5, armR: hold([62, 106, 12], [-0.2, -1, 0.2]) }, { lean: 8, reach: -2, armR: hold([16, 98, 18], [-1, -0.2, 0.2]) }),
    only: 'R', gear: [...tower(112, 100, 8, 170, -1), cable([[108, 100, 8], 'gripR'], 'near'), rod(off('gripR', 0, -6, 0), off('gripR', 0, 6, 0), { layer: 'over' })], yaw: -26,
  },
  'low-row-machine': {
    he: 'יושבים עם החזה לכרית ומושכים שתי ידיות נפרדות לאחור ולמטה לאורך צידי הגוף.', en: 'Seated against the chest pad, pulling two independent handles back and down along the sides.',
    poses: moves({ hip: SIT_UP, lean: 4, legs: sitFeet(40) }, { reach: 4, arms: hold([58, 112, 19], [-0.2, -1, 0.3]) }, { reach: -2, arms: hold([16, 80, 22], [-1, 0, 0.3]) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 2 }), box([20, 88, 0], [7, 34, 24], { r: 3, layer: 'mid' }), rod([26, 84, 0], [74, 60, 0], { tone: 'frame', r: 2 }), rod([74, 3, 0], [74, 190, 0], { tone: 'frame', r: 2.6 }), rod([74, 186, -26], [74, 186, 26], { tone: 'frame', r: 2.4 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 24 : -24; const l: Layer = k === 'R' ? 'over' : 'back'; const t: Ref = { at: `grip${k}`, d: [3, 9, 0] }; return [rod([74, 186, z], t, { tone: 'frame', r: 2, layer: l }), rod(t, { at: `grip${k}`, d: [-1, -6, 0] }, { layer: l }), disc({ from: [74, 186, z], to: t, k: 0.42 }, 13, { layer: l })]; })],
    yaw: -28,
  },
  'chest-supported-row': {
    he: 'יושבים עם החזה צמוד לכרית ומושכים את הידיות ישר לאחור, המרפקים מובילים.', en: 'Seated with the chest on the pad, rowing the handles straight back with the elbows leading.',
    poses: moves({ hip: SIT_UP, lean: 6, legs: sitFeet(40) }, { reach: 4, arms: hold([62, 92, 26], [-0.2, -0.4, 1]) }, { reach: -3, arms: hold([19, 94, 32], [-1, -0.15, 0.8]) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 2 }), box([21, 88, 0], [7, 34, 24], { r: 3, layer: 'mid' }), rod([27, 84, 0], [78, 64, 0], { tone: 'frame', r: 2 }), rod([78, 3, 0], [78, 120, 0], { tone: 'frame', r: 2.6 }), rod([-16, 3, 0], [78, 3, 0], { tone: 'frame', r: 2 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const z = k === 'R' ? 30 : -30; const l: Layer = k === 'R' ? 'over' : 'back'; return [rod([50, 14, z], { at: `grip${k}`, d: [0, -7, 0] }, { tone: 'frame', r: 2, layer: l }), rod({ at: `grip${k}`, d: [0, -7, 0] }, { at: `grip${k}`, d: [0, 7, 0] }, { layer: l }), rod([50, 14, 0], [50, 14, z], { tone: 'frame', r: 2, layer: l })]; })],
    yaw: -30,
  },
  't-bar-row': {
    he: 'רוכנים בגב ישר מעל מוט שקצהו מעוגן ברצפה ומושכים את הידית אל הבטן העליונה.', en: 'Hinged over a bar anchored to the floor, rowing the handle to the upper abdomen with a flat back.',
    poses: moves({ hip: [-26, 78, 0], lean: 56, neck: -20, legs: foot([-8, 8, 20], { knee: [1, 0, 0.3] }) }, { reach: 3, arms: hold([14, 47, 9], [-0.6, 0, 0.6]) }, { arms: hold([5, 78, 9], [-0.7, 0.8, 0.6]) }),
    gear: [box([-104, 4, 0], [16, 8, 20], { tone: 'frame' }), rod([-104, 6, 0], { from: [-104, 6, 0], to: 'grips', k: 1.32 }, { r: 1.6, layer: 'mid' }), rod('gripL', 'gripR', { layer: 'mid' }), disc({ from: [-104, 6, 0], to: 'grips', k: 1.2 }, 17, { along: [[-104, 6, 0], 'grips'], layer: 'mid', w: 7 })],
  },
  'barbell-row': {
    he: 'רוכנים בגב ישר עם מוט בידיים ומושכים אותו מהשוקיים אל הבטן.', en: 'Hinged forward with a flat back, rowing a barbell from below the knees to the abdomen.',
    poses: moves({ hip: [-28, 80, 0], lean: 62, neck: -22, legs: foot([-4, 8, 12]) }, { arms: hold([12, 44, 25], [-0.5, 0.2, 0.7]) }, { arms: hold([-2, 76, 25], [-0.8, 1, 0.5]) }),
    gear: barbell({ plate: 18 }),
  },
  'dumbbell-row': {
    he: 'נשענים עם יד וברך על ספסל ומושכים משקולת יד מהרצפה לכיוון הירך.', en: 'Supported by one hand and knee on a bench, rowing a dumbbell from arm’s length toward the hip.',
    poses: moves({ hip: [-14, 88, 0], lean: 76, neck: -14, legL: { a: [76, 0, 88], point: 80 }, legR: foot([-22, 8, 22], { knee: [1, 0, 0.3] }), armL: hold([42, 46, -16], [-1, 0, -0.4]) }, { reach: 3, armR: hold([36, 38, 20], [-1, 0, 0.3]) }, { reach: -2, armR: hold([12, 78, 21], [-0.7, 1, 0.1]) }),
    only: 'R', gear: [...flatBench(4, 124), ...dumbbell('R', 'x')], yaw: 24, pitch: 13,
  },
  'inverted-row': {
    he: 'נתלים מתחת למוט נמוך בגוף ישר ומושכים את החזה אל המוט.', en: 'Hanging under a low bar with a straight body, pulling the chest up to the bar.',
    poses: moves({ legs: bendLeg(0, 4, 0), arms: hold([-24, 89, 28], [0.4, -1, 0.8]) }, { pin: { j: 'heels', to: [92, 0, 0] }, lean: -79, neck: 6 }, { pin: { j: 'heels', to: [92, 0, 0] }, lean: -60, neck: 6 }),
    gear: [...rails(-24, 150, 54), rod([-24, 89, -54], [-24, 89, 54], { r: 1.8, layer: 'far' })], yaw: 24,
  },
  'band-row': {
    he: 'עומדים מול גומייה שמעוגנת בגובה הבטן ומושכים את המרפקים לאחור.', en: 'Standing before a band anchored at stomach height, pulling the elbows back.',
    poses: moves({ hip: [-8, 89, 0], lean: 2, legs: foot([-4, 8, 13]) }, { reach: 4, arms: hold([54, 114, 14], [-0.2, -1, 0.3]) }, { reach: -2, arms: hold([13, 104, 20], [-1, -0.2, 0.3]) }),
    gear: [box([112, 80, 0], [6, 160, 8], { tone: 'frame', r: 1.5 }), disc([108, 106, 0], 4, { tone: 'metal', w: 6, hub: 1.5 }), band([[107, 106, -1], 'gripL'], 'back'), band([[107, 106, 1], 'gripR'], 'near')], yaw: -26,
  },

  /* ---- biceps ---- */
  'machine-curl': {
    he: 'יושבים עם הזרועות על כרית משופעת ומכופפים את המרפקים עם ידית המכונה אל הכתפיים.', en: 'Seated with the upper arms on a sloped pad, curling the machine handle toward the shoulders.',
    poses: moves({ hip: SIT_UP, lean: 8, legs: sitFeet(40) }, { arms: bendArm(56, -4, 12) }, { arms: bendArm(56, -4, 122) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 0 }), box({ at: 'elbows', d: [-13, -7, 0] }, [40, 8, 40], { rot: -42, r: 3, layer: 'mid' }), rod([30, 3, 0], [30, 62, 0], { tone: 'frame', r: 2.4 }), rod([-16, 3, 0], [48, 3, 0], { tone: 'frame', r: 2 }), rod('elbowL', off('gripL', 0, 0, -6), { tone: 'frame', r: 1.6, layer: 'back' }), ...shortBar(20, 'near'), disc(off('elbowR', 0, 0, 6), 5, { tone: 'metal', w: 3, layer: 'front', hub: 1.6 }), rod(off('elbowR', 0, 0, 6), off('gripR', 0, 0, 6), { tone: 'frame', r: 1.6, layer: 'front' })],
  },
  'preacher-curl': {
    he: 'הזרועות מונחות על כרית משופעת, ומכופפים את המרפקים עם מוט קצר אל הכתפיים.', en: 'With the upper arms resting on a sloped pad, curling a short bar toward the shoulders.',
    poses: moves({ hip: SIT_UP, lean: 10, legs: sitFeet(40) }, { arms: bendArm(52, -2, 12) }, { arms: bendArm(52, -2, 118) }),
    gear: [...seat(SIT_UP, 0, { back: 0, long: 38, x: 0 }), box({ at: 'elbows', d: [-11, -8, 0] }, [42, 8, 46], { rot: -46, r: 3, layer: 'mid' }), rod([30, 3, 0], [30, 58, 0], { tone: 'frame', r: 2.4 }), rod([-16, 3, 0], [48, 3, 0], { tone: 'frame', r: 2 }), ...barbell({ half: 42, plate: 9 })],
  },
  'cable-curl': {
    he: 'עומדים מול כבל נמוך ומכופפים את המרפקים עם מוט אל הכתפיים, המרפקים צמודים לגוף.', en: 'Standing at a low cable, curling a bar toward the shoulders with the elbows fixed at the sides.',
    poses: moves({}, { arms: bendArm(4, 2, 14) }, { arms: bendArm(12, 2, 128) }),
    gear: [...tower(66, 14, 0, 170, -1), cable([[62, 14, 0], 'grips'], 'mid'), ...shortBar(24)],
  },
  'bayesian-curl': {
    he: 'עומדים עם הגב לכבל נמוך, הזרוע מעט מאחורי הגוף, ומכופפים את המרפק ביד אחת.', en: 'Facing away from a low cable with the upper arm slightly behind the body, curling one hand up.',
    poses: moves({ hip: [-4, 90, 0], lean: 6, legL: foot([18, 8, -10]), legR: foot([-10, 0, 10], { ball: true, pitch: -20, out: 0 }), armL: bendArm(2, 8, 20) }, { armR: bendArm(-32, 4, 10) }, { armR: bendArm(-14, 4, 126) }),
    toes: [1, 0, 0], only: 'R', gear: [...tower(-98, 40, 14, 170, 1), cable([[-94, 40, 14], 'gripR'], 'over'), rod(off('gripR', 0, 0, -6), off('gripR', 0, 0, 6), { layer: 'over' })],
  },
  'dumbbell-curl': {
    he: 'עומדים ומכופפים את המרפקים עם שתי משקולות יד אל הכתפיים, כפות הידיים כלפי מעלה.', en: 'Standing, curling two dumbbells toward the shoulders with the palms up.',
    poses: moves({}, { arms: bendArm(2, 5, 10) }, { arms: bendArm(12, 5, 130) }), gear: dumbbells(), yaw: 34,
  },
  'hammer-curl': {
    he: 'עומדים ומכופפים את המרפקים עם שתי משקולות יד, האגודלים כלפי מעלה לכל אורך התנועה.', en: 'Standing, curling two dumbbells with the thumbs up throughout.',
    poses: moves({}, { arms: bendArm(2, 5, 10) }, { arms: bendArm(12, 5, 126) }), gear: dumbbells('front'), yaw: 30,
  },
  'incline-dumbbell-curl': {
    he: 'נשענים לאחור על ספסל בשיפוע, הזרועות תלויות לצידי הגוף, ומכופפים את המרפקים.', en: 'Leaning back on an incline bench with the arms hanging straight down, curling two dumbbells.',
    poses: moves({ hip: SIT_UP, lean: -38, neck: 16, legs: sitFeet() }, { arms: bendArm(-38, 5, 8) }, { arms: bendArm(-32, 5, 126) }),
    gear: [...seat(SIT_UP, -38, { back: 70 }), rod([-36, 3, 0], [-36, 76, 0], { tone: 'frame', r: 2 }), ...dumbbells()],
  },
  'barbell-curl': {
    he: 'עומדים זקוף ומכופפים את המרפקים עם מוט אל הכתפיים, המרפקים צמודים לגוף.', en: 'Standing tall, curling a barbell toward the shoulders with the elbows still.',
    poses: moves({}, { arms: bendArm(4, 4, 10) }, { arms: bendArm(12, 4, 128) }), gear: barbell({ half: 52, plate: 12 }),
  },
  'band-curl': {
    he: 'עומדים על גומייה ומכופפים את המרפקים עם קצותיה אל הכתפיים.', en: 'Standing on a band, curling its ends toward the shoulders.',
    poses: moves({}, { arms: bendArm(2, 5, 14) }, { arms: bendArm(10, 5, 126) }), gear: [band(['ballL', 'gripL'], 'back'), band(['ballR', 'gripR'], 'over')],
  },

  /* ---- triceps ---- */
  'triceps-pushdown': {
    he: 'עומדים מול כבל גבוה, המרפקים צמודים לגוף, ודוחפים את המוט מטה עד יישור המרפקים.', en: 'Standing at a high cable with the elbows at the sides, pushing the bar down until the elbows are straight.',
    poses: moves({ hip: [-6, 91.5, 0], lean: 10, neck: -4 }, { arms: bendArm(16, 2, 112) }, { arms: bendArm(12, 2, 6) }),
    gear: [...tower(70, 186, 0, 196, -1), rod([66, 192, 0], [34, 192, 0], { tone: 'frame', r: 2 }), disc([34, 188, 0], 5, { w: 3, tone: 'metal', hub: 1.6 }), cable([[36, 186, 0], 'grips'], 'far'), ...shortBar(22)],
  },
  'overhead-cable-extension': {
    he: 'עומדים עם הגב לכבל, הזרועות לצד הראש, ומיישרים את המרפקים קדימה ולמעלה.', en: 'Facing away from the cable with the upper arms beside the head, extending the elbows forward and up.',
    poses: moves({ hip: [-4, 88, 0], lean: 20, neck: -10, legL: foot([24, 8, -10]), legR: foot([-16, 0, 10], { ball: true, pitch: -26, out: 0 }) }, { arms: bendArm(150, -4, 118, 8) }, { arms: bendArm(150, -4, 10, 8) }),
    toes: [1, 0, 0], gear: [...tower(-98, 120, 0, 180, 1), cable([[-94, 120, 0], 'grips'], 'mid'), ...shortBar(14)],
  },
  'machine-triceps-extension': {
    he: 'יושבים עם הזרועות על הכרית ומיישרים את המרפקים נגד ידית המכונה.', en: 'Seated with the upper arms on the pad, straightening the elbows against the machine handle.',
    poses: moves({ hip: SIT_UP, lean: 4, legs: sitFeet(42) }, { arms: bendArm(58, -2, 124) }, { arms: bendArm(58, -2, 8) }),
    gear: [...seat(SIT_UP, 4), box({ at: 'elbows', d: [-13, -7.5, 0] }, [38, 8, 42], { rot: -36, r: 3, layer: 'mid' }), rod([36, 3, 0], [36, 64, 0], { tone: 'frame', r: 2.4 }), rod(off('elbowL', 0, 0, -6), off('gripL', 0, 0, -6), { tone: 'frame', r: 1.6, layer: 'back' }), ...shortBar(20), disc(off('elbowR', 0, 0, 6), 5, { tone: 'metal', w: 3, layer: 'front', hub: 1.6 }), rod(off('elbowR', 0, 0, 6), off('gripR', 0, 0, 6), { tone: 'frame', r: 1.6, layer: 'front' })],
  },
  'skull-crusher': {
    he: 'שוכבים על ספסל, הזרועות נטויות מעט לכיוון הראש, ומורידים מוט אל מאחורי קו הראש ומיישרים.', en: 'Lying on a bench with the upper arms angled slightly back, lowering a bar just behind the head and extending.',
    down: true, poses: moves(LYING, { arms: bendArm(108, -2, 104) }, { arms: bendArm(104, -2, 8) }),
    gear: [...flatBench(-22, 124), ...barbell({ half: 44, plate: 11 })],
  },
  'dumbbell-overhead-extension': {
    he: 'מחזיקים משקולת אחת בשתי ידיים מעל הראש, מורידים אותה אל מאחורי הראש ומיישרים.', en: 'Holding one dumbbell overhead with both hands, lowering it behind the head and extending.',
    down: true, poses: moves({}, { arms: hold([-24, 156, 4], [0.5, 1, 0.5]) }, { arms: hold([-8, 190, 4], [0.7, 1, 0.5]) }, { arms: hold([0, 206, 4], [1, 0.4, 0.5]) }),
    gear: [disc(off('grips', 0, -5, 0), 7, { w: 6, axis: [0, 1, 0], layer: 'front' }), rod(off('grips', 0, -5, 0), off('grips', 0, 12, 0), { r: 1.6, layer: 'near' }), disc(off('grips', 0, 9, 0), 7, { w: 6, axis: [0, 1, 0], layer: 'front' })], yaw: -40,
  },
  'band-pushdown': {
    he: 'עומדים מול גומייה שמעוגנת גבוה, המרפקים צמודים לגוף, ומיישרים את המרפקים כלפי מטה.', en: 'Standing before a band anchored high, elbows at the sides, straightening the elbows downward.',
    poses: moves({ hip: [-6, 91.5, 0], lean: 10, neck: -4 }, { arms: bendArm(16, 4, 108) }, { arms: bendArm(12, 4, 6) }),
    gear: [box([72, 98, 0], [6, 196, 60], { tone: 'frame', r: 1.5 }), disc([68, 190, 0], 4, { tone: 'metal', w: 6, hub: 1.5 }), band([[67, 190, -1], 'gripL'], 'back'), band([[67, 190, 1], 'gripR'], 'near')],
  },
};

const HANG = (lean: number, out = 7): Arm => bendArm(lean, out, 6);
/** The bar on the upper back, held from below. */
const BACK_BAR: V3 = [-1, -9, 40];
const squatArms = onBody('chest', BACK_BAR, [-1, 0, 0.1]);
const PRESS_DIR = 45;
/** `d` = how far the sled is pushed, `up` = how high the feet stand on the plate. */
const pressFoot = (d: number, up = 12, pitch = 135): Leg => foot([d * cos(PRESS_DIR) - up * sin(PRESS_DIR), 36 + d * sin(PRESS_DIR) + up * cos(PRESS_DIR), 13], { knee: [-1, 1, 0.12], pitch, out: 0 });
const pressSled = (at: Ref): Gear[] => [
  rod([-6, 11, 30], [100, 117, 30], { tone: 'frame', r: 2 }), rod([-6, 11, -30], [100, 117, -30], { tone: 'frame', r: 2 }), rod([100, 3, -30], [100, 117, -30], { tone: 'frame', r: 2 }), rod([100, 3, 30], [100, 117, 30], { tone: 'frame', r: 2 }), rod([-52, 3, 0], [100, 3, 0], { tone: 'frame', r: 2 }),
  box(at, [52, 6, 54], { rot: 135, tone: 'frame', r: 2 }), rod({ at: (at as { at: string }).at, d: [34, 20, -44] }, { at: (at as { at: string }).at, d: [34, 20, 44] }, { layer: 'back' }), rod({ at: (at as { at: string }).at, d: [8, -6, 0] }, { at: (at as { at: string }).at, d: [34, 20, 0] }, { tone: 'frame', r: 3 }), disc({ at: (at as { at: string }).at, d: [34, 20, -40] }, 17, { layer: 'back' }), disc({ at: (at as { at: string }).at, d: [34, 20, 40] }, 17, { layer: 'over' }),
  rod([8, 34, -32], [8, 34, -20], { layer: 'back' }), rod([8, 34, 20], [8, 34, 32], { layer: 'over' }), rod([8, 8, 0], [8, 26, 0], { tone: 'frame', r: 2 }), box([-13, 21, 0], [34, 8, 36], { rot: 0, r: 3 }), box([-37, 39, 0], [64, 8, 34], { rot: 152, r: 3 }), rod([-40, 3, 0], [-40, 36, 0], { tone: 'frame', r: 2.4 })];
const PRESS_SIT: Draft = { hip: [0, 36, 0], lean: -62, neck: 20, arms: hold([8, 34, 25], [-0.6, -0.6, 0.6]) };
const thrust = { pin: { j: 'chest', to: [-36, 55, 0] as V3 }, legs: foot([58, 8, 15], { knee: [0.3, 1, 0.12] }) };
const STEP = 14;
/** Standing on the ball of the foot: where the hips are for a given pitch of the sole. */
const onBall = (pitch: number, o: { x?: number; y?: number; z?: number } = {}): { hip: V3; legs: Leg } => {
  const x = o.x ?? 10, y = o.y ?? STEP; const ax = x - 13 * cos(pitch) - 8 * sin(pitch), ay = y - 13 * sin(pitch) + 8 * cos(pitch);
  return { hip: [ax + 1, ay + 84.6, 0], legs: foot([x, y, o.z ?? 10], { ball: true, pitch, out: 0 }) };
};

Object.assign(LIFTS, {
  /* ---- squat ---- */
  'leg-press': {
    he: 'נשענים לאחור במכונה ודוחפים את המשטח עם כפות הרגליים באלכסון למעלה.', en: 'Reclined in the machine, pushing the platform up along the diagonal rails with the feet.',
    down: true, poses: moves(PRESS_SIT, { legs: pressFoot(55) }, { legs: pressFoot(83) }), gear: pressSled(off('balls', 6, 0, 0)), yaw: 24,
  },
  'hack-squat': {
    he: 'הגב צמוד למשענת אלכסונית שמחליקה על מסילות, ויורדים לכיפוף ברכיים עמוק ועולים.', en: 'With the back on a sled that slides on diagonal rails, sinking into a deep knee bend and rising.',
    down: true, poses: moves({ lean: -24, neck: 14, legs: foot([48, 22, 14], { pitch: 18 }), arms: onBody('chest', [3, 18, 21], [-1, 0.2, 0.4]) }, { hip: [18, 47, 0] }, { hip: [-1, 89.5, 0] }),
    gear: [rod([-52, 172, -22], [22, 6, -22], { tone: 'frame', r: 2 }), rod([-52, 172, 22], [22, 6, 22], { tone: 'frame', r: 2 }), rod([-52, 172, -22], [-52, 172, 22], { tone: 'frame', r: 2 }), rod([-52, 3, 0], [-52, 172, 0], { tone: 'frame', r: 2 }), rod([-52, 3, 0], [76, 3, 0], { tone: 'frame', r: 2 }), box([56, 8, 0], [52, 6, 52], { rot: 16, tone: 'frame', r: 2 }), box(loc('chest', -22, -14.5, 0), [74, 7, 34], { rot: 114, r: 3 }), disc(loc('chest', -34, -18, -36), 16), box({ at: 'chest', l: [5, 2, 15] }, [9, 22, 10], { rot: 114, r: 3, layer: 'over' }), box({ at: 'chest', l: [5, 2, -15] }, [9, 22, 10], { rot: 114, r: 3, layer: 'mid' }), rod(loc('chest', 3, 6, -21), loc('chest', 3, 20, -21), { layer: 'back' }), rod(loc('chest', 3, 6, 21), loc('chest', 3, 20, 21), { layer: 'over' }), disc(loc('chest', -34, -18, 36), 16, { layer: 'over' })],
  },
  'back-squat': {
    he: 'המוט על הגב העליון; יורדים עד שהירכיים בערך מקבילות לרצפה ועולים.', en: 'With the bar on the upper back, squatting until the thighs are about level and standing up.',
    down: true, poses: moves({ arms: squatArms, legs: foot([-4, 8, 15], { knee: [1, 0, 0.4], out: 16 }) }, { hip: [-29, 47, 0], lean: 34, neck: -18 }, { hip: [-6, 92, 0], lean: 5 }),
    gear: barbell({ plate: 20 }), yaw: 32,
  },
  'smith-squat': {
    he: 'מוט על מסילות מונח על הגב העליון, כפות הרגליים מעט קדימה, ויורדים לכיפוף ברכיים ועולים.', en: 'With a railed bar on the upper back and the feet slightly forward, squatting down and standing up.',
    down: true, poses: moves({ arms: squatArms, legs: foot([14, 8, 14], { knee: [1, 0, 0.4], out: 14 }) }, { hip: [-14, 48, 0], lean: 13, neck: -6 }, { hip: [-2, 90, 0], lean: 0 }),
    gear: [...rails(-10, 186, 54), ...barbell({ half: 66, plate: 14 })], yaw: 30,
  },
  'goblet-squat': {
    he: 'מחזיקים משקולת צמודה לחזה ויורדים לכיפוף ברכיים עמוק בגו זקוף.', en: 'Holding a dumbbell against the chest, sinking into a deep squat with an upright trunk.',
    down: true, poses: moves({ arms: onBody('chest', [-10, 18, 5], [-1, -0.1, 0.5]), legs: foot([-4, 8, 16], { knee: [1, 0, 0.5], out: 20 }) }, { hip: [-22, 42, 0], lean: 20, neck: -10 }, { hip: [-4, 91.5, 0], lean: 2 }),
    gear: [disc(loc('chest', -17, 18, 0), 7, { w: 6, along: ['belly', 'chest'], layer: 'mid' }), rod(loc('chest', -17, 18, 0), loc('chest', -3, 18, 0), { r: 1.6, layer: 'near' }), disc(loc('chest', -2, 18, 0), 7, { w: 6, along: ['belly', 'chest'], layer: 'near' })], yaw: 36,
  },
  'belt-squat': {
    he: 'חגורה על האגן מחוברת למשקל מלמטה; יורדים לכיפוף ברכיים עם אחיזה קלה בידיות.', en: 'A belt on the hips is loaded from below; squatting down while lightly holding the handles.',
    down: true, poses: moves({ legs: foot([-4, 24, 16], { knee: [1, 0, 0.45], out: 16 }), arms: hold([40, 134, 18], [-0.6, -1, 0.5]) }, { hip: [-22, 62, 0], lean: 18, neck: -8 }, { hip: [-5, 108, 0], lean: 3 }),
    gear: [box([2, 8, -22], [62, 16, 22], { tone: 'frame' }), box([2, 8, 22], [62, 16, 22], { tone: 'frame' }), rod([52, 3, 0], [52, 136, 0], { tone: 'frame', r: 2.4 }), rod([52, 134, -20], [52, 134, 20], { tone: 'frame', r: 1.8 }), rod([40, 134, -18], [52, 134, -18], { layer: 'back' }), rod([40, 134, 18], [52, 134, 18], { layer: 'over' }), cable([loc('pelvis', 0, 10, 0), [2, 6, 0]], 'mid'), band([loc('pelvis', 1, -8, 10), loc('pelvis', -1, 9, 7), loc('pelvis', -5, 12, 0)], 'near'), disc([2, 9, 0], 12, { axis: [0, 1, 0], layer: 'back' })], yaw: 40,
  },
  'bodyweight-squat': {
    he: 'עומדים ברוחב הכתפיים, מושיטים ידיים קדימה, ויורדים לכיפוף ברכיים ועולים.', en: 'Standing shoulder-width with the arms reaching forward, squatting down and standing up.',
    down: true, poses: moves({ legs: foot([-4, 8, 15], { knee: [1, 0, 0.4], out: 16 }) }, { hip: [-28, 45, 0], lean: 32, neck: -18, arms: bendArm(118, 0, 6) }, { hip: [-3, 92, 0], lean: 2, arms: bendArm(20, 4, 8) }), gear: [], yaw: 28,
  },
  'bulgarian-split-squat': {
    he: 'כף הרגל האחורית על ספסל; יורדים ישר למטה על הרגל הקדמית ועולים.', en: 'With the rear foot on a bench, dropping straight down on the front leg and rising.',
    down: true, poses: moves({ legR: foot([20, 8, 9], { knee: [1, 0, 0.1] }), legL: foot([-56, 46, -9], { knee: [1, -0.8, 0], pitch: 184, out: 0 }) }, { hip: [-14, 52, 0], lean: 20, neck: -10, arms: HANG(20) }, { hip: [-6, 85, 0], lean: 8, neck: -4, arms: HANG(8) }),
    only: 'R', gear: [...flatBench(-70, 44, 38), ...dumbbells('x')],
  },
  'reverse-lunge': {
    he: 'מעמידה לוקחים צעד גדול לאחור, מורידים את הברך האחורית כמעט עד הרצפה וחוזרים.', en: 'From standing, taking a long step back, lowering the rear knee almost to the floor and returning.',
    down: true, poses: moves({ legR: foot([10, 8, 9]) }, { hip: [-20, 53, 0], lean: 10, legL: foot([-68, 0, -9], { ball: true, pitch: -58, out: 0, knee: [1, -0.3, 0] }), arms: bendArm(10, 6, 14) }, { hip: [-1, 82, 0], lean: 7, legL: foot([-26, 12, -9], { ball: true, pitch: -34, out: 0, knee: [1, -0.1, 0] }), arms: bendArm(8, 6, 14) }, { hip: [10, 92.4, 0], lean: 0, legL: foot([21, 0, -9], { ball: true, pitch: 0, out: 0, knee: [1, 0, 0] }), arms: bendArm(3, 6, 14) }),
    only: 'R', gear: [], toes: [1, 0, 0],
  },
  'step-up': {
    he: 'רגל אחת על ספסל; דוחפים דרכה ועולים לעמידה מלאה עליו, ויורדים לאט.', en: 'With one foot on a bench, driving through it to stand on top, then lowering slowly.',
    poses: moves({ legR: foot([32, 46, 9]) }, { hip: [2, 88, 0], lean: 20, neck: -8, arms: HANG(20), legL: foot([-2, 0, -9], { ball: true, pitch: -22, out: 0, knee: [1, 0, 0] }) }, { hip: [20, 110, 0], lean: 15, neck: -6, arms: HANG(15), legL: foot([16, 38, -9], { ball: true, pitch: -44, out: 0, knee: [1, 0, 0] }) }, { hip: [33, 130, 0], lean: 2, arms: HANG(2), legL: foot([45, 38, -9], { ball: true, pitch: 0, out: 0, knee: [1, 0, 0] }) }),
    only: 'R', gear: [box([44, 34, 0], [56, 8, 44], { r: 3 }), rod([24, 3, -16], [24, 30, -16], { tone: 'frame', r: 2 }), rod([64, 3, -16], [64, 30, -16], { tone: 'frame', r: 2 }), rod([24, 3, 16], [24, 30, 16], { tone: 'frame', r: 2 }), rod([64, 3, 16], [64, 30, 16], { tone: 'frame', r: 2 }), ...dumbbells('x')], toes: [1, 0, 0],
  },

  /* ---- knee ---- */
  'leg-extension': {
    he: 'יושבים במכונה ומיישרים את הברכיים נגד כרית שעל קדמת השוקיים.', en: 'Seated in the machine, straightening the knees against a pad on the front of the shins.',
    poses: moves({ hip: [0, 62, 0], lean: -14, neck: 4, arms: hold([4, 53, 24], [-1, 0.2, 0.4]) }, { legs: bendLeg(78, 2, 100, 0) }, { legs: bendLeg(78, 2, 6, 0) }),
    gear: [...seat([0, 62, 0], -14, { long: 50, x: 14 }), ...roller('front'), rod([43, 60, 22], loc('shinR', 34, 8, 13), { tone: 'frame', r: 1.8, layer: 'front' }), rod(loc('shinR', 34, 8, 7), loc('shinR', 34, 8, 13), { tone: 'frame', r: 1.8, layer: 'over' }), disc([43, 60, 22], 6, { tone: 'metal', w: 3, hub: 2, layer: 'front' }), rod([4, 53, 18], [4, 53, 28], { layer: 'over' }), rod([4, 53, -18], [4, 53, -28])],
  },
  'reverse-nordic': {
    he: 'כורעים על משטח רך ונשענים לאט לאחור בקו ישר מהברכיים עד הכתפיים, ואז חוזרים.', en: 'Kneeling on a soft surface, leaning back slowly in a straight line from knees to shoulders, then returning.',
    down: true, poses: moves(kneel({ pin: { j: 'knees', to: [20, 9, 0] }, arms: onBody('chest', [-12, 13, -4], [-0.6, 0.3, 1]) }), { lean: -44, neck: 14, legs: bendLeg(0, 3, 134, 72) }, { lean: 0, legs: bendLeg(0, 3, 90, 72) }),
    gear: [box([0, 1.5, 0], [96, 3, 56], { r: 1.2 })],
  },
  'lying-leg-curl': {
    he: 'שוכבים על הבטן ומכופפים את הברכיים כך שהכרית שמאחורי הקרסוליים נעה אל הישבן.', en: 'Lying face down, bending the knees so the pad behind the ankles travels toward the glutes.',
    poses: moves({ hip: [0, 72, 0], lean: 90, neck: -16, arms: hold([60, 48, 21], [-1, 0, 0.5]) }, { legs: bendLeg(0, 2, 8, 20) }, { legs: bendLeg(0, 2, 118, 20) }),
    gear: [box([18, 57.5, 0], [106, 8, 34], { r: 3 }), rod([44, 3, 0], [44, 54, 0], { tone: 'frame', r: 2.4 }), rod([-26, 3, 0], [-26, 54, 0], { tone: 'frame', r: 2.4 }), rod([-46, 3, 0], [58, 3, 0], { tone: 'frame', r: 2 }), rod([60, 48, -24], [60, 48, 24], { layer: 'back' }), ...roller('back'), rod([-43, 72, 24], loc('shinR', 34, -8.5, 15), { tone: 'frame', r: 1.8, layer: 'front' }), rod(loc('shinR', 34, -8.5, 7), loc('shinR', 34, -8.5, 15), { tone: 'frame', r: 1.8, layer: 'over' }), disc([-43, 72, 24], 6, { tone: 'metal', w: 3, hub: 2, layer: 'front' })],
  },
  'seated-leg-curl': {
    he: 'יושבים כשכרית מקבעת את הירכיים, ומכופפים את הברכיים מטה ולאחור נגד כרית שמתחת לקרסוליים.', en: 'Seated with a pad holding the thighs down, bending the knees down and back against a pad under the ankles.',
    poses: moves({ hip: [0, 66, 0], lean: -8, neck: 2, arms: hold([32, 86, 15], [-0.8, -0.6, 0.6]) }, { legs: bendLeg(83, 2, 8, 0) }, { legs: bendLeg(83, 2, 108, 0) }),
    gear: [...seat([0, 66, 0], -8, { long: 44, x: 10 }), rod([33, 79, -17], [33, 79, 17], { tone: 'pad', r: 4.5, layer: 'over' }), rod([32, 86, -20], [32, 86, 20], { layer: 'over' }), ...roller('back'), rod([43, 64, 22], loc('shinR', 34, -8.5, 13), { tone: 'frame', r: 1.8, layer: 'front' }), rod(loc('shinR', 34, -8.5, 7), loc('shinR', 34, -8.5, 13), { tone: 'frame', r: 1.8, layer: 'over' }), disc([43, 64, 22], 6, { tone: 'metal', w: 3, hub: 2, layer: 'front' })],
  },
  'nordic-curl': {
    he: 'כורעים כשהקרסוליים מקובעים, ויורדים לאט קדימה בקו ישר מהברכיים עד הכתפיים.', en: 'Kneeling with the ankles anchored, lowering forward slowly in a straight line from knees to shoulders.',
    down: true, poses: moves(kneel({ pin: { j: 'knees', to: [-30, 9, 0] } }), { lean: 62, neck: -12, legs: bendLeg(0, 3, 28, 60), arms: bendArm(66, 6, 92) }, { lean: 0, legs: bendLeg(0, 3, 90, 60), arms: bendArm(26, 6, 118) }),
    gear: [box([-34, 1.5, 0], [100, 3, 56], { r: 1.2 }), rod([-66, 14, -26], [-66, 14, 26], { tone: 'pad', r: 4, layer: 'over' }), rod([-66, 3, -26], [-66, 14, -26], { tone: 'frame', r: 2 }), rod([-66, 3, 26], [-66, 14, 26], { tone: 'frame', r: 2, layer: 'over' })],
  },
  'sliding-leg-curl': {
    he: 'שוכבים על הגב באגן מורם, העקבים על מגבת, ומושכים את העקבים אל הישבן.', en: 'Lying on the back with the hips raised and the heels on a towel, pulling the heels toward the glutes.',
    down: true, poses: moves({ pin: { j: 'chest', to: [-52, 13, 0] }, arms: hold([8, 4, 30], [0, -0.2, 1]) }, { lean: -99, neck: 14, legs: foot([78, 8, 11], { knee: [0, 1, 0], pitch: 60, out: 0 }) }, { lean: -118, neck: 30, legs: foot([32, 8, 11], { knee: [0.4, 1, 0], pitch: 30, out: 0 }) }),
    gear: [box(off('heels', -2, 0, 0), [26, 2.4, 36], { r: 1 })], palms: [1, 0, 0],
  },

  /* ---- hinge ---- */
  'romanian-deadlift': {
    he: 'מעמידה עם מוט, האגן נע לאחור בברכיים כפופות מעט, והמוט יורד קרוב לרגליים עד אמצע השוק.', en: 'Standing with a bar, sending the hips back with softly bent knees while the bar stays close to the legs down to mid-shin.',
    down: true, poses: moves({}, { hip: [-30, 85, 0], lean: 70, neck: -24, arms: hold([5, 43, 24], [-1, 0, 0.6]) }, { hip: [-17, 89.5, 0], lean: 35, neck: -12, arms: hold([12, 69, 24], [-1, 0, 0.6]) }, { hip: [-3, 92, 0], lean: 0, arms: hold([10, 82, 24], [-1, 0, 0.6]) }), gear: barbell({ plate: 18 }),
  },
  'dumbbell-romanian-deadlift': {
    he: 'מעמידה עם שתי משקולות יד, האגן נע לאחור בגב ישר, והמשקולות יורדות קרוב לרגליים.', en: 'Standing with two dumbbells, sending the hips back with a flat back while the dumbbells stay close to the legs.',
    down: true, poses: moves({}, { hip: [-30, 85, 0], lean: 70, neck: -24, arms: hold([6, 43, 18], [-1, 0, 0.6]) }, { hip: [-17, 89.5, 0], lean: 35, neck: -12, arms: hold([13, 69, 18], [-1, 0, 0.6]) }, { hip: [-3, 92, 0], lean: 0, arms: hold([12, 82, 18], [-1, 0, 0.6]) }), gear: dumbbells(), yaw: 34,
  },
  'conventional-deadlift': {
    he: 'מרימים מוט מהרצפה: דוחפים את הרצפה עם הרגליים ונעמדים זקוף, המוט צמוד לגוף.', en: 'Lifting a barbell from the floor: pushing the floor away and standing tall with the bar against the body.',
    poses: moves({ legs: foot([-4, 8, 12]) }, { hip: [-33, 57, 0], lean: 56, neck: -26, arms: hold([7, 25, 23], [-1, 0, 0.6]) }, { hip: [-24, 77, 0], lean: 46, neck: -20, arms: hold([9, 53, 23], [-1, 0, 0.6]) }, { hip: [-2, 92.4, 0], lean: -2, arms: hold([10, 81.5, 23], [-1, 0, 0.6]) }), gear: barbell({ plate: 23 }),
  },
  'trap-bar-deadlift': {
    he: 'עומדים בתוך מוט משושה, אוחזים בידיות שבצדדים ונעמדים זקוף.', en: 'Standing inside a hexagonal bar, gripping the side handles and standing up tall.',
    poses: moves({ legs: foot([-4, 8, 11]) }, { hip: [-26, 55, 0], lean: 42, neck: -20, arms: hold([4, 30, 31], [-1, 0, 0.4]) }, { hip: [-15, 76, 0], lean: 27, neck: -12, arms: hold([4, 58, 31], [-1, 0, 0.4]) }, { hip: [-2, 92.4, 0], lean: -1, arms: hold([3, 82.5, 30], [-1, 0, 0.4]) }),
    gear: [-1, 1].flatMap((s): Gear[] => { const l: Layer = s > 0 ? 'over' : 'back'; const k = s > 0 ? 'gripR' : 'gripL'; return [rod(off(k, -20, 0, 2 * s), off(k, 20, 0, 2 * s), { layer: l }), rod(off(k, 20, 0, 2 * s), off('grips', 40, 0, 0), { layer: s > 0 ? 'over' : 'near' }), rod(off(k, -20, 0, 2 * s), off('grips', -40, 0, 0), { layer: 'back' }), rod(off(k, 0, 0, 2 * s), off(k, 0, 0, 28 * s), { layer: l }), disc(off(k, 0, 0, 18 * s), 20, { layer: s > 0 ? 'front' : 'back' })]; }), yaw: 32, pitch: 12,
  },
  'cable-pull-through': {
    he: 'עומדים עם הגב לכבל נמוך והחבל בין הרגליים; שולחים את האגן לאחור ודוחפים אותו קדימה לעמידה.', en: 'Facing away from a low cable with the rope between the legs, sending the hips back and driving them forward to stand.',
    down: true, poses: moves({ legs: foot([-4, 8, 19]) }, { hip: [-30, 83, 0], lean: 68, neck: -24, arms: hold([-8, 54, 4], [0.2, 0.2, 1]) }, { hip: [-1, 92, 0], lean: -2, arms: hold([14, 82, 4], [-1, 0, 0.8]) }),
    gear: [...tower(-112, 22, 0, 150, 1), cable([[-108, 22, 0], 'grips'], 'mid')],
  },
  'kettlebell-swing': {
    he: 'מניפים קטלבל מבין הרגליים עד גובה החזה בדחיפת אגן חדה, בזרועות ישרות.', en: 'Swinging a kettlebell from between the legs to chest height with a sharp hip drive and straight arms.',
    poses: moves({ legs: foot([-4, 8, 18]) }, { hip: [-32, 78, 0], lean: 64, neck: -26, arms: bendArm(34, -9, 5, 40) }, { hip: [-2, 92, 0], lean: -4, arms: bendArm(88, -9, 5, 40) }),
    gear: [{ k: 'ball', at: { from: 'elbows', to: 'grips', k: 1.42 }, r: 9.5, tone: 'weight', layer: 'mid' }, rod({ from: 'elbows', to: 'grips', k: 1.02 }, { from: 'elbows', to: 'grips', k: 1.25 }, { r: 3, layer: 'mid' })], yaw: 26,
  },
  'band-romanian-deadlift': {
    he: 'עומדים על גומייה, שולחים את האגן לאחור בגב ישר ונעמדים נגד המתח שלה.', en: 'Standing on a band, sending the hips back with a flat back and standing up against its tension.',
    down: true, poses: moves({}, { hip: [-30, 85, 0], lean: 70, neck: -24, arms: hold([7, 43, 15], [-1, 0, 0.6]) }, { hip: [-17, 89.5, 0], lean: 35, neck: -12, arms: hold([13, 69, 15], [-1, 0, 0.6]) }, { hip: [-3, 92, 0], lean: 0, arms: hold([12, 82, 15], [-1, 0, 0.6]) }),
    gear: [band(['ballL', 'gripL'], 'back'), band(['ballR', 'gripR'], 'over')],
  },

  /* ---- hips ---- */
  'hip-thrust': {
    he: 'השכמות על ספסל והמוט על האגן; מרימים את האגן עד קו ישר מהכתפיים לברכיים.', en: 'With the shoulder blades on a bench and a bar across the hips, lifting the hips to a straight line from shoulders to knees.',
    poses: moves({ ...thrust, arms: { on: [1, 15, 26], of: 'pelvis', elbow: [-0.2, -0.4, 1] } }, { lean: -63, neck: 14 }, { lean: -92, neck: 34 }),
    gear: [...flatBench(-58, 46), rod(loc('pelvis', 1, 15, -13), loc('pelvis', 1, 15, 13), { tone: 'pad', r: 4, layer: 'near' }), ...barbell({ plate: 17 })],
  },
  'glute-drive-machine': {
    he: 'הגב על משענת המכונה והכרית על האגן; דוחפים את האגן למעלה נגד הזרוע הטעונה.', en: 'With the back on the machine’s pad and a belt pad across the hips, driving the hips up against the loaded arm.',
    poses: moves({ ...thrust, arms: { on: [2, 14, 27], of: 'pelvis', elbow: [-0.2, -0.4, 1] } }, { lean: -63, neck: 14 }, { lean: -92, neck: 34 }),
    gear: [box([-52, 40, 0], [34, 10, 44], { r: 4 }), rod([-52, 3, 0], [-52, 36, 0], { tone: 'frame', r: 3 }), rod([-62, 2.5, -34], [86, 2.5, -34], { tone: 'frame', r: 2 }), rod([-62, 2.5, 34], [86, 2.5, 34], { tone: 'frame', r: 2 }), box([64, 1.5, 0], [44, 3, 60], { tone: 'frame', r: 1.2 }),
      rod([-56, 22, -34], loc('pelvis', 2, 15, -34), { tone: 'frame', r: 2 }), rod(loc('pelvis', 2, 15, -34), loc('pelvis', 2, 15, 34), { tone: 'frame', r: 1.8, layer: 'near' }), rod(loc('pelvis', 2, 14, -15), loc('pelvis', 2, 14, 15), { tone: 'pad', r: 5, layer: 'near' }), rod([-56, 22, 34], loc('pelvis', 2, 15, 34), { tone: 'frame', r: 2, layer: 'front' }), disc({ from: [-56, 22, 40], to: loc('pelvis', 2, 15, 40), k: 0.62 }, 15, { layer: 'front' }), disc({ from: [-56, 22, -40], to: loc('pelvis', 2, 15, -40), k: 0.62 }, 15)],
  },
  'glute-bridge': {
    he: 'שוכבים על הגב בברכיים כפופות ומרימים את האגן עד קו ישר מהכתפיים לברכיים.', en: 'Lying on the back with bent knees, lifting the hips to a straight line from shoulders to knees.',
    poses: moves({ pin: { j: 'chest', to: [-52, 12, 0] }, arms: hold([8, 4, 30], [0, -0.2, 1]), legs: foot([38, 8, 12], { knee: [0, 1, 0.05] }) }, { lean: -90, neck: 8 }, { lean: -119, neck: 32 }), gear: [], palms: [1, 0, 0],
  },
  'hip-adduction': {
    he: 'יושבים כשהברכיים פתוחות נגד הכריות וסוגרים אותן זו אל זו.', en: 'Seated with the knees apart against the pads, squeezing them together.',
    poses: moves({ hip: [0, 58, 0], lean: -12, neck: 4, arms: hold([6, 58, 25], [-1, 0, 0.6]) }, { legs: bendLeg(78, 40, 84, 0) }, { legs: bendLeg(78, 7, 84, 0) }),
    gear: [rod([-2, 58, -25], [14, 58, -25], { layer: 'back' }), rod([-2, 58, 25], [14, 58, 25], { layer: 'over' }), ...seat([0, 58, 0], -12, { long: 38, x: 4 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => [box({ at: `thigh${k}`, l: [34, 1, -8] }, [20, 14, 5], { r: 2.4, layer: k === 'R' ? 'near' : 'mid' })])], yaw: 72, pitch: 16,
  },
  'hip-abduction': {
    he: 'יושבים כשהברכיים סגורות ודוחפים אותן החוצה נגד הכריות.', en: 'Seated with the knees together, pushing them outward against the pads.',
    poses: moves({ hip: [0, 58, 0], lean: -12, neck: 4, arms: hold([6, 58, 25], [-1, 0, 0.6]) }, { legs: bendLeg(78, 4, 84, 0) }, { legs: bendLeg(78, 38, 84, 0) }),
    gear: [rod([-2, 58, -25], [14, 58, -25], { layer: 'back' }), rod([-2, 58, 25], [14, 58, 25], { layer: 'over' }), ...seat([0, 58, 0], -12, { long: 38, x: 4 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => [box({ at: `thigh${k}`, l: [34, 1, 9] }, [20, 14, 5], { r: 2.4, layer: k === 'R' ? 'over' : 'mid' })])], yaw: 72, pitch: 16,
  },
  'copenhagen-plank': {
    he: 'שוכבים על הצד, הרגל העליונה על ספסל, ומרימים את האגן ואת הרגל התחתונה עד קו ישר.', en: 'Side-lying on the forearm with the top leg on a bench, lifting the hips and the lower leg to a straight line.',
    poses: moves({ turn: 90, pin: { j: 'chest', to: [-48, 50, 0] }, armR: hold([-72, 5, 24], [0.3, -1, -0.2]), legL: foot([78, 54, 0], { knee: [0, 0, 1], pitch: 12, loose: true }), armL: { on: [2, 3, 12], of: 'pelvis', elbow: [0, 0.2, 1] } }, { lean: -63, legR: foot([80, 9, 2], { knee: [0, 0, 1], pitch: 12, loose: true }) }, { lean: -88, legR: foot([82, 29, 2], { knee: [0, 0, 1], pitch: 12, loose: true }) }),
    hold: 1.5, gear: flatBench(76, 60, 46), yaw: 0, pitch: 12, only: 'L', order: ['back', 'mid', 'far', 'legR', 'legL', 'trunk', 'near', 'over', 'armL', 'armR', 'front'],
  },
  'band-lateral-walk': {
    he: 'גומייה מעל הברכיים, ברכיים כפופות מעט, וצועדים צעדים קטנים לצד נגד המתח.', en: 'With a band above the knees and the knees slightly bent, taking small steps sideways against the tension.',
    poses: moves({ lean: 26, neck: -10, arms: onBody('chest', [-14, 22, 5], [-0.6, 0.2, 1]) }, { hip: [-22, 74, 0], legR: foot([-4, 8, 13]), legL: foot([-4, 8, -13]) }, { hip: [-22, 73, 7], legR: foot([-4, 13, 30]), legL: foot([-4, 8, -13]) }, { hip: [-22, 72, 14], legR: foot([-4, 8, 42]), legL: foot([-4, 8, -13]) }),
    gear: [band([loc('thighL', 33, 6, 3), loc('thighR', 33, 6, 3)], 'over'), band([loc('thighL', 33, -4, 4), loc('thighR', 33, -4, 4)], 'back')], yaw: 74, pitch: 13,
  },

  /* ---- calves ---- */
  'standing-calf-raise': {
    he: 'עומדים עם כריות על הכתפיים וקדמת כף הרגל על מדרגה, ומרימים את העקבים גבוה ככל האפשר.', en: 'Standing under shoulder pads with the balls of the feet on a step, rising as high as possible on the toes.',
    poses: moves({ arms: hold([14, 0, 0]) }, { ...onBall(16), arms: onBody('chest', [2, 16, 22], [-0.6, -1, 0.4]) }, { ...onBall(-44), arms: onBody('chest', [2, 16, 22], [-0.6, -1, 0.4]) }),
    gear: [box([26, STEP / 2, 0], [38, STEP, 52], { tone: 'frame', r: 2 }), rod([54, 3, 0], [54, 182, 0], { tone: 'frame', r: 2.6 }), ...[-15, 15].flatMap((z): Gear[] => [box(loc('chest', 5, 1, z), [22, 7, 10], { r: 3, layer: z > 0 ? 'over' : 'mid' }), rod(loc('chest', 2, 16, z), loc('chest', 2, 16, z * 1.7), { layer: z > 0 ? 'over' : 'back' }), rod(loc('chest', 5, 8, z), { at: 'chest', l: [5, 48, z] }, { tone: 'frame', r: 2, layer: z > 0 ? 'near' : 'back' })])], toes: [1, 0, 0],
  },
  'seated-calf-raise': {
    he: 'יושבים כשכרית מעל הברכיים וקדמת כף הרגל על מדרגה, ומרימים את העקבים.', en: 'Seated with a pad over the knees and the balls of the feet on a step, raising the heels.',
    poses: moves({ hip: [0, 58, 0], lean: 4, }, { arms: hold([38, 73, 13], [-0.8, -0.6, 0.6]), legs: foot([50, STEP, 11], { ball: true, pitch: 18, out: 0, knee: [0.3, 1, 0] }) }, { arms: hold([36, 84, 13], [-0.8, -0.6, 0.6]), legs: foot([50, STEP, 11], { ball: true, pitch: -36, out: 0, knee: [0.3, 1, 0] }) }),
    gear: [...seat([0, 58, 0], 0, { back: 0, long: 38, x: 0 }), box([62, STEP / 2, 0], [34, STEP, 50], { tone: 'frame', r: 2 }), rod(off('kneeL', -4, 9.5, -8), off('kneeR', -4, 9.5, 8), { tone: 'pad', r: 4.5, layer: 'over' }), rod(off('kneeR', -4, 9.5, 8), [96, 40, 19], { tone: 'frame', r: 2, layer: 'over' }), rod([96, 3, 0], [96, 40, 0], { tone: 'frame', r: 2.4 }), rod([96, 40, -19], [96, 40, 19], { tone: 'frame', r: 2 }), disc({ from: [96, 40, 26], to: off('kneeR', -4, 9.5, 15), k: 0.32 }, 12, { layer: 'over' })], toes: [1, 0, 0],
  },
  'leg-press-calf-raise': {
    he: 'במכונת לחיצת רגליים בברכיים כמעט ישרות, דוחפים את המשטח רק עם קדמת כף הרגל.', en: 'In the leg press with nearly straight knees, pushing the platform with the balls of the feet only.',
    poses: moves(PRESS_SIT, { legs: pressFoot(83.5, 9, 142) }, { legs: pressFoot(83.5, 9, 100) }), gear: pressSled(off('balls', 15, -7, 0)), yaw: 24, toes: [-0.707, 0.707, 0],
  },
  'single-leg-calf-raise': {
    he: 'עומדים על רגל אחת על מדרגה, יד על הקיר, ומרימים את העקב גבוה ככל האפשר.', en: 'Standing on one leg on a step with a hand on the wall, rising as high as possible on the toes.',
    poses: moves({ armR: bendArm(4, 6, 12), legL: bendLeg(12, 0, 72, 30) }, { hip: onBall(16).hip, legR: onBall(16, { z: 5 }).legs, armL: hold([42, 126, -20], [-0.6, -1, -0.4]) }, { hip: onBall(-44).hip, legR: onBall(-44, { z: 5 }).legs, armL: hold([42, 126, -20], [-0.6, -1, -0.4]) }),
    only: 'R', gear: [box([49, 92, -6], [5, 184, 76], { tone: 'frame', r: 1.5 }), box([26, STEP / 2, 0], [36, STEP, 46], { tone: 'frame', r: 2 })], toes: [1, 0, 0],
  },

  /* ---- trunk ---- */
  'cable-crunch': {
    he: 'כורעים מול כבל גבוה, החבל לצד הראש, ומעגלים את הגב כך שהצלעות מתקרבות לאגן.', en: 'Kneeling at a high cable with the rope beside the head, rounding the spine to bring the ribs toward the pelvis.',
    poses: moves(kneel({ pin: { j: 'knees', to: [0, 6, 0] }, arms: { on: [15, 11, 11], of: 'head', elbow: [-1, 0.5, 0.3] }, legs: bendLeg(14, 4, 104, 70) }), { lean: 14, spine: 2, neck: 6 }, { lean: 22, spine: 66, neck: 22, legs: bendLeg(22, 4, 104, 70) }),
    gear: [...tower(76, 186, 0, 196, -1), rod([72, 192, 0], [46, 192, 0], { tone: 'frame', r: 2 }), disc([46, 188, 0], 5, { w: 3, tone: 'metal', hub: 1.6 }), cable([[48, 186, 0], loc('head', 24, 13, 0)], 'far'), rod(loc('head', 24, 13, 0), 'gripL', { r: 1.2, layer: 'back' }), rod(loc('head', 24, 13, 0), 'gripR', { r: 1.2, layer: 'over' })],
  },
  'machine-crunch': {
    he: 'יושבים במכונה, אוחזים בידיות שליד הכתפיים, ומכופפים את הגב קדימה כך שהצלעות מתקרבות לאגן.', en: 'Seated in the machine holding the handles by the shoulders, curling the trunk so the ribs move toward the pelvis.',
    poses: moves({ hip: SIT_UP, legs: sitFeet(40), arms: onBody('chest', [6, 15, 20], [-1, 0.5, 0.3]) }, { lean: -8, spine: -2, neck: 2 }, { lean: -2, spine: 58, neck: 12 }),
    gear: [...seat(SIT_UP, -8, { back: 40 }), rod([-30, 3, 0], [-30, 106, 0], { tone: 'frame', r: 2.4 }), box(loc('chest', -8, 14, 0), [6, 12, 26], { r: 2.6, layer: 'mid', rot: 0 }), ...(['L', 'R'] as const).flatMap((k): Gear[] => { const s = k === 'R' ? 1 : -1; const l: Layer = k === 'R' ? 'over' : 'back'; return [rod([-12, 84, 26 * s], loc('chest', 6, 15, 26 * s), { tone: 'frame', r: 2, layer: l }), rod(loc('chest', 6, 15, 26 * s), loc('chest', 6, 15, 13 * s), { layer: l }), disc([-12, 84, 26 * s], 5, { tone: 'metal', w: 3, hub: 1.8, layer: l })]; })],
  },
  crunch: {
    he: 'שוכבים על הגב בברכיים כפופות ומרימים רק את השכמות, הצלעות מתקרבות לאגן.', en: 'Lying on the back with bent knees, lifting only the shoulder blades as the ribs move toward the pelvis.',
    poses: moves({ hip: [0, 12, 0], legs: foot([42, 8, 12], { knee: [0, 1, 0.05] }), arms: { on: [15, -2, 12], of: 'head', elbow: [0.2, 0.1, 1] } }, { lean: -90, spine: 0, neck: 2 }, { lean: -92, spine: 44, neck: 12 }),
    gear: [box([-28, 1, 0], [140, 2, 56], { r: 0.9 })], yaw: 22,
  },
  'hanging-leg-raise': {
    he: 'נתלים ממוט ומרימים את הרגליים מלפנים תוך גלגול האגן למעלה.', en: 'Hanging from a bar, raising the legs in front while curling the pelvis up.',
    poses: moves({ arms: hold([0, 214, 25], [0.2, -1, 0.8]) }, { pin: { j: 'chest', to: [-1, 151, 0] }, lean: 0, legs: bendLeg(4, 1, 8, 25) }, { pin: { j: 'chest', to: [-7, 151, 0] }, lean: -24, spine: 28, legs: bendLeg(78, 1, 14, 25) }),
    gear: [rod([0, 214, -56], [0, 214, 56], { r: 1.8, layer: 'back' }), rod([0, 2, -56], [0, 214, -56], { tone: 'frame', r: 2 }), rod([0, 2, 56], [0, 214, 56], { tone: 'frame', r: 2 })], yaw: 24, pitch: 6,
  },
  plank: {
    he: 'נשענים על האמות וקצות הרגליים, מרימים את האגן לקו ישר מהעקבים עד הראש ומחזיקים.', en: 'On the forearms and toes, lifting the hips to a straight line from heels to head and holding.',
    poses: moves({ legs: foot([-89, 0, 9], { ball: true, pitch: -78, out: 0, knee: [0, -1, 0] }) }, { hip: [-4, 21, 0], lean: 73, neck: -10, arms: hold([77, 5, 14], [-0.4, -1, 0.2]) }, { hip: [-1.5, 29, 0], lean: 82, neck: -8, arms: hold([77, 5, 14], [-0.4, -1, 0.2]) }), hold: 2, gear: [box([-4, 1, 0], [210, 2, 56], { r: 0.9 })], toes: [1, 0, 0],
  },
  'pallof-press': {
    he: 'עומדים בצד לכבל בגובה החזה, דוחפים את הידית מהחזה ישר קדימה ומחזיקים בלי להסתובב.', en: 'Standing side-on to a chest-height cable, pressing the handle straight out from the chest and holding without rotating.',
    poses: moves({ hip: [-4, 89, 0], legs: foot([-4, 8, 16]) }, { arms: hold([16, 128, 3], [-0.3, -1, 0.9]) }, { arms: hold([54, 130, 3], [-0.3, -1, 0.9]) }),
    hold: 1.2, gear: [...tower(14, 130, -92, 176, 0), cable([[14, 130, -88], 'grips'], 'back'), rod(off('grips', 0, -5, 0), off('grips', 0, 5, 0), { layer: 'near' })], yaw: 42, pitch: 10,
  },
  'side-plank': {
    he: 'נשענים בצד על אמה אחת, מרימים את האגן עד קו ישר מהקרסול לכתף ומחזיקים.', en: 'Supported on one forearm, lifting the hips to a straight line from ankle to shoulder and holding.',
    poses: moves({ turn: 90, armL: { on: [2, 3, 12], of: 'pelvis', elbow: [0, 0.2, 1] }, pin: { j: 'chest', to: [-48, 50, 0] }, armR: hold([-72, 5, 24], [0.3, -1, -0.2]), legR: foot([81, 7, 2], { knee: [0, 0, 1], pitch: 12, loose: true }), legL: foot([81, 15, -2], { knee: [0, 0, 1], pitch: 12, loose: true }) }, { pin: { j: 'chest', to: [-40, 50, 0] }, lean: -56 }, { lean: -73 }),
    hold: 2, gear: [], yaw: 0, pitch: 12, only: 'R', order: ['back', 'mid', 'far', 'legR', 'legL', 'trunk', 'near', 'over', 'armL', 'armR', 'front'],
  },
  'back-extension': {
    he: 'הירכיים על כרית אלכסונית; מורידים את הגו קדימה ומרימים אותו עד קו ישר עם הרגליים.', en: 'With the thighs on an angled pad, lowering the trunk forward and raising it to a straight line with the legs.',
    down: true, poses: moves({ hip: [10, 88, 0], legs: foot([-49, 28, 10], { knee: [1, -1, 0], pitch: -45, out: 0 }), arms: onBody('chest', [-13, 13, -5], [-0.6, 0.3, 1]) }, { lean: 128, neck: -10 }, { lean: 46, neck: -6 }),
    gear: [box([1, 63, 0], [34, 8, 36], { rot: 45, r: 3 }), rod([-6, 58, 0], [16, 4, 0], { tone: 'frame', r: 2.4 }), rod([-62, 4, 0], [40, 4, 0], { tone: 'frame', r: 2 }), rod([-62, 4, 0], [-44, 14, 0], { tone: 'frame', r: 2 }), box([-41, 16, 0], [30, 4, 40], { rot: -45, tone: 'frame', r: 1.5 }), rod([-58, 38, -18], [-58, 38, 18], { tone: 'pad', r: 3.6, layer: 'over' })],
  },
  'machine-back-extension': {
    he: 'יושבים במכונה עם כרית מאחורי הגב העליון ומיישרים את הגו לאחור נגדה.', en: 'Seated in the machine with a pad behind the upper back, extending the trunk back against it.',
    poses: moves({ hip: SIT_UP, legs: foot([50, 16, 13], { knee: [0.4, 1, 0.1], pitch: 28 }), arms: onBody('chest', [-13, 13, -5], [-0.6, 0.3, 1]) }, { lean: 34, spine: 14, neck: -4 }, { lean: -20, spine: 0, neck: 8 }),
    gear: [...seat(SIT_UP, 0, { back: 0 }), box([-17, 60, 0], [7, 22, 30], { r: 3 }), rod([-26, 3, 0], [-26, 62, 0], { tone: 'frame', r: 2.4 }), box([57, 8, 0], [34, 4, 46], { rot: 28, tone: 'frame', r: 1.5 }), rod([-4, 54, -26], loc('chest', -8, -15, -26), { tone: 'frame', r: 2 }), rod(loc('chest', -8, -15, -26), loc('chest', -8, -15, 26), { tone: 'frame', r: 1.6 }), rod(loc('chest', -8, -14, -14), loc('chest', -8, -14, 14), { tone: 'pad', r: 5 }), rod([-4, 54, 26], loc('chest', -8, -15, 26), { tone: 'frame', r: 2, layer: 'front' }), disc([-4, 54, 26], 6, { tone: 'metal', w: 3, hub: 2, layer: 'front' })], yaw: -28,
  },
  'bird-dog': {
    he: 'בעמידת שש, מושיטים יד אחת קדימה ואת הרגל הנגדית לאחור עד קו אחד עם הגב.', en: 'On hands and knees, reaching one arm forward and the opposite leg back until they line up with the trunk.',
    poses: moves({ hip: [-24, 51, 0], lean: 76, neck: -10, armL: hold([28, 3, -17], [-1, 0, -0.2]), legR: { a: [76, 0, 90], point: 72 } }, { armR: hold([28, 3, 17], [-1, 0, 0.2]), legL: { a: [76, 0, 90], point: 72 } }, { armR: hold([84, 72, 17], [-0.3, -1, 0.2]), legL: { a: [-12, 0, 4], point: 40 } }), hold: 1.5, gear: [box([4, 1, 0], [170, 2, 60], { r: 0.9 })], palms: [1, 0, 0],
  },
  'wrist-curl': {
    he: 'האמות מונחות על ספסל וכפות הידיים מעבר לקצה; מורידים את המשקולות ומכופפים את שורשי כף היד למעלה.', en: 'With the forearms on a bench and the hands past its edge, lowering the dumbbells and curling the wrists up.',
    poses: moves({ pin: { j: 'knees', to: [-26, 6, 0] }, lean: 30, neck: -6, legs: bendLeg(10, 5, 72, 70) }, { arms: bendArm(18, -2, 102, 0, -58) }, { arms: bendArm(18, -2, 102, 0, 48) }),
    gear: [rod([21, 3, -34], [21, 48, -34], { tone: 'frame', r: 2.4 }), box([21, 52.5, 0], [26, 8, 96], { r: 3 }), rod([21, 3, 38], [21, 46, 38], { tone: 'frame', r: 2.4 }), ...dumbbells()], pitch: 14, zoom: [18, -74, 132],
  },

  /* ---- mobility ---- */
  'knee-to-wall-ankle-mobilization': {
    he: 'מול קיר, רגל אחת קדימה: מקרבים את הברך אל הקיר כשהעקב נשאר על הרצפה.', en: 'Facing a wall with one foot forward, driving the knee to the wall while the heel stays down.',
    poses: moves({ legR: foot([16, 8, 8], { out: 0 }), legL: foot([-52, 0, -9], { ball: true, pitch: -30, out: 0, knee: [1, -0.3, 0] }), arms: hold([42, 122, 18], [-0.5, -1, 0.4]) }, { hip: [-17, 77, 0], lean: 9 }, { hip: [4, 67.5, 0], lean: 7 }),
    only: 'R', gear: [box([47.5, 92, 0], [5, 184, 90], { tone: 'frame', r: 1.5 })], toes: [1, 0, 0], palms: [0, 1, 0],
  },
  'weighted-calf-stretch': {
    he: 'עומדים על קצה מדרגה עם משקולת ביד אחת ויד תומכת, ומורידים לאט את העקב מתחת לגובה המדרגה.', en: 'Standing on a step edge with a dumbbell in one hand and support for the other, slowly lowering the heel below the step.',
    poses: moves({ armR: bendArm(3, 6, 6), legL: bendLeg(14, 0, 74, 30) }, { hip: onBall(0).hip, legR: onBall(0, { z: 5 }).legs, armL: hold([42, 126, -20], [-0.6, -1, -0.4]) }, { hip: onBall(28).hip, legR: onBall(28, { z: 5 }).legs, armL: hold([42, 126, -20], [-0.6, -1, -0.4]) }),
    only: 'R', hold: 2, gear: [box([49, 92, -6], [5, 184, 76], { tone: 'frame', r: 1.5 }), box([26, STEP / 2, 0], [36, STEP, 46], { tone: 'frame', r: 2 }), ...dumbbell('R', 'x')], toes: [1, 0, 0],
  },
} satisfies Record<string, Spec>);

/* -------------------------------------------------------------------- lookup */

const make = (id: string, muscles: readonly Muscle[]): Demo => {
  const { he, en, also = [], poses, ...s } = LIFTS[id]!; const down = s.down ?? false;
  return { yaw: 26, pitch: 10, ground: 0, hold: 0.35, ...s, down, poses: down ? [...poses].reverse() : poses, id, muscles: [...muscles, ...also.filter((m) => !muscles.includes(m))], say: { he, en } };
};

/**
 * For exercises people add themselves: only when kind + equipment leave one reasonable movement.
 * A machine leg curl (lying or seated?), a barbell hinge (from the floor or not?) and the like stay without a drawing.
 */
const LIKE: Partial<Record<Pattern, Partial<Record<string, string>>>> = {
  incline_press: { machine: 'incline-machine-press', plate_loaded: 'incline-machine-press', 'bench+dumbbell': 'incline-dumbbell-press', 'bench+smith': 'incline-smith-press' },
  horizontal_press: { machine: 'machine-chest-press', plate_loaded: 'machine-chest-press', 'barbell+bench': 'barbell-bench-press', 'bench+dumbbell': 'dumbbell-bench-press' },
  vertical_press: { machine: 'machine-shoulder-press', plate_loaded: 'machine-shoulder-press', barbell: 'overhead-press', 'bench+dumbbell': 'dumbbell-shoulder-press', band: 'band-overhead-press' },
  fly: { machine: 'pec-deck', 'bench+dumbbell': 'dumbbell-fly' },
  vertical_pull: { cable: 'lat-pulldown', 'cable 1': 'single-arm-pulldown', pullup_bar: 'pull-up', band: 'band-pulldown' },
  horizontal_pull: { cable: 'seated-cable-row', 'cable 1': 'single-arm-cable-row', machine: 'chest-supported-row', barbell: 'barbell-row', 'bench+dumbbell 1': 'dumbbell-row', band: 'band-row' },
  lateral_raise: { machine: 'machine-lateral-raise', 'cable 1': 'cable-lateral-raise', dumbbell: 'dumbbell-lateral-raise', band: 'band-lateral-raise' },
  rear_delt: { machine: 'reverse-pec-deck', 'bench+dumbbell': 'dumbbell-rear-delt-fly' },
  elbow_flexion: { machine: 'machine-curl', cable: 'cable-curl', dumbbell: 'dumbbell-curl', barbell: 'barbell-curl', band: 'band-curl' },
  elbow_extension: { machine: 'machine-triceps-extension', 'barbell+bench': 'skull-crusher' },
  squat: { barbell: 'back-squat', smith: 'smith-squat', dumbbell: 'goblet-squat', bodyweight: 'bodyweight-squat' },
  hinge: { dumbbell: 'dumbbell-romanian-deadlift', kettlebell: 'kettlebell-swing', cable: 'cable-pull-through', band: 'band-romanian-deadlift' },
  knee_extension: { machine: 'leg-extension' },
  hip_extension: { 'barbell+bench': 'hip-thrust' },
  hip_adduction: { machine: 'hip-adduction' }, hip_abduction: { machine: 'hip-abduction' },
  calf_raise: { 'bodyweight 1': 'single-leg-calf-raise' },
  shrug: { dumbbell: 'shrug' },
};

/** The drawing for an exercise, or null when there is none that is true to it. */
export function demoFor(e: Pick<Exercise, 'pattern' | 'equipment' | 'unilateral' | 'primary'> & { id?: string }): Demo | null {
  if (e.id && Object.hasOwn(LIFTS, e.id)) return make(e.id, e.primary);
  const eq = e.equipment.filter((x) => x !== 'bodyweight').sort().join('+') || 'bodyweight';
  const like = LIKE[e.pattern]?.[`${eq}${e.unilateral ? ' 1' : ''}`];
  return like ? make(like, e.primary) : null;
}
