import * as THREE from 'three/webgpu';
import { pass, mrt, normalView, screenUV, sample, packNormalToRGB, unpackRGBToNormal, builtinAOContext, renderOutput, float, smoothstep, vec2, vec4, uv, instancedBufferAttribute } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setAniso, mulberry32, paint, canvas, tex, normalFromHeight, noise, fbm, clamp, lerp, smooth, mix3, contactDecal, shadowed, rest } from './util.js';
import { createViolin, violinTextures, outline, halfW, archTop, L } from './violin.js';
import * as P from './props.js';

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has('webgl') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
await renderer.init();
setAniso(renderer.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a0f08);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.05, 12);
const std = P.std;

// ---------- environment: a warm room with one bright window ----------
{
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.11, 0.065, 0.04), side: THREE.BackSide })));
  const panel = (w, h, col, k, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p);
  };
  panel(2.4, 2.4, 0xffd9a6, 7, -3.8, 1.6, -0.4);
  panel(0.12, 2.4, 0x1a0f08, 1, -3.7, 1.6, -0.4);
  panel(3, 1.2, 0xffe8cc, 1.6, 0.5, 2.9, 1);
  panel(1.2, 2, 0x8ea6c8, 0.9, 3.6, 0.8, 2.4);
  panel(6, 2, 0x5a3416, 1, 0, -2.8, 0);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.02, 0.1, 30).texture;
  scene.environmentIntensity = 0.75;
  pm.dispose();
}

// ---------- bench ----------
const BW = 1.6, BD = 0.66;
const cloth = { cx: -0.02, cz: 0.0, w: 0.68, d: 0.39, yaw: -0.33 };
function bench() {
  const g = new THREE.Group();
  const W = 2048, H = 848;
  const [alb] = paint(W, H, (u, v) => {
    const plank = Math.floor(v * 4), pu = u + plank * 0.37, pv = v * 4 - plank;
    const warp = fbm(pu * 4, pv * 2 + plank * 9, 13) * 2.6 + fbm(pu * 14, pv * 6, 14) * 0.5;
    const ring = Math.pow(Math.abs(Math.sin((pv * 7 + warp * 2.4 + plank * 1.7) * Math.PI)), 9);
    const pore = smooth(0.6, 0.92, noise(pu * 420, pv * 130, 15));
    const tone = fbm(pu * 6, v * 9, 16);
    let c = mix3([148, 102, 64], [92, 58, 36], clamp(ring * 0.6 + pore * 0.45 + (tone - 0.5), 0, 1));
    const k = (0.9 + 0.14 * ((plank * 7919) % 5) / 4) * (1 - 0.55 * smooth(0.012, 0.0, Math.min(pv, 1 - pv)))
      * (1 - 0.35 * smooth(0.55, 0.85, fbm(u * 9, v * 5, 17)));
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  const [hgt, hg] = paint(1024, 424, (u, v) => {
    const pv = (v * 4) % 1, p = noise(u * 500, v * 420, 15);
    const h = 170 - smooth(0.6, 0.92, p) * 30 - 90 * smooth(0.02, 0, Math.min(pv, 1 - pv));
    return [h, h, h];
  });
  const rnd = mulberry32(99);
  const ag = alb.getContext('2d');
  for (let i = 0; i < 260; i++) { // tool scratches
    const x = rnd() * 1024, y = rnd() * 424, a = (rnd() - 0.5) * 1.4, l = 8 + rnd() * 70;
    hg.strokeStyle = `rgba(60,60,60,${0.2 + rnd() * 0.5})`; hg.lineWidth = 1;
    hg.beginPath(); hg.moveTo(x, y); hg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); hg.stroke();
    ag.strokeStyle = rnd() > 0.5 ? 'rgba(230,180,120,0.16)' : 'rgba(30,12,4,0.3)'; ag.lineWidth = 1.4;
    ag.beginPath(); ag.moveTo(x * 2, y * 2); ag.lineTo((x + Math.cos(a) * l) * 2, (y + Math.sin(a) * l) * 2); ag.stroke();
  }
  // baked contact under the cloth edge
  ag.save(); ag.translate((cloth.cx / BW + 0.5) * W, (cloth.cz / BD + 0.5) * H); ag.rotate(-cloth.yaw);
  ag.filter = 'blur(14px)'; ag.fillStyle = 'rgba(15,6,2,0.6)';
  ag.fillRect(-cloth.w / 2 / BW * W - 6, -cloth.d / 2 / BD * H - 6, cloth.w / BW * W + 12, cloth.d / BD * H + 12); ag.restore();
  const map = tex(alb, { srgb: true });
  const topMat = std({ map, normalMap: tex(normalFromHeight(hgt, 2.4)), roughness: 0.5, envMapIntensity: 0.6 });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.012, BD - 0.012), topMat);
  top.rotation.x = -Math.PI / 2; g.add(top);
  const sideMat = std({ map: P.woodTexture(1024, 128, [122, 72, 40], [72, 40, 22], 23, 9), roughness: 0.55 });
  P.mesh(g, P.box(BW, 0.07, BD, 0.008), sideMat, 0, -0.0355);
  for (const x of [-0.68, 0.68]) P.mesh(g, P.box(0.09, 0.8, 0.09, 0.01), sideMat, x, -0.47, BD / 2 - 0.09);
  return g;
}

// ---------- violin placement (needed by the cloth) ----------
const violinPose = { x: -0.055, z: 0.018, yaw: -1.16 };
const toViolin = (wx, wz) => { // world xz -> violin local xy
  const dx = wx - violinPose.x, dz = wz - violinPose.z, c = Math.cos(violinPose.yaw), s = Math.sin(violinPose.yaw);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return [lx, -lz];
};
function bodyDist(wx, wz) { // ~ distance outside the violin body outline, metres
  const [x, y] = toViolin(wx, wz);
  const yy = clamp(y, -L + 0.004, L - 0.004);
  return Math.hypot(Math.max(Math.abs(x) - halfW(yy), 0), y - yy);
}

const CLOTH_T = 0.0045;
// world xz of the point under the neck at violin-local y = 0.255
const cradleAt = [violinPose.x - 0.255 * Math.sin(violinPose.yaw), violinPose.z - 0.255 * Math.cos(violinPose.yaw)];
function clothHeight(wx, wz, lx, lz) {
  const d = bodyDist(wx, wz);
  const open = smooth(0.0, 0.09, d);
  const ridge = (a, b, s) => Math.pow(1 - Math.abs(fbm(a, b, s, 3) * 2 - 1), 4);
  let h = CLOTH_T + open * (0.011 * ridge(lx * 7 + lz * 3, lz * 9, 41) + 0.0035 * ridge(lx * 17, lz * 14 - lx * 8, 42));
  h += 0.004 * Math.exp(-(((d - 0.022) / 0.014) ** 2)) * fbm(lx * 30, lz * 30, 43); // bunched at the body
  h += 0.0015 * fbm(lx * 40, lz * 40, 44);
  const edge = Math.min(cloth.w / 2 - Math.abs(lx), cloth.d / 2 - Math.abs(lz));
  // the cloth is padded up to meet the arched back, so the instrument is carried, not hovering
  const [vx, vy] = toViolin(wx, wz);
  const yy = clamp(vy, -L + 0.004, L - 0.004), ww = halfW(yy);
  const back = CLOTH_T + 0.0133 - 0.0005 - 0.95 * archTop(clamp(vx, -ww, ww), yy) - 0.0007;
  h = d <= 0.0005 ? back : lerp(back, h, smooth(0.0005, 0.032, d));
  // pressed flat where the neck cradle stands
  const pad = Math.hypot(wx - cradleAt[0], wz - cradleAt[1]);
  h = lerp(CLOTH_T * 0.6, h, smooth(0.05, 0.085, pad));
  return lerp(0.0022, h, smooth(0, 0.035, edge));
}
function clothMesh() {
  const nx = 420, nz = 260, geo = new THREE.PlaneGeometry(cloth.w, cloth.d, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  const c = Math.cos(cloth.yaw), s = Math.sin(cloth.yaw);
  for (let i = 0; i < p.count; i++) {
    let lx = p.getX(i), lz = p.getZ(i);
    // irregular hem
    lx *= 1 + 0.035 * (fbm(lz * 14, 1, 45) - 0.5) * 2; lz *= 1 + 0.06 * (fbm(lx * 9, 2, 46) - 0.5) * 2;
    const wx = cloth.cx + lx * c + lz * s, wz = cloth.cz - lx * s + lz * c;
    const h = clothHeight(wx, wz, p.getX(i), p.getZ(i));
    p.setXYZ(i, wx, h, wz);
    const d = bodyDist(wx, wz);
    const k = lerp(0.28, 1, smooth(-0.002, 0.045, d)) * (0.8 + 0.2 * smooth(0.002, 0.02, h));
    col.set([k, k, k], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const [weave] = paint(256, 256, (u, v) => {
    const a = Math.sin(u * Math.PI * 2 * 40) * (noise(u * 40, v * 5, 1) * 0.6 + 0.7), b = Math.sin(v * Math.PI * 2 * 40) * (noise(u * 5, v * 40, 2) * 0.6 + 0.7);
    const h = 128 + 45 * ((Math.floor(u * 80) + Math.floor(v * 80)) % 2 ? a : b) + 30 * (noise(u * 80, v * 80, 3) - 0.5);
    return [h, h, h];
  });
  const [alb] = paint(1024, 576, (u, v) => {
    const slub = noise(u * 300, v * 9, 5) * 0.5 + noise(u * 8, v * 220, 6) * 0.5;
    const k = 0.8 + 0.3 * slub + 0.2 * (fbm(u * 6, v * 4, 7) - 0.5);
    const hem = Math.min(u, 1 - u) * cloth.w, hem2 = Math.min(v, 1 - v) * cloth.d;
    const stitch = Math.abs(Math.min(hem, hem2) - 0.014) < 0.0011 && Math.sin((hem < hem2 ? v * cloth.d : u * cloth.w) * 800) > -0.2;
    return stitch ? [168, 150, 118] : [52 * k, 72 * k, 76 * k];
  });
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex(alb, { srgb: true }), normalMap: tex(normalFromHeight(weave, 1.6, true), { repeat: [9, 5] }), normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.93, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x6f8a8c), vertexColors: true, side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

// ---------- room: back wall with baked light pool, window wall ----------
const WIN = { y0: 0.10, y1: 0.98, z0: -0.30, z1: 0.42, x: -0.98 };
function room() {
  const g = new THREE.Group();
  const [plaster] = paint(1024, 640, (u, v) => {
    const k = 0.86 + 0.28 * (fbm(u * 9, v * 6, 71, 5) - 0.5) + 0.08 * (noise(u * 300, v * 200, 72) - 0.5);
    return [168 * k, 136 * k, 104 * k];
  });
  // baked pool: the window's light thrown on the wall, with its bars
  const [pool] = paint(512, 320, (u, v) => {
    const x = u * 2.6 - 1.2, y = v * 1.6 - 0.45;
    const sx = x + y * 0.55; // slant
    const win = smooth(-0.62, -0.52, sx) * smooth(0.08, -0.02, sx) * smooth(0.06, 0.12, y) * smooth(0.82, 0.70, y);
    const bars = 1 - 0.8 * Math.max(smooth(0.035, 0.012, Math.abs(sx + 0.27)), smooth(0.035, 0.012, Math.abs(y - 0.44)));
    const glow = Math.exp(-(((x + 0.5) / 0.8) ** 2 + ((y - 0.25) / 0.55) ** 2));
    const k = clamp(win * bars * 0.85 + glow * 0.22, 0, 1);
    return [255 * k, 182 * k, 104 * k];
  });
  const wallTex = tex(plaster, { srgb: true });
  const wallMat = std({ map: wallTex, roughness: 0.95, envMapIntensity: 0.25 });
  wallMat.lightMap = tex(pool, { srgb: true }); wallMat.lightMap.channel = 0; wallMat.lightMapIntensity = 3.2;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), wallMat);
  wall.position.set(0.1, 0.35, -0.47); wall.receiveShadow = true; g.add(wall);

  const wood = std({ map: P.woodTexture(256, 512, [92, 55, 32], [52, 28, 16], 73, 8), roughness: 0.6 });
  const side = std({ map: wallTex, roughness: 0.95, envMapIntensity: 0.3 });
  const slab = (h, d, y, z) => { const m = P.mesh(g, new THREE.BoxGeometry(0.06, h, d), side, WIN.x - 0.02, y, z); m.castShadow = true; m.receiveShadow = true; };
  slab(2.0, 0.6, 0.5, WIN.z0 - 0.3); slab(2.0, 1.1, 0.5, WIN.z1 + 0.55);
  slab(WIN.y0 + 0.5, WIN.z1 - WIN.z0, (WIN.y0 - 0.5) / 2, (WIN.z0 + WIN.z1) / 2);
  slab(0.6, WIN.z1 - WIN.z0, WIN.y1 + 0.3, (WIN.z0 + WIN.z1) / 2);
  const bar = (h, d, y, z) => { const m = P.mesh(g, P.box(0.035, h, d, 0.005), wood, WIN.x, y, z); m.castShadow = true; };
  const zm = (WIN.z0 + WIN.z1) / 2, ym = (WIN.y0 + WIN.y1) / 2;
  bar(0.03, WIN.z1 - WIN.z0, WIN.y0, zm); bar(0.03, WIN.z1 - WIN.z0, WIN.y1, zm);
  bar(WIN.y1 - WIN.y0, 0.03, ym, WIN.z0); bar(WIN.y1 - WIN.y0, 0.03, ym, WIN.z1);
  bar(WIN.y1 - WIN.y0, 0.016, ym, -0.07); bar(0.016, WIN.z1 - WIN.z0, 0.36, zm); bar(0.016, WIN.z1 - WIN.z0, 0.70, zm);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc98a).multiplyScalar(2.2) }));
  sky.rotation.y = Math.PI / 2; sky.position.set(WIN.x - 0.2, 0.55, zm); g.add(sky);
  return g;
}

// ---------- wall furniture ----------
function shelfAndWall(m) {
  const g = new THREE.Group();
  const shelfMat = std({ map: P.woodTexture(1024, 128, [134, 82, 46], [80, 44, 24], 75, 8), roughness: 0.55 });
  P.mesh(g, P.box(0.62, 0.022, 0.11, 0.005), shelfMat, 0.34, 0.235, -0.415);
  for (const x of [0.08, 0.60]) P.mesh(g, P.box(0.018, 0.07, 0.08, 0.004), shelfMat, x, 0.19, -0.43);
  [[0.14, 0.036, 0.09, 0x7a2a05, 0.6], [0.235, 0.028, 0.12, 0xb06a10, 0.75], [0.31, 0.034, 0.07, 0x3a1204, 0.5], [0.56, 0.04, 0.085, 0x9a4a08, 0.4]].forEach(([x, r, h, liquid, fill], i) => {
    const j = P.jar(m, { r, h, liquid, fill, seed: i + 2 }); j.position.set(x, 0.246, -0.415); j.rotation.y = (i - 1.5) * 0.25; g.add(j);
    const d = contactDecal(r * 3, r * 3, 0.7); d.position.set(x, 0.2463, -0.415); g.add(d);
  });
  // violin mould template hanging on two pegs
  const s = new THREE.Shape(outline(0.008).filter((_, i) => i % 3 === 0));
  for (const [y, r] of [[0.09, 0.022], [-0.085, 0.03], [0.0, 0.012]]) { const h = new THREE.Path(); h.absarc(0, y, r, 0, Math.PI * 2, true); s.holes.push(h); }
  const mould = P.mesh(g, new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 3 }),
    std({ map: m.beech.map.clone(), roughness: 0.6 }), -0.19, 0.29, -0.462);
  mould.material.map.repeat.set(4, 4); mould.rotation.z = 0.04;
  P.mesh(g, new THREE.CylinderGeometry(0.007, 0.007, 0.04, 16), m.rosewood, -0.19, 0.381, -0.45).rotation.x = Math.PI / 2;
  // rail with clamps and gouges
  P.mesh(g, P.box(0.5, 0.032, 0.022, 0.005), shelfMat, 0.45, 0.535, -0.458);
  for (let i = 0; i < 3; i++) { const c = P.wallClamp(m); c.position.set(0.26 + i * 0.13, 0.45, -0.438); c.rotation.z = 0.03 * (i - 1); g.add(c); }
  return g;
}

const M = P.toolMaterials();
const world = new THREE.Group(); scene.add(world);
const add = (o, x, y, z, yaw = 0) => { o.position.set(x, y, z); o.rotation.y = yaw; world.add(o); return o; };
world.add(shadowed(bench()));
world.add(room());
world.add(shadowed(shelfAndWall(M)));
const cl = clothMesh(); cl.castShadow = cl.receiveShadow = true; world.add(cl);

// violin, lying on its back
const violin = new THREE.Group();
const body = createViolin(violinTextures());
body.rotation.x = -Math.PI / 2;
violin.add(body);
shadowed(violin);
add(violin, violinPose.x, CLOTH_T + 0.0133, violinPose.z, violinPose.yaw);
violin.updateMatrixWorld(true);

// cradle under the neck
const vw = (x, y, z) => violin.localToWorld(new THREE.Vector3(x, z, -y));
{
  const under = vw(0, 0.255, 0.028);
  const c = P.neckCradle(M, under.y - CLOTH_T + 0.006);
  shadowed(c); add(c, under.x, CLOTH_T - 0.001, under.z, violinPose.yaw + Math.PI / 2);
  const d = contactDecal(0.11, 0.14, 0.75); add(d, under.x, CLOTH_T + 0.014, under.z, 0); d.rotation.set(-Math.PI / 2, 0, violinPose.yaw + Math.PI / 2);
  d.position.y = CLOTH_T + 0.004;
}

// place a tool on the bench with its baked contact blob
function place(o, x, z, yaw, dw, dd, str = 0.6, ox = 0, roll = 0) {
  const holder = new THREE.Group(); holder.add(o); o.rotation.x = roll;
  shadowed(o); rest(o, 0.0002);
  const d = contactDecal(dw, dd, str, false); d.position.set(ox, 0.0005, 0); holder.add(d);
  add(holder, x, 0, z, yaw);
  return holder;
}
place(P.bigPlane(M), -0.50, 0.11, 1.05, 0.23, 0.085, 0.75);
place(P.gouge(M, M.boxwood, 0.07, 0.0045), 0.30, 0.262, 0.16, 0.20, 0.028, 0.55, 0.09);
place(P.gouge(M, M.rosewood, 0.06, 0.0035), 0.315, 0.298, 0.05, 0.19, 0.028, 0.55, 0.09);
place(P.gouge(M, M.beech, 0.085, 0.0058), 0.50, 0.19, 1.02, 0.21, 0.028, 0.55, 0.09);
place(P.knife(M), -0.28, 0.272, -0.25, 0.19, 0.032, 0.55, 0.03);
place(P.thumbPlane(M), -0.385, 0.185, 0.5, 0.068, 0.04, 0.75);
place(P.calipers(M), 0.50, -0.015, -0.55, 0.09, 0.13, 0.25);
place(P.rosinAndPencil(M), 0.10, 0.29, 0, 0.07, 0.07, 0.75);
place(P.pencil(M), -0.085, 0.295, 0.1, 0.19, 0.016, 0.55);
place(P.rosette(), 0.40, 0.11, 0.3, 0.135, 0.135, 0.8);
place(P.stringCoil(M), -0.45, -0.17, 0, 0.095, 0.095, 0.3);
place(P.jar(M, { r: 0.045, h: 0.11, liquid: 0x8a3406, fill: 0.55, seed: 0 }), 0.52, -0.205, -0.4, 0.13, 0.13, 0.8);
place(P.jar(M, { r: 0.033, h: 0.072, liquid: 0x2c0d02, fill: 0.4, seed: 1 }), 0.615, -0.09, -0.7, 0.095, 0.095, 0.8);
place(P.jar(M, { r: 0.036, h: 0.09, fill: 0, lid: false, label: false, brushes: 5, seed: 7 }), -0.585, -0.215, 0, 0.11, 0.11, 0.8);

// shavings: drifts by the plane and tools, a few strays
{
  const rnd = mulberry32(2024);
  const clusters = [[-0.50, 0.215, 0.07, 28], [-0.36, 0.29, 0.07, 9], [0.54, 0.295, 0.03, 7], [0.56, 0.085, 0.04, 8], [-0.53, -0.04, 0.05, 6]];
  for (const [cx, cz, r, n] of clusters) for (let i = 0; i < n; i++) {
    const s = P.shaving(M.pale, rnd); const holder = new THREE.Group(); holder.add(s);
    s.rotation.set((rnd() - 0.5) * 1.3, rnd() * 6.3, rnd() * 6.3);
    s.castShadow = s.receiveShadow = true; rest(s, 0);
    const a = rnd() * 6.3, rr = Math.sqrt(rnd()) * r;
    const x = cx + Math.cos(a) * rr, z = clamp(cz + Math.sin(a) * rr, -0.3, 0.31);
    const d = contactDecal(0.032, 0.032, 0.45); d.position.y = 0.0004; holder.add(d);
    add(holder, x, 0, z);
  }
}

// ---------- light ----------
const sun = new THREE.DirectionalLight(0xffc284, 4.6);
sun.position.set(-2.0, 1.15, 0.26); sun.target.position.set(0, 0.03, 0); scene.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -0.95, right: 0.95, top: 0.75, bottom: -0.75, near: 0.6, far: 3.8 });
sun.shadow.bias = -0.00005; sun.shadow.normalBias = 0.0028; sun.shadow.radius = 1.3;
scene.add(new THREE.HemisphereLight(0x9fb0d0, 0x6a3c1c, 0.35));

// ---------- dust motes in the sunbeam ----------
const MOTES = 130;
const moteAttr = new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 3), 3);
const moteBase = new Float32Array(MOTES * 4);
{
  const rnd = mulberry32(7);
  for (let i = 0; i < MOTES; i++) {
    const t = rnd(); moteBase.set([lerp(-0.85, 0.05, t) + (rnd() - 0.5) * 0.1, lerp(0.55, 0.07, t) + (rnd() - 0.5) * 0.28, -0.25 + rnd() * 0.45, rnd() * 6.28], i * 4);
  }
}
function moveMotes(t) {
  for (let i = 0; i < MOTES; i++) {
    const k = i * 4, ph = moteBase[k + 3];
    moteAttr.array[i * 3] = moteBase[k] + 0.012 * Math.sin(t * 0.17 + ph);
    moteAttr.array[i * 3 + 1] = moteBase[k + 1] + 0.010 * Math.sin(t * 0.23 + ph * 2);
    moteAttr.array[i * 3 + 2] = moteBase[k + 2] + 0.012 * Math.cos(t * 0.13 + ph);
  }
  moteAttr.needsUpdate = true;
}
moveMotes(0);
const moteMat = new THREE.PointsNodeMaterial({ color: 0xffd9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false });
moteMat.positionNode = instancedBufferAttribute(moteAttr);
moteMat.sizeNode = float(1.5 * Math.min(devicePixelRatio, 2));
moteMat.opacityNode = smoothstep(0.5, 0.15, uv().distance(vec2(0.5))).mul(0.2);
const motes = new THREE.Sprite(moteMat); motes.count = MOTES; motes.frustumCulled = false;
scene.add(motes);

// ---------- post: GTAO fed into ambient light, MSAA 4x beauty ----------
const pipeline = new THREE.RenderPipeline(renderer);
motes.layers.set(1);
const prePass = pass(scene, camera, { samples: 0 });
prePass.transparent = false;
prePass.setMRT(mrt({ output: packNormalToRGB(normalView) }));
const preNormal = sample((uv) => unpackRGBToNormal(prePass.getTextureNode().sample(uv)));
const aoPass = ao(prePass.getTextureNode('depth'), preNormal, camera);
aoPass.radius.value = 0.035; aoPass.thickness.value = 0.03; aoPass.distanceExponent.value = 1; aoPass.scale.value = 1.6; aoPass.samples.value = 24;
const camAll = camera; camAll.layers.enable(1);
const scenePass = pass(scene, camera, { samples: 4 });
scenePass.contextNode = builtinAOContext(aoPass.getTextureNode().sample(screenUV).r);
const colour = scenePass.getTextureNode();
const vig = float(1).sub(smoothstep(0.35, 0.95, screenUV.distance(vec2(0.5))).mul(0.45));
pipeline.outputColorTransform = false;
pipeline.outputNode = renderOutput(vec4(colour.rgb.mul(vig), 1));
if (params.has('aoonly')) pipeline.outputNode = vec4(aoPass.getTextureNode().sample(screenUV).rrr, 1);

// ---------- camera, controls, loop ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.18; controls.maxDistance = 2.0;
controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.38;
controls.minAzimuthAngle = -0.8; controls.maxAzimuthAngle = 0.75;
const VIEWS = {
  hero: { t: [0.0, 0.095, -0.03], az: 0.03, el: 0.56, dist: 1.27, fit: 0.56 },
  body: { t: [-0.07, 0.07, 0.06], az: -0.15, el: 0.80, dist: 0.52 },
  scroll: { t: null, local: [0, 0.37, 0.04], az: 0.35, el: 0.55, dist: 0.27 },
  edge: { t: null, local: [0.08, -0.09, 0.02], az: 0.0, el: 0.32, dist: 0.30 },
  rosette: { t: [0.40, 0.012, 0.11], az: -0.2, el: 0.75, dist: 0.32 },
  tools: { t: [-0.43, 0.02, 0.18], az: 0.25, el: 0.55, dist: 0.50 },
  jars: { t: [0.45, 0.12, -0.3], az: -0.1, el: 0.25, dist: 0.80 },
};
function goTo(name) {
  const v = VIEWS[name];
  const t = v.t ? new THREE.Vector3(...v.t) : vw(...v.local);
  let dist = v.dist, az = v.az, el = v.el;
  if (v.fit && camera.aspect < 0.9) { // portrait: look along the instrument so it fills the tall frame
    az = -0.74; el = 0.85; t.set(0.035, 0.04, 0.0);
    const hh = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    dist = 0.235 / Math.tan(hh);
  } else if (v.fit) {
    const vh = THREE.MathUtils.degToRad(camera.fov) / 2, hh = Math.atan(Math.tan(vh) * camera.aspect);
    dist = Math.max(v.dist, v.fit / Math.tan(hh));
  }
  controls.maxDistance = Math.max(2, dist);
  camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(t);
  controls.target.copy(t); controls.update();
}
let view = 'hero';
function resize() {
  if (!innerWidth || !innerHeight) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  goTo(view);
}
addEventListener('resize', resize);
resize();

const still = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0;
function tick(ms) {
  controls.update();
  if (!still.matches) moveMotes(ms * 0.001);
  pipeline.render();
  frame++;
  if (frame === 2) document.body.classList.add('ready');
}
renderer.setAnimationLoop(tick);
document.addEventListener('visibilitychange', () => renderer.setAnimationLoop(document.hidden ? null : tick));
addEventListener('keydown', (e) => { const k = Object.keys(VIEWS)[+e.key - 1]; if (k) { view = k; goTo(k); } });
globalThis.__scene = {
  goTo: (n) => { view = n; goTo(n); },
  getState: () => ({ frame, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', view, camera: camera.position.toArray(), aoSamples: aoPass.samples.value, msaa: 4, pixelRatio: renderer.getPixelRatio(), calls: renderer.info.render.drawCalls, tris: renderer.info.render.triangles }),
};
addEventListener('pagehide', () => {
  renderer.setAnimationLoop(null);
  scene.traverse((o) => { o.geometry?.dispose(); for (const mt of [].concat(o.material || [])) { for (const v of Object.values(mt)) v?.isTexture && v.dispose(); mt.dispose(); } });
  scene.environment.dispose(); pipeline.dispose(); renderer.dispose();
});
