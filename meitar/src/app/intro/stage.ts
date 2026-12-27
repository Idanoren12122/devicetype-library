import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { type Pose, StringScene } from './string3d';

/* One pose per scene: phone, wide screen, phone on its side. x is mirrored for right-to-left. */
const POSES: [Pose, Pose, Pose][] = [
  [{ a: [-1.6, 0.1, 6.5], b: [1.7, -0.5, 2.5], r: 0.125, sag: 0, beads: 0, light: 1 }, { a: [-1.25, 0.3, 8], b: [1.35, -1.02, 2.7], r: 0.16, sag: 0, beads: 0, light: 1 }, { a: [-1.2, 0.55, 6], b: [1.25, -1.05, 4], r: 0.13, sag: 0, beads: 0, light: 1 }],
  [{ a: [-1.7, -0.36, 2.6], b: [1.7, 0.08, 6.5], r: 0.1, sag: 0.17, beads: 0, light: 1 }, { a: [-1.35, -0.62, 2.8], b: [1.3, -0.2, 7.5], r: 0.13, sag: 0.14, beads: 0, light: 1 }, { a: [-1.2, 0.75, 4], b: [1.25, -0.95, 6], r: 0.12, sag: 0.14, beads: 0, light: 1 }],
  [{ a: [-1.7, -0.14, 5], b: [1.7, -0.08, 5], r: 0.055, sag: 0.02, beads: 1, light: 1 }, { a: [-1.2, -0.46, 5], b: [1.2, -0.38, 5], r: 0.065, sag: 0.02, beads: 1, light: 1 }, { a: [-1.2, 0.6, 5], b: [1.2, -1, 5], r: 0.06, sag: 0, beads: 1, light: 1 }],
  [{ a: [-1.8, 0.97, 5], b: [1.8, 0.93, 5], r: 0.026, sag: 0.02, beads: 0, light: 0.9 }, { a: [-1.2, 0.92, 5], b: [1.2, 0.86, 5], r: 0.03, sag: 0.02, beads: 0, light: 0.9 }, { a: [-1.2, 1.2, 5], b: [1.2, 1.15, 5], r: 0.03, sag: 0, beads: 0, light: 0.9 }],
  [{ a: [-1.9, 0.13, 5], b: [1.9, -0.22, 2], r: 0.1, sag: 0, beads: 0, light: 1 }, { a: [-1.3, 0.14, 5.5], b: [1.5, -1.02, 1.9], r: 0.22, sag: 0, beads: 0, light: 1 }, { a: [-1.2, 0.7, 6], b: [1.3, -1.1, 3], r: 0.14, sag: 0, beads: 0, light: 1 }],
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t; const mix3 = (a: Pose['a'], b: Pose['a'], t: number) => a.map((x, i) => mix(x, b[i]!, t)) as Pose['a'];
const between = (p: Pose, q: Pose, t: number): Pose => ({ a: mix3(p.a, q.a, t), b: mix3(p.b, q.b, t), r: mix(p.r, q.r, t), sag: mix(p.sag, q.sag, t), beads: Math.max(0, mix(p.beads, q.beads, t) * 1.6 - 0.6), light: mix(p.light, q.light, t) });

/** Brings the static opening page to life. Returns a function that puts everything back. */
export function mount(root: HTMLElement, canvas: HTMLCanvasElement, rtl: boolean, onLost: () => void): () => void {
  // The live layout is taller, so it has to be in place before scroll positions are measured.
  root.classList.add('live'); gsap.registerPlugin(ScrollTrigger); const wide = () => innerWidth > innerHeight; const flip = (p: Pose): Pose => (rtl ? p : { ...p, a: [-p.a[0], p.a[1], p.a[2]], b: [-p.b[0], p.b[1], p.b[2]] });
  const pose = (i: number) => flip(POSES[Math.min(i, POSES.length - 1)]![!wide() ? 0 : innerHeight < 520 ? 2 : 1]); const small = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  const scene = new StringScene(canvas, pose(0), small); const scenes = [...root.querySelectorAll<HTMLElement>('[data-scene]')]; let at = 0; let pull = 0;
  // Scene 2 is the one that tightens: its slack follows the finger.
  const draw = () => { const i = Math.floor(at), p = between(pose(i), pose(i + 1), at - i); scene.set({ ...p, sag: p.sag * (1 - pull) }); };
  const size = () => { scene.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, small ? 1.75 : 2)); draw(); }; size(); const ro = new ResizeObserver(size); ro.observe(canvas);

  // Wheel scrolling is smoothed; touch stays native, which is what a phone does best.
  const lenis = new Lenis({ autoRaf: false, lerp: 0.11 }); lenis.on('scroll', ScrollTrigger.update); const tick = (time: number) => { lenis.raf(time * 1000); if (!document.hidden) scene.frame(); }; gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0);

  const ctx = gsap.context(() => {
    scenes.forEach((s, i) => {
      if (i) ScrollTrigger.create({ trigger: s, start: 'top 90%', end: 'top 10%', scrub: true, onUpdate: (e) => { at = i - 1 + e.progress; draw(); } });
      const words = s.querySelectorAll('[data-line] > span'); if (words.length) gsap.from(words, { yPercent: 112, duration: 0.7, ease: 'power3.out', stagger: 0.07, /* The next headline waits until it is above the string, so words never cross it. */ scrollTrigger: { trigger: s, start: i && s !== scenes[3] ? 'top 14%' : 'top 55%' } });
    });
    const tight = scenes[1]; if (tight) { ScrollTrigger.create({ trigger: tight, start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: (e) => { pull = e.progress; draw(); }, onLeave: () => scene.pluck(0.55) }); }
    if (scenes[4]) ScrollTrigger.create({ trigger: scenes[4], start: 'top 25%', onEnter: () => scene.pluck(0.35) });
    // On a wide screen the gallery travels sideways with the wheel; on a phone it is swiped.
    const track = root.querySelector<HTMLElement>('[data-track]'); const view = track?.parentElement;
    if (track && view && !small) { const run = () => Math.max(0, track.scrollWidth - view.clientWidth); if (run() > 40) { view.classList.add('driven'); gsap.to(track, { x: () => (rtl ? run() : -run()), ease: 'none', scrollTrigger: { trigger: scenes[3]!, start: 'top top', end: () => `+=${run() * 1.1}`, pin: true, scrub: true, invalidateOnRefresh: true } }); } }
  }, root);
  const first = setTimeout(() => scene.pluck(1, 0.42), 350);
  const tap = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('a, button, [data-track]')) return; scene.pluck(0.9, Math.min(0.9, Math.max(0.1, rtl ? e.clientX / innerWidth : 1 - e.clientX / innerWidth))); }; root.addEventListener('click', tap as EventListener);
  let gone = false; void scene.lost.then(() => { if (!gone) onLost(); }); void document.fonts?.ready.then(() => { if (!gone) ScrollTrigger.refresh(); });
  return () => { gone = true; clearTimeout(first); root.removeEventListener('click', tap as EventListener); ro.disconnect(); ctx.revert(); root.querySelector('.driven')?.classList.remove('driven'); gsap.ticker.remove(tick); gsap.ticker.lagSmoothing(500, 33); lenis.destroy(); scene.dispose(); };
}
