import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, InstancedMesh, Matrix4, Mesh, NormalBlending, PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer } from 'three';

/**
 * One wound bass string, drawn from a formula: a bent tube whose copper winding is computed per pixel.
 * No model or texture files. Positions are given in screen terms (-1..1 at the edges) so each scene can be framed
 * the same way on a phone and on a desktop.
 */
export interface Pose { /** screen x, screen y, distance from the camera */ a: [number, number, number]; b: [number, number, number]; /** thickness */ r: number; /** slack, in screen heights */ sag: number; /** 0..1, how visible the beads are */ beads: number; /** 0..1 */ light: number; /** warm light behind the string: screen x, screen y, strength */ glow: [number, number, number]; /** 0..1, dust drifting in that light */ dust: number }

const BEND = /* glsl */ `
  uniform vec3 A, B; uniform float sag, amp, wob;
  vec3 curve(float u) { vec3 p = mix(A, B, u); float depth = -p.z; p.y -= sag * 4. * u * (1. - u) * depth; float s = sin(3.14159 * u) * cos(wob) + .22 * sin(6.28318 * u) * cos(wob * 2.03 + .6); p.y += amp * s * depth; p.z += amp * .35 * s * depth; return p; }`;
const LIGHT = /* glsl */ `
  vec3 studio(vec3 n, vec3 v, vec3 albedo, float rough) {
    vec3 r = reflect(-v, n);
    float key = smoothstep(.27 + rough, .0, abs(r.y - .66)) * smoothstep(-.75, .35, r.x + .35 * r.z);
    float edge = smoothstep(.2 + rough, 0., abs(r.y + .52)) * .20;
    float wrap = max(dot(n, normalize(vec3(-.35, .8, .55))), 0.);
    float fres = pow(1. - max(dot(n, v), 0.), 4.);
    return albedo * (.035 + .34 * wrap * wrap) + mix(albedo, vec3(1., .80, .62), .42) * (key * .92 + edge) + albedo * fres * .28;
  }
  vec3 film(vec3 c) { c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }`;

export class StringScene {
  private gl: WebGLRenderer; private scene = new Scene(); private cam = new PerspectiveCamera(32, 1, 0.1, 60); private tube: ShaderMaterial; private steel: ShaderMaterial; private dust: ShaderMaterial; private beads: InstancedMesh; private specks: Points; private air: ShaderMaterial; private motes: Points; private glow: ShaderMaterial;
  private t0 = 0; private last = -1; private hit = -10; private power = 0; private decay = 3.6; private float = 0; private dirty = true; private pose!: Pose; readonly lost: Promise<void>;
  constructor(canvas: HTMLCanvasElement, pose: Pose, private small: boolean) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); this.gl.setClearColor(0, 0);
    this.lost = new Promise((ok) => canvas.addEventListener('webglcontextlost', () => ok(), { once: true }));
    const bend = { A: { value: new Vector3() }, B: { value: new Vector3() }, sag: { value: 0 }, amp: { value: 0 }, wob: { value: 0 } };
    this.tube = new ShaderMaterial({
      uniforms: { ...bend, rad: { value: 0.1 }, turns: { value: 100 }, lit: { value: 1 } },
      vertexShader: `${BEND} uniform float rad; varying float vu; varying vec2 ring; varying vec3 vn, vt, vp;
        void main() { float u = uv.y; vec3 c = curve(u); vec3 t = normalize(curve(u + .002) - curve(u - .002)); vec3 up = normalize(cross(t, vec3(0., 0., 1.))); vec3 side = cross(up, t);
          vec2 q = normalize(position.xz); vn = up * q.x + side * q.y; vt = t; ring = q; vu = u; vp = c + vn * rad; gl_Position = projectionMatrix * vec4(vp, 1.); }`,
      fragmentShader: `${LIGHT} uniform float turns, lit; varying float vu; varying vec2 ring; varying vec3 vn, vt, vp;
        float hash(float n) { return fract(sin(n * 91.17) * 43758.5); }
        void main() {
          float th = atan(ring.x, ring.y) / 6.28318; float w0 = fwidth(vu * turns) + fwidth(ring.x) * .16; float s = vu * turns + th; float id = floor(s); float x = fract(s) * 2. - 1.;
          float near = 1. - smoothstep(.16, .5, w0);
          vec3 N = normalize(vn), T = normalize(vt), v = normalize(-vp); float round_ = sqrt(max(1. - x * x * .93, .02));
          vec3 n = normalize(mix(N, N * round_ + T * x * .96, near));
          float groove = mix(.62, smoothstep(0., .5, 1. - abs(x)) * .85 + .15, near); float age = hash(id) * .5 + hash(floor(id / 7.)) * .5;
          vec3 copper = mix(vec3(.62, .25, .115), vec3(.86, .43, .235), age);
          vec3 c = studio(n, v, copper, .05 + .10 * age + .12 * (1. - near)) * groove * lit;
          float fade = smoothstep(0., .03, vu) * smoothstep(1., .97, vu);
          gl_FragColor = vec4(film(c), fade); }`,
      transparent: true,
    });
    const tube = new Mesh(new CylinderGeometry(1, 1, 1, small ? 28 : 44, small ? 120 : 220, true), this.tube); tube.frustumCulled = false; this.scene.add(tube);

    this.steel = new ShaderMaterial({
      uniforms: { ...bend, k: { value: 0 }, size: { value: 0.1 }, gather: { value: 1 } },
      vertexShader: `${BEND} uniform float k, size, gather; varying vec3 vn, vp; void main() { float go = smoothstep(0., 1., clamp(gather * 1.9 - instanceMatrix[3].x * 1.15, 0., 1.)); vec3 c = curve(mix(1.12, instanceMatrix[3].x, go)); vn = normal; vp = c + position * size * k * instanceMatrix[3].y; gl_Position = projectionMatrix * vec4(vp, 1.); }`,
      fragmentShader: `${LIGHT} varying vec3 vn, vp; void main() { gl_FragColor = vec4(film(studio(normalize(vn), normalize(-vp), vec3(.74, .37, .20), .02)), 1.); }`,
    });
    const at: [number, number][] = [[0.24, 1], [0.44, 1.35], [0.62, 0.8], [0.77, 1.15]]; this.beads = new InstancedMesh(new SphereGeometry(1, 40, 28), this.steel, at.length); at.forEach(([u, s], i) => this.beads.setMatrixAt(i, new Matrix4().makeTranslation(u, s, 0))); this.beads.frustumCulled = false; this.scene.add(this.beads);

    // Warm light on the wall behind. The grain keeps the dark steps from showing as bands.
    this.glow = new ShaderMaterial({ uniforms: { at: { value: new Vector3() }, aspect: { value: 1 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform vec3 at; uniform float aspect; varying vec2 q; float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
        void main() { vec2 d = (q - at.xy) * vec2(max(aspect, .8), 1.); float g = exp(-dot(d, d) * 1.5) * at.z; gl_FragColor = vec4(vec3(.0863, .0549, .0431) + vec3(.30, .125, .052) * g + (grain(gl_FragCoord.xy) - .5) / 255. * 1.5, 1.); }` });
    const wall = new Mesh(new PlaneGeometry(2, 2), this.glow); wall.frustumCulled = false; wall.renderOrder = -1; this.scene.add(wall);
    const m = small ? 26 : 64; const air = new BufferGeometry(); air.setAttribute('position', new BufferAttribute(new Float32Array(m * 3).map(() => Math.random()), 3));
    this.air = new ShaderMaterial({ uniforms: { t: { value: 0 }, k: { value: 0 }, px: { value: 1 }, at: this.glow.uniforms.at!, aspect: this.glow.uniforms.aspect! }, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `uniform float t, k, px, aspect; uniform vec3 at; varying float a; void main() { float z = position.z; vec2 p = fract(position.xy + vec2(t * (.004 + .006 * z), t * (.006 + .010 * z))) * 2.4 - 1.2; p.x += .03 * sin(t * .5 + z * 40.); vec2 d = (p - at.xy) * vec2(max(aspect, .8), 1.); a = k * exp(-dot(d, d) * 1.8) * (.25 + .5 * z) * (.7 + .3 * sin(t * (.4 + z) + z * 60.)); gl_Position = vec4(p, 0., 1.); gl_PointSize = px * (1.4 + 3.4 * z * z); }`,
      fragmentShader: 'varying float a; void main() { gl_FragColor = vec4(vec3(1., .76, .55) * a * smoothstep(.5, .05, length(gl_PointCoord - .5)), 1.); }' });
    this.motes = new Points(air, this.air); this.motes.frustumCulled = false; this.motes.renderOrder = 2; this.scene.add(this.motes);

    // Dust shaken off by the pluck. It falls and is gone.
    const n = small ? 36 : 80; const seed = new Float32Array(n * 3).map(() => Math.random()); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(seed, 3));
    this.dust = new ShaderMaterial({ uniforms: { ...bend, age: { value: 9 }, grip: { value: 0.5 }, px: { value: 1 }, tint: { value: new Color('#e9b48f') } }, transparent: true, depthWrite: false, blending: NormalBlending,
      vertexShader: `${BEND} uniform float age, grip, px; varying float a; void main() { float u = clamp(grip + (position.x - .5) * .7, .02, .98); vec3 c = curve(u); float d = -c.z; float t = age * (.55 + .6 * position.z); c.x += (position.y - .5) * .22 * d * t; c.y += d * ((position.z - .2) * .20 * t - .11 * t * t); a = smoothstep(2.6, .5, age) * step(0., age) * (.35 + .65 * position.y); gl_Position = projectionMatrix * vec4(c, 1.); gl_PointSize = px * (1.2 + 2.6 * position.y * position.z); }`,
      fragmentShader: `uniform vec3 tint; varying float a; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(tint, a * smoothstep(.5, .1, d)); }` });
    this.specks = new Points(g, this.dust); this.specks.frustumCulled = false; this.scene.add(this.specks); this.set(pose);
  }
  resize(w: number, h: number, dpr: number) { this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dust.uniforms.px!.value = this.air.uniforms.px!.value = dpr * 1.5; this.glow.uniforms.aspect!.value = w / h; this.set(this.pose); }
  set(p: Pose) {
    this.pose = p; const k = Math.tan((this.cam.fov * Math.PI) / 360); const put = (v: Vector3, [x, y, z]: Pose['a']) => v.set(x * k * this.cam.aspect * z, y * k * z, -z); const u = this.tube.uniforms; put(u.A!.value, p.a); put(u.B!.value, p.b);
    u.sag!.value = p.sag * k * 2; u.rad!.value = p.r; u.turns!.value = (u.A!.value as Vector3).distanceTo(u.B!.value) / (p.r * 0.36); u.lit!.value = p.light; this.steel.uniforms.k!.value = p.beads; this.steel.uniforms.size!.value = p.r * 2.6; this.beads.visible = p.beads > 0.01; (this.glow.uniforms.at!.value as Vector3).set(...p.glow); this.float = p.dust; this.air.uniforms.k!.value = p.dust; this.motes.visible = p.dust > 0.01; this.dirty = true;
  }
  /** 0..1: the beads slide in from the far end, one after the other. */
  gather(k: number) { this.steel.uniforms.gather!.value = k; this.dirty = true; }
  /** `at` 0..1 along the string; a lower `decay` rings longer. */
  pluck(power = 1, at = 0.5, decay = 3.6) { this.hit = this.now(); this.power = power; this.decay = decay; this.dust.uniforms.grip!.value = at; this.dirty = true; }
  private now() { return performance.now() / 1000 - this.t0; }
  /** Draws only when something moved. Drifting dust alone needs fewer frames. */
  frame() {
    const t = this.now(); const dt = t - this.hit; const moving = dt < 10 / this.decay; if (t === this.last) return; if (!moving && !this.dirty && (this.float < 0.01 || t - this.last < (this.small ? 0.048 : 0.03))) return; this.last = t; this.dirty = moving;
    // 90 ms pull, then a damped swing. Time based, so a slow phone sees the same movement.
    const u = this.tube.uniforms; const pull = Math.min(1, dt / 0.09); const ring = dt - 0.09; u.amp!.value = 0.05 * this.power * (ring < 0 ? pull * pull : Math.exp(-ring * this.decay)); u.wob!.value = ring < 0 ? 0 : ring * 34; this.dust.uniforms.age!.value = ring > 0 ? ring : 9; this.specks.visible = ring > 0 && ring < 2.6;
    this.air.uniforms.t!.value = t;
    this.gl.render(this.scene, this.cam);
  }
  dispose() { this.scene.traverse((o) => { if (o instanceof Mesh || o instanceof Points) o.geometry.dispose(); }); this.tube.dispose(); this.steel.dispose(); this.dust.dispose(); this.air.dispose(); this.glow.dispose(); this.gl.dispose(); }
}
