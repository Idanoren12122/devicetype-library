import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { type Pose, StringScene } from './string3d';

/* One pose per scene: phone, wide screen, phone on its side. x is mirrored for right-to-left. */
const POSES: [Pose, Pose, Pose][] = [
  [{ a: [-1.6, 0.14, 6.5], b: [1.7, -0.36, 2.6], r: 0.125, sag: 0, beads: 0, light: 1, glow: [0.25, -0.15, 0.95], dust: 1 }, { a: [-1.25, 0.22, 8], b: [1.35, -1.08, 2.7], r: 0.16, sag: 0, beads: 0, light: 1, glow: [0.35, -0.25, 0.95], dust: 1 }, { a: [-1.2, 0.55, 6], b: [1.25, -1.05, 4], r: 0.13, sag: 0, beads: 0, light: 1, glow: [0.3, -0.2, 0.9], dust: 1 }],
  [{ a: [-1.7, -0.44, 2.6], b: [1.7, -0.08, 6.5], r: 0.1, sag: 0.17, beads: 0, light: 1, glow: [-0.5, -0.4, 0.35], dust: 0 }, { a: [-1.35, -0.62, 2.8], b: [1.3, -0.3, 7.5], r: 0.13, sag: 0.14, beads: 0, light: 1, glow: [-0.5, -0.5, 0.35], dust: 0 }, { a: [-1.2, 0.4, 4], b: [1.25, -0.72, 6], r: 0.12, sag: 0.14, beads: 0, light: 1, glow: [-0.5, 0.2, 0.3], dust: 0 }],
  [{ a: [-1.7, 0.3, 4.6], b: [1.7, 0.26, 4.6], r: 0.075, sag: 0.12, beads: 0, light: 1, glow: [0, 0.1, 0.3], dust: 0 }, { a: [-1.25, 0.42, 5], b: [1.25, 0.38, 5], r: 0.09, sag: 0.13, beads: 0, light: 1, glow: [0, 0.15, 0.3], dust: 0 }, { a: [-1.2, 0.72, 5], b: [1.2, 0.66, 5], r: 0.07, sag: 0.1, beads: 0, light: 1, glow: [0, 0.1, 0.3], dust: 0 }],
  [{ a: [-1.7, -0.14, 5], b: [1.7, -0.08, 5], r: 0.055, sag: 0.02, beads: 1, light: 1, glow: [0.4, -0.1, 0.35], dust: 0 }, { a: [-1.2, -0.46, 5], b: [1.2, -0.38, 5], r: 0.065, sag: 0.02, beads: 1, light: 1, glow: [0.4, -0.4, 0.35], dust: 0 }, { a: [-1.2, 0.6, 5], b: [1.2, -1, 5], r: 0.06, sag: 0, beads: 1, light: 1, glow: [0.4, -0.2, 0.3], dust: 0 }],
  [{ a: [-1.8, 0.97, 5], b: [1.8, 0.93, 5], r: 0.026, sag: 0.02, beads: 0, light: 1, glow: [0, 0, 0], dust: 0 }, { a: [-1.2, 0.92, 5], b: [1.2, 0.86, 5], r: 0.03, sag: 0.02, beads: 0, light: 1, glow: [0, 0, 0], dust: 0 }, { a: [-1.2, 1.2, 5], b: [1.2, 1.15, 5], r: 0.03, sag: 0, beads: 0, light: 1, glow: [0, 0, 0], dust: 0 }],
  [{ a: [-1.6, 0.62, 2.6], b: [1.6, 0.36, 1.7], r: 0.24, sag: 0, beads: 0, light: 1, glow: [-0.1, 0.1, 1], dust: 1 }, { a: [-1.3, 0.62, 1.9], b: [1.4, 0.34, 1.3], r: 0.23, sag: 0, beads: 0, light: 1, glow: [0, 0.1, 1], dust: 1 }, { a: [-1.3, 0.8, 2.6], b: [1.4, 0.4, 1.8], r: 0.2, sag: 0, beads: 0, light: 1, glow: [0, 0.1, 1], dust: 1 }],
  [{ a: [-1.9, 0, 5], b: [1.9, 0, 5], r: 0.03, sag: 0, beads: 0, light: 1, glow: [0, 0, 0.55], dust: 0 }, { a: [-1.3, 0, 5], b: [1.3, 0, 5], r: 0.034, sag: 0, beads: 0, light: 1, glow: [0, 0, 0.55], dust: 0 }, { a: [-1.3, 0, 5], b: [1.3, 0, 5], r: 0.03, sag: 0, beads: 0, light: 1, glow: [0, 0, 0.5], dust: 0 }],
];
const TIGHT = 1, REST = 2, FOOD = 3, GALLERY = 4, CLOSE = 5, END = 6;
const mix = (a: number, b: number, t: number) => a + (b - a) * t; const mix3 = (a: Pose['a'], b: Pose['a'], t: number) => a.map((x, i) => mix(x, b[i]!, t)) as Pose['a'];
const between = (p: Pose, q: Pose, t: number): Pose => ({ a: mix3(p.a, q.a, t), b: mix3(p.b, q.b, t), r: mix(p.r, q.r, t), sag: mix(p.sag, q.sag, t), beads: Math.max(0, mix(p.beads, q.beads, t) * 1.6 - 0.6), light: 1, glow: mix3(p.glow, q.glow, t), dust: Math.max(0, mix(p.dust, q.dust, t) * 1.5 - 0.5) });

/** Brings the static opening page to life. Returns a function that puts everything back. */
export function mount(root: HTMLElement, canvas: HTMLCanvasElement, rtl: boolean, onLost: () => void): () => void {
  // The live layout is taller, so it has to be in place before scroll positions are measured.
  root.classList.add('live'); gsap.registerPlugin(ScrollTrigger); const wide = () => innerWidth > innerHeight; const flip = (p: Pose): Pose => (rtl ? p : { ...p, glow: [-p.glow[0], p.glow[1], p.glow[2]], a: [-p.a[0], p.a[1], p.a[2]], b: [-p.b[0], p.b[1], p.b[2]] });
  const pose = (i: number) => flip(POSES[Math.min(i, POSES.length - 1)]![!wide() ? 0 : innerHeight < 520 ? 2 : 1]); const small = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  const scene = new StringScene(canvas, pose(0), small); const scenes = [...root.querySelectorAll<HTMLElement>('[data-scene]')]; let at = 0; let pull = 0; let ease = 0;
  // Each scene has one thing that follows the finger: slack taken up, slack let go, beads gathered.
  const draw = () => { const i = Math.floor(at), p = between(pose(i), pose(i + 1), at - i); const loose = at < REST ? 1 - pull * Math.min(1, REST - at) : 0.35 + 0.65 * ease; scene.set({ ...p, sag: p.sag * loose }); };
  const size = () => { scene.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, small ? 1.75 : 2)); draw(); }; size(); const ro = new ResizeObserver(size); ro.observe(canvas);

  // Wheel scrolling is smoothed; touch stays native, which is what a phone does best.
  const lenis = new Lenis({ autoRaf: false, lerp: 0.11 }); lenis.on('scroll', ScrollTrigger.update); const tick = (time: number) => { lenis.raf(time * 1000); if (!document.hidden) scene.frame(); }; gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0);

  const ctx = gsap.context(() => {
    scenes.forEach((s, i) => {
      if (i) ScrollTrigger.create({ trigger: s, start: 'top 90%', end: 'top 10%', scrub: true, onUpdate: (e) => { at = i - 1 + e.progress; draw(); } });
      const words = s.querySelectorAll('[data-line] > span'); if (words.length) gsap.from(words, { yPercent: 112, duration: 0.7, ease: 'power3.out', stagger: 0.07, /* The next headline waits until it is clear of the string, so words never cross it. */ scrollTrigger: { trigger: s, start: i && i !== GALLERY ? 'top 14%' : 'top 55%' } });
    });
    const held = (i: number, onUpdate: (k: number) => void, more: ScrollTrigger.Vars = {}) => ScrollTrigger.create({ trigger: scenes[i]!, start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: (e) => onUpdate(e.progress), ...more });
    held(TIGHT, (k) => { pull = k; draw(); }, { onLeave: () => scene.pluck(0.55) });
    // Rest: one long ring that dies away. The letters swing with the string, because it is the same movement.
    const letters = scenes[REST]!.querySelectorAll('[data-letter]'); held(REST, (k) => { ease = k; draw(); });
    ScrollTrigger.create({ trigger: scenes[REST]!, start: 'top 12%', onEnter: () => { scene.pluck(1, 0.5, 1.5); gsap.fromTo(letters, { yPercent: 0 }, { keyframes: { yPercent: [0, 9, -7, 5, -3.5, 2, -1, 0], easeEach: 'sine.inOut' }, duration: 2.6, stagger: 0.05, ease: 'power1.out', delay: 0.5 }); } });
    // The beads start arriving with the scene and are all in place well before it ends.
    ScrollTrigger.create({ trigger: scenes[FOOD]!, start: 'top 45%', end: 'bottom 135%', scrub: true, onUpdate: (e) => { scene.gather(e.progress); draw(); } }); scene.gather(0);
    ScrollTrigger.create({ trigger: scenes[CLOSE]!, start: 'top 20%', onEnter: () => scene.pluck(0.16, 0.5, 2.4) });
    ScrollTrigger.create({ trigger: scenes[END]!, start: 'top 25%', onEnter: () => scene.pluck(0.4, 0.5, 2) });
    // On a wide screen the gallery travels sideways with the wheel; on a phone it is swiped.
    const track = root.querySelector<HTMLElement>('[data-track]'); const view = track?.parentElement;
    if (track && view && !small) { const run = () => Math.max(0, track.scrollWidth - view.clientWidth); if (run() > 40) { view.classList.add('driven'); gsap.to(track, { x: () => (rtl ? run() : -run()), ease: 'none', scrollTrigger: { trigger: scenes[GALLERY]!, start: 'top top', end: () => `+=${run() * 1.1}`, pin: true, scrub: true, invalidateOnRefresh: true } }); } }
  }, root);
  const first = setTimeout(() => scene.pluck(1, 0.42), 350);
  const tap = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('a, button, [data-track]')) return; scene.pluck(0.9, Math.min(0.9, Math.max(0.1, rtl ? e.clientX / innerWidth : 1 - e.clientX / innerWidth))); }; root.addEventListener('click', tap as EventListener);
  let gone = false; void scene.lost.then(() => { if (!gone) onLost(); }); void document.fonts?.ready.then(() => { if (!gone) ScrollTrigger.refresh(); });
  return () => { gone = true; clearTimeout(first); root.removeEventListener('click', tap as EventListener); ro.disconnect(); ctx.revert(); root.querySelector('.driven')?.classList.remove('driven'); gsap.ticker.remove(tick); gsap.ticker.lagSmoothing(500, 33); lenis.destroy(); scene.dispose(); };
}
