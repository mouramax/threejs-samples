import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint, canvas, tex, normalFromHeight, noise, fbm, clamp, lerp, smooth, mix3 } from './util.js';

export const L = 0.178; // half body length
const PTS = [
  [-0.178, 0], [-0.1765, 0.028], [-0.171, 0.055], [-0.160, 0.078], [-0.143, 0.095], [-0.115, 0.104], [-0.088, 0.099],
  [-0.066, 0.085], [-0.052, 0.0815], [-0.043, 0.087], [-0.040, 0.074], [-0.030, 0.064], [-0.012, 0.0565], [0.006, 0.0555],
  [0.022, 0.060], [0.033, 0.069], [0.037, 0.079], [0.042, 0.0715], [0.054, 0.0715], [0.075, 0.079], [0.102, 0.084],
  [0.128, 0.080], [0.150, 0.068], [0.165, 0.051], [0.1735, 0.033], [0.177, 0.018], [0.178, 0]];
// monotone cubic (Fritsch–Carlson)
const slopes = (() => {
  const d = [], m = [];
  for (let i = 0; i < PTS.length - 1; i++) d.push((PTS[i + 1][1] - PTS[i][1]) / (PTS[i + 1][0] - PTS[i][0]));
  for (let i = 0; i < PTS.length; i++) {
    const a = d[i - 1] ?? d[0], b = d[i] ?? d[d.length - 1];
    m.push(a * b <= 0 ? 0 : 2 * a * b / (a + b));
  }
  return m;
})();
export function halfW(y) {
  if (y <= -L || y >= L) return 0;
  let i = 0; while (y > PTS[i + 1][0]) i++;
  const [x0, y0] = PTS[i], [x1, y1] = PTS[i + 1], h = x1 - x0, t = (y - x0) / h, t2 = t * t, t3 = t2 * t;
  return y0 * (2 * t3 - 3 * t2 + 1) + h * slopes[i] * (t3 - 2 * t2 + t) + y1 * (-2 * t3 + 3 * t2) + h * slopes[i + 1] * (t3 - t2);
}
// rows clustered at both ends, plus exact corner rows
const ROWS = (() => {
  const r = [];
  for (let i = 0; i <= 260; i++) r.push(-L * Math.cos(Math.PI * i / 260));
  r.push(-0.043, -0.0415, 0.037, 0.0385);
  return r.sort((a, b) => a - b);
})();
export function outline(inset = 0) {
  const right = ROWS.map((y) => new THREE.Vector2(Math.max(halfW(y) - inset, 0), y * (1 - inset / L)));
  const left = right.slice(1, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y));
  return right.concat(left);
}

const EDGE_Z = 0.030;
export function archTop(x, y) {
  // arch follows a smoothed outline so the corners do not crease the plate
  let ws = 0, n = 0;
  for (let k = -6; k <= 6; k++) { const q = 7 - Math.abs(k); ws += q * halfW(clamp(y + k * 0.005, -L + 0.002, L - 0.002)); n += q; }
  const w = halfW(y) || 1e-6, d = Math.max(w - Math.abs(x), 0), u = clamp(Math.abs(x) / Math.max(ws / n, 1e-6), 0, 1);
  const along = Math.pow(clamp(1 - (y / L) ** 2, 0, 1), 0.55);
  const channel = 0.0014 * Math.exp(-(((d - 0.010) / 0.005) ** 2));
  return 0.0135 * along * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow(u, 1.5))) * smooth(0, 0.016, d) - channel * smooth(0, 0.02, L - Math.abs(y));
}

const UW = 0.22, UH = 0.38;
const uvOf = (x, y) => [x / UW + 0.5, y / UH + 0.5];

function plate(isTop) {
  const cols = 90, pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j < ROWS.length; j++) {
    const y = ROWS[j], w = halfW(y);
    for (let i = 0; i <= cols; i++) {
      const u = -Math.cos(Math.PI * i / cols), x = u * w, a = archTop(x, y);
      const z = isTop ? EDGE_Z + 0.0036 + a : -0.0005 - a * 0.95;
      pos.push(x, y, z); uv.push(...uvOf(x, y));
      // baked contact on the underside, strongest where the back meets the cloth
      const ao = isTop ? 1 : lerp(1, 0.35, smooth(0.45, 1.0, a / 0.0135));
      col.push(ao, ao, ao);
    }
  }
  const n = cols + 1;
  for (let j = 0; j < ROWS.length - 1; j++) for (let i = 0; i < cols; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if (isTop) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// sweep a small profile round the outline: the rounded plate edge, or the rib wall
function sweep(path, profile, closedProfile = false) {
  const N = path.length, M = profile.length, pos = [], uv = [], col = [], idx = [];
  let len = 0;
  for (let i = 0; i <= N; i++) {
    const p = path[i % N], a = path[(i - 1 + N) % N], b = path[(i + 1) % N];
    const t = b.clone().sub(a).normalize(), nx = t.y, ny = -t.x;
    if (i > 0) len += p.distanceTo(path[(i - 1) % N]);
    for (let k = 0; k < M; k++) {
      const [off, z, ao = 1] = profile[k];
      pos.push(p.x + nx * off, p.y + ny * off, z);
      uv.push(len / 0.22, z / 0.05 + 0.2); col.push(ao, ao, ao);
    }
  }
  const last = closedProfile ? M : M - 1;
  for (let i = 0; i < N; i++) for (let k = 0; k < last; k++) {
    const a = i * M + k, b = i * M + (k + 1) % M, c = a + M, d = b + M;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const bead = (zc) => Array.from({ length: 13 }, (_, k) => {
  const a = -Math.PI / 2 + Math.PI * k / 12;
  return [Math.cos(a) * 0.0022 - 0.0001, zc + Math.sin(a) * 0.0019];
});

function fHole(g, sx, px, py) {
  // drawn in body metres; sx = side
  const X = (x) => px(sx * x), Y = py;
  g.beginPath();
  g.moveTo(X(0.0235), Y(0.020));
  g.bezierCurveTo(X(0.0275), Y(0.036), X(0.040), Y(0.030), X(0.0385), Y(0.014));
  g.bezierCurveTo(X(0.037), Y(-0.008), X(0.043), Y(-0.030), X(0.052), Y(-0.045));
}
function drawFHoles(g, W, H, color, widthScale = 1) {
  const px = (x) => (x / UW + 0.5) * W, py = (y) => (0.5 - y / UH) * H, s = W / UW;
  g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round';
  for (const sx of [-1, 1]) {
    g.lineWidth = 0.0042 * s * widthScale; fHole(g, sx, px, py); g.stroke();
    for (const [x, y, r] of [[0.0248, 0.0210, 0.0038], [0.0508, -0.0450, 0.0055]]) {
      g.beginPath(); g.arc(px(sx * x), py(y), r * s * widthScale, 0, 7); g.fill();
    }
    g.lineWidth = 0.0016 * s * widthScale;
    for (const y of [-0.012, -0.018]) { g.beginPath(); g.moveTo(px(sx * 0.034), py(y)); g.lineTo(px(sx * 0.046), py(y + 0.001)); g.stroke(); }
  }
}
function tracePath(g, W, H, inset) {
  g.beginPath();
  outline(inset).forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p.x / UW + 0.5) * W, (0.5 - p.y / UH) * H));
  g.closePath();
}

const AMBER = [196, 108, 38], RED = [112, 38, 14], GOLD = [222, 148, 62];
function varnish(x, y) {
  // shaded varnish: bright centre, deep red-brown edges
  const w = halfW(y), d = Math.max(w - Math.abs(x), 0);
  const centre = Math.exp(-((x / 0.055) ** 2 + ((y + 0.03) / 0.11) ** 2));
  let c = mix3(RED, AMBER, smooth(0.002, 0.038, d));
  c = mix3(c, GOLD, centre * 0.55);
  const wear = 0.86 + 0.28 * fbm(x * 60, y * 45, 7);
  return [c[0] * wear, c[1] * wear, c[2] * wear];
}

export function violinTextures() {
  const W = 1024, H = 1760;
  const grain = (x, y) => {
    const ax = Math.abs(x) + 0.0007 * fbm(x * 30, y * 14, 3);
    const p = ax / 0.0021 + 2.2 * noise(ax * 120, 0.5, 11);
    return Math.pow(0.5 + 0.5 * Math.cos(p * Math.PI * 2), 5);
  };
  const [top, tg] = paint(W, H, (u, v) => {
    const x = (u - 0.5) * UW, y = (v - 0.5) * UH, c = varnish(x, y);
    const gr = grain(x, y), fleck = noise(x * 1400, y * 260, 5);
    const k = 1 - gr * 0.25 + (fleck - 0.5) * 0.09;
    return [c[0] * k, c[1] * k * 0.99, c[2] * k * 0.97];
  });
  // purfling: black-white-black
  for (const [ins, wd, col] of [[0.0048, 0.0019, '#1a0c06'], [0.0048, 0.0006, '#c9a060']]) {
    tg.strokeStyle = col; tg.lineWidth = wd * W / UW; tg.lineJoin = 'miter'; tracePath(tg, W, H, ins); tg.stroke();
  }
  drawFHoles(tg, W, H, '#3a1606', 1.45);
  drawFHoles(tg, W, H, '#060201', 1.0);

  const [ht, hg] = paint(W, H, (u, v) => {
    const x = (u - 0.5) * UW, y = (v - 0.5) * UH;
    const h = 165 - grain(x, y) * 12 + noise(x * 900, y * 300, 9) * 7;
    return [h, h, h];
  });
  hg.strokeStyle = '#777'; hg.lineWidth = 0.0019 * W / UW; tracePath(hg, W, H, 0.0048); hg.stroke();
  hg.filter = 'blur(3px)'; drawFHoles(hg, W, H, '#000', 1.25); hg.filter = 'none';

  const [back] = paint(W, H, (u, v) => {
    const x = (u - 0.5) * UW, y = (v - 0.5) * UH, c = varnish(x, y);
    const f = Math.sin((y + Math.abs(x) * 0.35 + 0.006 * fbm(x * 40, y * 40, 2)) * 620);
    const k = 0.95 + 0.22 * f * smooth(0.2, 0.8, fbm(x * 25, y * 90, 4));
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  const [rib] = paint(1024, 256, (u, v) => {
    const f = Math.sin((u * 0.9 + 0.004 * fbm(u * 20, v * 4, 2) + v * 0.01) * 900);
    const k = 0.9 + 0.24 * f * smooth(0.25, 0.8, fbm(u * 60, v * 2, 8)) + (noise(u * 500, v * 40, 1) - 0.5) * 0.1;
    return [150 * k, 62 * k, 21 * k];
  });
  return {
    top: tex(top, { srgb: true }), topN: tex(normalFromHeight(ht, 2.2)),
    back: tex(back, { srgb: true }), rib: tex(rib, { srgb: true, repeat: [1, 1] }),
  };
}

function woodTex(base, dark, seed, sx = 260, sy = 6) {
  const [c] = paint(256, 512, (u, v) => {
    const s = fbm(u * sx / 10 + fbm(u * 3, v * 3, seed) * 2, v * sy, seed);
    const k = smooth(0.35, 0.7, s);
    return mix3(base, dark, k);
  });
  return tex(c, { srgb: true, repeat: [1, 1] });
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// loft of D sections along y
function loft(stations, secFn, seg = 32) {
  const pos = [], uv = [], idx = [];
  stations.forEach((s, j) => {
    for (let i = 0; i <= seg; i++) {
      const [x, z] = secFn(s, i / seg);
      pos.push(x, s.y, z); uv.push(i / seg, s.y * 3);
    }
  });
  const n = seg + 1;
  for (let j = 0; j < stations.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  for (const [j, flip] of [[0, false], [stations.length - 1, true]]) {
    const base = pos.length / 3; let cx = 0, cz = 0;
    for (let i = 0; i < seg; i++) { cx += pos[(j * n + i) * 3]; cz += pos[(j * n + i) * 3 + 2]; }
    pos.push(cx / seg, stations[j].y, cz / seg); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) { const k = (j * n + i) * 3; pos.push(pos[k], pos[k + 1], pos[k + 2]); uv.push(i / seg, 0); }
    for (let i = 0; i < seg; i++) flip ? idx.push(base, base + 2 + i, base + 1 + i) : idx.push(base, base + 1 + i, base + 2 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// carved volute: a spiral band in the y-z plane, wider toward the eye
function scrollGroup(mat, eyeMat) {
  const g = new THREE.Group();
  const turns = 2.6, N = 220, M = 40, R0 = 0.0205, pos = [], uv = [], idx = [];
  const cy = 0.392, cz = 0.0365;
  for (let j = 0; j <= N; j++) {
    // the first few stations run straight back into the pegbox (the throat)
    const lead = 14, tail = j < lead ? (lead - j) / lead * 0.015 : 0;
    const t = Math.max(j - lead, 0) / (N - lead), th = t * turns * Math.PI * 2;
    const r = R0 * Math.pow(0.22, t);              // centre-line radius
    const ang = -Math.PI / 2 - th;                 // starts at the bottom, rolls up and back
    const ry = Math.cos(ang), rz = Math.sin(ang);
    const py = cy - ry * r, pz = cz + rz * r + (j < lead ? smooth(0, 1, (lead - j) / lead) * 0.0135 : 0);
    const thick = r * 0.52, half = lerp(0.0068, 0.0125, smooth(0.25, 0.95, t));
    for (let i = 0; i <= M; i++) {
      const a = i / M * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      // superellipse section: flat cheeks, eased arrises
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55), sr = Math.sign(sa) * Math.pow(Math.abs(sa), 0.55);
      // two carved flutes along the back of the scroll
      const flute = sr > 0 ? 0.0011 * Math.pow(Math.sin(Math.PI * Math.min(Math.abs(sx), 1)), 2) * (1 - t) : 0;
      const rr = sr * thick - flute;
      pos.push(sx * half, py - tail - ry * rr, pz + rz * rr); uv.push(i / M, t * 6);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) {
    const a = j * (M + 1) + i, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, mat));
  const throat = new THREE.Mesh(new RoundedBoxGeometry(0.0134, 0.026, 0.017, 4, 0.004), mat);
  throat.position.set(0, 0.382, 0.0245); g.add(throat);

  // eye bosses: displaced + normal-mapped spiral relief
  const spiral = paint(512, 512, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
    const s = 0.5 + 0.5 * Math.cos(Math.log(r + 0.08) * 9 - a);
    const h = 255 * clamp((1 - r * r * 0.6) * 0.45 + 0.55 * smooth(0.25, 0.75, s) * smooth(1, 0.82, r), 0, 1) * smooth(1.0, 0.9, r);
    return [h, h, h];
  })[0];
  const em = eyeMat.clone();
  em.displacementMap = tex(spiral); em.displacementScale = 0.0028;
  em.normalMap = tex(normalFromHeight(spiral, 5)); em.normalScale.set(1, 1);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.RingGeometry(0.0001, 0.0074, 96, 40), em);
    e.position.set(s * 0.01215, cy, cz - 0.0006);
    e.rotation.y = s * Math.PI / 2;
    g.add(e);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0074, 0.0074, 0.003, 48, 1, true), mat);
    collar.rotation.z = Math.PI / 2; collar.position.set(s * 0.0108, cy, cz - 0.0006); g.add(collar);
  }
  return g;
}

export function createViolin(tx) {
  const root = new THREE.Group();
  const coat = { clearcoat: 1, clearcoatRoughness: 0.07, roughness: 0.42, metalness: 0 };
  const topMat = new THREE.MeshPhysicalMaterial({ ...coat, map: tx.top, normalMap: tx.topN, normalScale: new THREE.Vector2(0.7, 0.7), vertexColors: true });
  const backMat = new THREE.MeshPhysicalMaterial({ ...coat, map: tx.back, vertexColors: true, side: THREE.DoubleSide });
  const ribMat = new THREE.MeshPhysicalMaterial({ ...coat, map: tx.rib, vertexColors: true, side: THREE.DoubleSide });
  const edgeMat = new THREE.MeshPhysicalMaterial({ ...coat, color: 0x7a2c0e, vertexColors: true, side: THREE.DoubleSide });
  const maple = woodTex([168, 84, 30], [104, 42, 14], 21);
  const neckMat = new THREE.MeshPhysicalMaterial({ ...coat, map: maple, clearcoatRoughness: 0.12 });
  const scrollN = paint(256, 256, (u, v) => { const h = 128 + 90 * Math.pow(Math.abs(Math.cos(u * Math.PI * 8)), 8) * 0.4 + 40 * noise(u * 90, v * 12, 3); return [h, h, h]; })[0];
  const scrollMat = neckMat.clone();
  scrollMat.normalMap = tex(normalFromHeight(scrollN, 2, true), { repeat: [1, 1] });
  const ebony = new THREE.MeshPhysicalMaterial({ map: woodTex([34, 24, 19], [12, 8, 7], 33), roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.18 });
  const bridgeMat = new THREE.MeshStandardMaterial({ map: woodTex([222, 184, 128], [188, 138, 86], 44, 500, 30), roughness: 0.55 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, metalness: 1, roughness: 0.22 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9ae68, metalness: 1, roughness: 0.28 });
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xe9e4d8, roughness: 0.18, iridescence: 0.7, clearcoat: 1 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };

  add(plate(true), topMat);
  add(plate(false), backMat);
  const out = outline(0);
  add(sweep(out, bead(EDGE_Z + 0.0019)), edgeMat);
  add(sweep(out, bead(0.0006)), edgeMat);
  add(sweep(outline(0.0021), [[0, -0.0005, 0.45], [0, 0.006, 0.75], [0, 0.012, 1], [0, EDGE_Z + 0.001, 1]]), ribMat);

  // neck with heel
  const zFb = (y) => lerp(0.0705, 0.0525, (y - 0.045) / (0.308 - 0.045));
  const st = [];
  for (let i = 0; i <= 24; i++) {
    const y = lerp(0.172, 0.312, i / 24), heel = smooth(0.205, 0.172, y);
    st.push({ y, w: lerp(0.0165, 0.0122, (y - 0.172) / 0.14), top: zFb(y) - 0.0055, depth: lerp(0.0165, 0.056, heel * heel) });
  }
  add(loft(st, (s, t) => {
    if (t < 0.7) { const a = Math.PI * t / 0.7; return [s.w * Math.cos(a), s.top - s.depth * Math.pow(Math.sin(a), 0.6)]; }
    const k = (t - 0.7) / 0.3; return [lerp(-s.w, s.w, k), s.top];
  }, 48), neckMat);

  // fingerboard, arched across
  const fb = [];
  for (let i = 0; i <= 30; i++) { const y = lerp(0.045, 0.306, i / 30); fb.push({ y, w: lerp(0.0212, 0.0121, i / 30), z: zFb(y) }); }
  add(loft(fb, (s, t) => {
    if (t < 0.6) { const x = lerp(-s.w, s.w, t / 0.6); return [x, s.z - 6.5 * x * x]; }
    const k = (t - 0.6) / 0.4, a = Math.PI * k;
    return [s.w * Math.cos(a), s.z - 6.5 * s.w * s.w - 0.005 - 0.0012 * Math.sin(a)];
  }, 40), ebony);
  add(new RoundedBoxGeometry(0.0246, 0.006, 0.0085, 3, 0.0018), ebony, 0, 0.3085, 0.0502);

  // pegbox: floor + two tapered cheeks
  add(new RoundedBoxGeometry(0.019, 0.074, 0.010, 3, 0.003), neckMat, 0, 0.344, 0.0238);
  for (const s of [-1, 1]) {
    const c = add(new RoundedBoxGeometry(0.0048, 0.077, 0.024, 3, 0.0021), neckMat, s * 0.0094, 0.3455, 0.0368);
    c.rotation.z = s * 0.028;
  }
  add(new RoundedBoxGeometry(0.021, 0.008, 0.02, 3, 0.003), neckMat, 0, 0.3115, 0.0325);
  root.add(scrollGroup(scrollMat, neckMat));

  // pegs
  const headProfile = [[0.0001, 0], [0.0042, 0], [0.0048, 0.002], [0.0032, 0.004], [0.0034, 0.008], [0.0001, 0.008]].map(([r, h]) => new THREE.Vector2(r, h));
  const pegY = [0.322, 0.336, 0.350, 0.364], pegSide = [-1, 1, -1, 1];
  pegY.forEach((y, i) => {
    const s = pegSide[i], peg = new THREE.Group(); peg.position.set(0, y, 0.037);
    const put = (geo, mat, x) => { const m = new THREE.Mesh(geo, mat); m.rotation.z = -s * Math.PI / 2; m.position.x = s * x; peg.add(m); return m; };
    put(new THREE.CylinderGeometry(0.0033, 0.0029, 0.036, 20), ebony, 0.0);
    put(new THREE.LatheGeometry(headProfile, 32), ebony, 0.012);
    put(new THREE.TorusGeometry(0.0036, 0.0007, 10, 32), gold, 0.020).rotation.set(0, Math.PI / 2, 0);
    const paddle = put(new THREE.SphereGeometry(1, 40, 24), ebony, 0.0288);
    paddle.scale.set(0.0028, 0.0095, 0.0115); paddle.rotation.set(0, 0, 0);
    paddle.scale.set(0.0095, 0.0032, 0.0115);
    put(new THREE.SphereGeometry(0.0017, 20, 12), pearl, 0.0382);
    root.add(peg);
  });

  // bridge
  const bz = EDGE_Z + 0.0036 + archTop(0, -0.015), bh = 0.0806 - bz;
  const sh = new THREE.Shape();
  sh.moveTo(-0.0205, 0); sh.lineTo(-0.012, 0); sh.quadraticCurveTo(0, 0.008, 0.012, 0); sh.lineTo(0.0205, 0);
  sh.quadraticCurveTo(0.020, 0.006, 0.0135, 0.007); sh.quadraticCurveTo(0.012, 0.014, 0.0195, 0.018);
  sh.quadraticCurveTo(0.0195, bh - 0.008, 0.0175, bh - 0.004);
  sh.quadraticCurveTo(0, bh + 0.0032, -0.0175, bh - 0.004);
  sh.quadraticCurveTo(-0.0195, bh - 0.008, -0.0195, 0.018); sh.quadraticCurveTo(-0.012, 0.014, -0.0135, 0.007);
  sh.quadraticCurveTo(-0.020, 0.006, -0.0205, 0);
  const heart = new THREE.Path(); heart.absellipse(0, bh * 0.56, 0.0034, 0.0046, 0, Math.PI * 2, true); sh.holes.push(heart);
  for (const s of [-1, 1]) { const e = new THREE.Path(); e.absellipse(s * 0.0115, bh * 0.60, 0.003, 0.0022, 0, Math.PI * 2, true); sh.holes.push(e); }
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.0028, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 24 });
  bg.translate(0, 0, -0.0014); bg.rotateX(Math.PI / 2);
  const uva = bg.attributes.uv; for (let i = 0; i < uva.count; i++) uva.setXY(i, uva.getX(i) * 20 + 0.5, uva.getY(i) * 20);
  add(bg, bridgeMat, 0, -0.015, bz - 0.0008);

  // tailpiece, saddle, end button, chin rest
  const tp = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; tp.push({ y: lerp(-0.158, -0.070, t), w: lerp(0.0085, 0.0205, Math.pow(t, 1.3)), z: lerp(0.0485, 0.0605, t) }); }
  add(loft(tp, (s, t) => { const a = t * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); return [s.w * c, s.z + (n > 0 ? 0.0045 : 0.0022) * n]; }, 40), ebony);
  add(new RoundedBoxGeometry(0.03, 0.006, 0.008, 3, 0.0025), ebony, 0, -0.1715, 0.0355);
  const gutPts = [V(0, -0.156, 0.047), V(0, -0.173, 0.0412), V(0, -0.1795, 0.030), V(0, -0.1805, 0.018)];
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gutPts), 40, 0.0011, 10), ebony);
  add(new THREE.SphereGeometry(0.0062, 32, 16), ebony, 0, -0.1815, 0.016);
  const chin = add(new THREE.SphereGeometry(1, 48, 24), ebony, -0.046, -0.147, EDGE_Z + 0.012);
  chin.scale.set(0.031, 0.022, 0.0065); chin.rotation.z = -0.5;
  for (const dx of [-0.008, 0.008]) {
    add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.04, 16), silver, -0.031 + dx * 0.8, -0.1735 - dx * 0.2, 0.02).rotation.x = Math.PI / 2;
  }

  // strings + fine tuners
  const nutX = [-0.0081, -0.0027, 0.0027, 0.0081], brX = [-0.0165, -0.0055, 0.0055, 0.0165];
  const radius = [0.00078, 0.00064, 0.00052, 0.00042];
  const string = (pts, r) => {
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    add(new THREE.TubeGeometry(path, 260, r, 8), silver);
  };
  for (let i = 0; i < 4; i++) {
    const zb = 0.0806 - brX[i] ** 2 * 14 + radius[i];
    const py = pegY[[0, 2, 3, 1][i]], side = pegSide[[0, 2, 3, 1][i]];
    string([V(brX[i] * 0.8, -0.078, 0.0648), V(brX[i], -0.015, zb), V(nutX[i], 0.3085, 0.0553), V(side * 0.0025, py, 0.0405)], radius[i]);
    add(new THREE.TorusGeometry(0.0036, 0.00085, 8, 28), silver, side * 0.002, py, 0.037).rotation.y = Math.PI / 2;
    // fine tuner
    add(new RoundedBoxGeometry(0.0046, 0.011, 0.0042, 3, 0.0015), silver, brX[i] * 0.8, -0.082, 0.0642);
    add(new THREE.CylinderGeometry(0.0027, 0.0027, 0.0045, 24), gold, brX[i] * 0.8, -0.0875, 0.068).rotation.x = Math.PI / 2;
  }
  return root;
}
