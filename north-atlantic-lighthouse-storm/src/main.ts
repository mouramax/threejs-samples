import * as THREE from 'three/webgpu';
import { columns, headland, topAt } from './rock';
import { lighthouse } from './tower';
import { landTexture } from './land';
import { SUN, skyTexture } from './sky';
import { DIR, CELERITY, Sea, type Strike } from './waves';
import { ocean, uCrest, uSwell } from './sea';
import { SLOTS, burstA, burstB, spray, uBreak, uGust, uNow, uPrev } from './spray';
import { weather } from './weather';
import { uDrain, uSplash, uTime } from './shade';
import { noise3 } from './rng';

const DT = 1 / 30;
const q = new URLSearchParams(location.search);
const capture = q.has('capture');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const msg = document.getElementById('msg')!;
const TIERS = { ultra: 2 ** 21, high: 2 ** 20, medium: 2 ** 19, low: 2 ** 17 } as const;
type Tier = keyof typeof TIERS;

/** where each kind of strike lands: tower base, outer cliffs, cove */
const SITES = [
  { x: 8.8, z: -2, width: 11, power: 1.02 },
  { x: -46, z: 9, width: 22, power: 0.82 },
  { x: -21, z: 6, width: 11, power: 0.74 },
] as const;

interface Viewpoint { pos: [number, number, number]; look: [number, number, number]; fov: number }
const VIEWS: Record<string, Viewpoint> = {
  tower: { pos: [20, 15, 34], look: [0, 14, 0], fov: 42 },
  contact: { pos: [17, 8, 17], look: [1, 6, 0], fov: 40 },
  runoff: { pos: [-9, 17, 33], look: [-24, 8, 8], fov: 34 },
  gallery: { pos: [9, 30, 19], look: [0, 28, 0], fov: 38 },
  outline: { pos: [30, 10, 95], look: [-20, 14, 0], fov: 46 },
};

async function start(): Promise<void> {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  if (!navigator.gpu) { msg.textContent = 'This scene needs WebGPU, which this browser does not offer.'; return; }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) { msg.textContent = 'WebGPU is present but no graphics adapter is available.'; return; }
  const info = adapter.info;
  const software = /swiftshader|llvmpipe|software/i.test(`${info.vendor} ${info.architecture} ${info.description}`);
  const asked = q.get('q') as Tier | null;
  const tier: Tier = asked && asked in TIERS ? asked : software ? 'low' : 'high';
  const COUNT = TIERS[tier];

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  await renderer.init();
  (renderer.backend as unknown as { device: GPUDevice }).device.lost.then((l) => console.error('device lost', l.reason, l.message));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const sky = skyTexture();
  scene.background = sky;
  scene.environment = sky;
  scene.environmentIntensity = 1.5;
  scene.fog = new THREE.FogExp2(new THREE.Color(0.2, 0.25, 0.3), 0.0021);

  const cols = columns();
  const land = landTexture(topAt(cols));
  const rocks = headland(cols);
  const tower = lighthouse();
  const water = ocean(land);
  const sp = spray(COUNT, land);
  scene.add(rocks, tower, water, sp.sprite, weather());

  const sun = new THREE.DirectionalLight(0xffb47a, 6.4);
  sun.position.copy(SUN).multiplyScalar(150);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -75; sc.right = 75; sc.top = 45; sc.bottom = -45; sc.far = 320;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12;
  scene.add(sun, new THREE.HemisphereLight(0x84a4cc, 0x1a2326, 0.8));

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 6000);
  let ratioCap = 1.5;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, capture ? 2 : ratioCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  const sea = new Sea();
  let step = 0;
  let view = 'hero';
  const target = new THREE.Vector3();

  const setState = (t: number) => {
    uTime.value = t;
    const near = sea.around(t);
    for (let i = 0; i < 4; i++) {
      const c = near[i];
      const v = uCrest[i]!;
      if (!c) { v.set(1e4, 0, 0, 0); continue; }
      const s = SITES[c.site]!;
      const rel = t - c.time;
      const qHit = s.x * DIR.x + s.z * DIR.z;
      const build = Math.min(1, Math.max(0, (rel + 14) / 9));
      const spent = rel > 0 ? Math.exp(-rel * 1.3) : 1;
      v.set(qHit + CELERITY * rel, 5.6 * c.strength * build * spent, c.id * 7.31, 0);
    }
    let drain = 0, splash = 0;
    const past = sea.past(t, 6);
    for (const c of past) {
      const a = t - c.time, k = c.strength * (c.site === 0 ? 1 : 0.55);
      drain = Math.max(drain, k * Math.min(1, Math.max(0, (a - 0.7) / 1.2)) * Math.exp(-Math.max(0, a - 2) / 6));
      splash = Math.max(splash, k * Math.min(1, a / 1.2) * Math.exp(-a / 4));
    }
    uDrain.value = Math.min(1, drain * 1.3);
    uSplash.value = splash;
    let energy = 0, breakout = 0;
    for (const c of [...past, ...near]) {
      energy = Math.max(energy, Math.exp(-(((t - c.time) / 6) ** 2)));
      if (c.site === 0 && c.strength === 1) breakout = Math.max(breakout, Math.exp(-(((t - c.time - 1.5) / 3) ** 2)));
    }
    uSwell.value = 0.82 + 0.18 * energy;
    // the cloud gap opens as the biggest wave of a set strikes: the spray is lit from behind
    uBreak.value = breakout;
    uGust.value = 0.7 + noise3(t * 0.23, 5, 0) * 0.7;
    for (const c of [...past, ...near]) {
      const slot = c.id % SLOTS, s = SITES[c.site]!;
      if (c.time > t + 0.5) continue;
      burstA[slot]!.set(s.x, c.site === 0 ? 3.2 : 1.2, s.z, c.time);
      burstB[slot]!.set(0, s.width, c.strength * s.power, c.id + 1);
    }
  };

  const jolt = (t: number) => {
    let j = 0;
    for (const c of sea.past(t, 3)) {
      const a = t - c.time - 0.45;
      if (a > 0 && a < 2.5) j += c.strength * (c.site === 0 ? 1 : 0.4) * Math.exp(-a * 3.2) * Math.sin(a * 24);
    }
    return j;
  };

  const placeCamera = (t: number) => {
    sun.intensity = 6.4 * (1 + 0.45 * uBreak.value);
    const fixed = VIEWS[view];
    if (fixed) {
      camera.fov = fixed.fov;
      camera.position.set(...fixed.pos);
      camera.lookAt(target.set(...fixed.look));
    } else {
      const az = 0.2 + 0.26 * Math.sin((t * Math.PI * 2) / 173 - 0.3) + 0.05 * Math.sin((t * Math.PI * 2) / 61.7);
      const dist = 73 + 5 * Math.sin(t / 23.3);
      const gust = noise3(t * 0.41, 0, 9) - 0.5, gust2 = noise3(t * 0.67, 8, 2) - 0.5;
      const wide = Math.max(1, 1.55 / camera.aspect);
      camera.fov = 42;
      camera.position.set(
        Math.sin(az) * dist * wide + gust * 1.1 + 0.25 * Math.sin((t * Math.PI * 2) / 7.3),
        14.5 + 2 * Math.sin(t / 31) + 0.35 * Math.sin((t * Math.PI * 2) / 4.7) + gust2 * 0.9,
        Math.cos(az) * dist * wide,
      );
      camera.lookAt(target.set(-8 + gust * 0.5, 16, 0));
      const j = jolt(t);
      camera.rotateZ(0.011 * Math.sin((t * Math.PI * 2) / 5.9) + 0.03 * gust2 + 0.012 * j);
      camera.rotateX(0.005 * Math.sin((t * Math.PI * 2) / 3.37) + 0.012 * gust + 0.006 * j);
    }
    camera.updateProjectionMatrix();
  };

  const advance = (simulate: boolean) => {
    step++;
    const t = step * DT;
    uPrev.value = (step - 1) * DT;
    uNow.value = t;
    setState(t);
    if (simulate) renderer.compute(sp.update);
  };

  const state = {
    ready: false, frame: 0, backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
    gpu: `${info.vendor} ${info.architecture}`.trim(), software, tier, particles: COUNT, frameMs: 0, simTime: 0, phase: 'lull' as string,
    camera: { x: 0, y: 0, z: 0, view: 'hero' },
    get strikes(): Strike[] { sea.around(state.simTime); return sea.crests.slice(0, 16); },
    async render() {
      const t = step * DT;
      placeCamera(t);
      renderer.render(scene, camera);
      state.frame++; state.simTime = t; state.phase = sea.phase(t);
      Object.assign(state.camera, { x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2), view });
    },
    /** run the simulation forward (or restart) to time t without drawing */
    async seek(t: number) {
      const end = Math.round(t / DT);
      if (end < step) { step = 0; renderer.compute(sp.init); }
      const from = end - Math.round(9 / DT);
      while (step < end) {
        advance(step >= from);
        if (step % 20 === 0) await (renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone();
      }
      await state.render();
    },
    /** resolves once the GPU has finished all submitted work, for honest timing */
    gpuDone: () => (renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone(),
    async setView(name: string) { view = name; await state.render(); },
  };
  (window as unknown as { __scene: typeof state }).__scene = state;

  renderer.compute(sp.init);
  const firstBig = sea.past(60, 20).find((c) => c.site === 0 && c.strength === 1)!;

  if (capture || reduced) {
    await state.seek(reduced ? firstBig.time + 1.7 : Number(q.get('t') ?? 1));
    state.ready = true;
    msg.textContent = capture ? '' : 'Still frame: reduced motion is on';
    addEventListener('resize', () => { resize(); void state.render(); });
    return;
  }

  let last = performance.now(), acc = 0, avg = 16, slow = 0, label = 0;
  const loop = () => {
    const now = performance.now();
    const ms = now - last;
    last = now;
    avg += (Math.min(ms, 200) - avg) * 0.05;
    acc = Math.min(acc + ms / 1000, DT * 4);
    while (acc >= DT) { advance(true); acc -= DT; }
    void state.render();
    state.frameMs = +avg.toFixed(1);
    // shed particles before frame rate
    slow = avg > 19 ? slow + 1 : 0;
    // degrade in order: resolution first, then the number of drops drawn
    if (slow > 90) {
      if (ratioCap > 0.75) { ratioCap -= 0.25; resize(); }
      else if (sp.sprite.count > TIERS.low) { sp.sprite.count >>= 1; state.particles = sp.sprite.count; }
      slow = 0;
    }
    if (++label % 30 === 0) msg.textContent = `North Atlantic · ${state.phase} · ${(state.particles / 1e6).toFixed(2)} M drops · ${Math.round(1000 / avg)} fps`;
  };
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    renderer.setAnimationLoop(document.hidden ? null : loop);
  });
  addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    });
    sky.dispose(); land.dispose(); renderer.dispose();
  });
  renderer.setAnimationLoop(loop);
  state.ready = true;
}

start().catch((e: unknown) => {
  console.error(e);
  msg.textContent = 'The scene failed to start: ' + (e instanceof Error ? e.message : String(e));
});
