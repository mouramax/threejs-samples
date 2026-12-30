import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint, canvas, tex, normalFromHeight, noise, fbm, clamp, lerp, smooth, mix3, contactDecal, mulberry32 } from './util.js';

const std = (o) => new THREE.MeshStandardMaterial(o);
const mesh = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
const box = (w, h, d, r = 0.003) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.05, h / 2.05, d / 2.05));
const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export function woodTexture(w, h, base, dark, seed, rings = 38) {
  const [c] = paint(w, h, (u, v) => {
    const warp = fbm(u * 3, v * 8, seed) * 1.6 + fbm(u * 1.2, v * 2.5, seed + 4) * 3;
    const r = (v * rings + warp * 3) % 1;
    const line = Math.pow(Math.abs(Math.sin(r * Math.PI)), 12);
    const pore = noise(u * w * 0.22, v * h * 0.9, seed + 2);
    const tone = fbm(u * 5, v * 14, seed + 9);
    let col = mix3(base, dark, clamp(line * 0.55 + smooth(0.62, 0.9, pore) * 0.35 + (tone - 0.5) * 0.9, 0, 1));
    return col;
  });
  return tex(c, { srgb: true, repeat: [1, 1] });
}

export function toolMaterials() {
  return {
    beech: std({ map: woodTexture(512, 512, [188, 126, 74], [128, 72, 38], 51, 16), roughness: 0.48 }),
    boxwood: std({ map: woodTexture(256, 512, [214, 160, 88], [150, 96, 46], 61, 9), roughness: 0.36 }),
    rosewood: std({ map: woodTexture(256, 512, [112, 50, 28], [52, 20, 14], 71, 14), roughness: 0.3 }),
    steel: std({ color: 0xb4b6b8, metalness: 1, roughness: 0.34 }),
    brass: std({ color: 0xd4a85c, metalness: 1, roughness: 0.3 }),
    leather: std({ color: 0x4a2a18, roughness: 0.72 }),
    pale: std({ color: 0xdcab6c, roughness: 0.62, side: THREE.DoubleSide }),
  };
}

export function gouge(m, handle, blade = 0.075, wid = 0.0045) {
  const g = new THREE.Group(); // lies along +x
  const h = mesh(g, lathe([[0.0001, 0], [0.008, 0.001], [0.0115, 0.008], [0.0112, 0.02], [0.0085, 0.038], [0.0095, 0.06], [0.0108, 0.075], [0.0095, 0.083], [0.0001, 0.084]]), handle);
  h.rotation.z = -Math.PI / 2;
  mesh(g, lathe([[0.0001, 0], [0.0075, 0], [0.008, 0.002], [0.008, 0.012], [0.0065, 0.014], [0.0001, 0.014]], 32), m.brass, 0.082).rotation.z = -Math.PI / 2;
  mesh(g, new THREE.CylinderGeometry(wid * 0.72, wid * 0.72, blade, 20), m.steel, 0.096 + blade / 2).rotation.z = -Math.PI / 2;
  const tip = mesh(g, new THREE.CylinderGeometry(wid, wid * 0.72, 0.018, 20), m.steel, 0.096 + blade + 0.008);
  tip.rotation.z = -Math.PI / 2;
  return g;
}

export function bigPlane(m) {
  const g = new THREE.Group(); // length along x
  mesh(g, box(0.19, 0.046, 0.058, 0.007), m.beech, 0, 0.023);
  mesh(g, box(0.19, 0.005, 0.0586, 0.0018), m.rosewood, 0, 0.0025);
  mesh(g, box(0.05, 0.003, 0.038, 0.001), m.leather, 0.004, 0.0462);
  const iron = mesh(g, box(0.0045, 0.078, 0.034, 0.0012), std({ color: 0x9a9da0, metalness: 1, roughness: 0.55 }), -0.006, 0.065); iron.rotation.z = -0.72;
  const wedge = mesh(g, box(0.008, 0.056, 0.030, 0.002), m.rosewood, 0.004, 0.064); wedge.rotation.z = -0.68;
  mesh(g, lathe([[0.0001, 0], [0.012, 0], [0.008, 0.012], [0.0165, 0.030], [0.0155, 0.040], [0.0001, 0.045]]), m.rosewood, 0.064, 0.044);
  const tote = mesh(g, new THREE.TorusGeometry(0.021, 0.0085, 16, 40, Math.PI), m.rosewood, -0.066, 0.046);
  tote.scale.set(0.9, 1.45, 1);
  return g;
}

export function thumbPlane(m) {
  const g = new THREE.Group();
  const body = mesh(g, new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), m.brass);
  body.scale.set(0.03, 0.017, 0.016);
  mesh(g, new THREE.CircleGeometry(1, 48), m.brass).scale.set(0.03, 0.016, 1);
  g.children[1].rotation.x = Math.PI / 2;
  const iron = mesh(g, box(0.003, 0.028, 0.012, 0.001), m.steel, -0.004, 0.022); iron.rotation.z = -0.6;
  mesh(g, new THREE.SphereGeometry(0.0055, 24, 16), m.rosewood, 0.015, 0.018);
  return g;
}

export function calipers(m) {
  const g = new THREE.Group(); // lies flat in xz
  for (const s of [-1, 1]) {
    const pts = [[0, 0], [0.028 * s, 0.022], [0.042 * s, 0.06], [0.028 * s, 0.096], [0.003 * s, 0.11]].map(([x, z]) => new THREE.Vector3(x, 0.0032, z));
    mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.0032, 12), m.steel);
    mesh(g, new THREE.SphereGeometry(0.0032, 12, 8), m.steel, 0.003 * s, 0.0032, 0.11);
  }
  mesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.009, 32), m.brass, 0, 0.0045, 0);
  mesh(g, new THREE.CylinderGeometry(0.0035, 0.0035, 0.012, 16), m.steel, 0, 0.006, 0);
  return g;
}

export function knife(m) {
  const g = new THREE.Group();
  mesh(g, box(0.095, 0.014, 0.022, 0.006), m.boxwood, 0, 0.007);
  const s = new THREE.Shape(); s.moveTo(0, -0.008); s.lineTo(0.05, -0.008); s.lineTo(0.078, 0.008); s.lineTo(0, 0.008); s.closePath();
  const b = mesh(g, new THREE.ExtrudeGeometry(s, { depth: 0.0012, bevelEnabled: true, bevelSize: 0.0005, bevelThickness: 0.0005, bevelSegments: 2 }), m.steel, 0.047, 0.0062);
  b.rotation.x = -Math.PI / 2;
  mesh(g, box(0.006, 0.0146, 0.0226, 0.002), m.brass, 0.045, 0.0072);
  return g;
}

export function rosinAndPencil(m) {
  const g = new THREE.Group();
  mesh(g, lathe([[0.0001, 0], [0.026, 0], [0.028, 0.003], [0.028, 0.012], [0.0255, 0.014], [0.0001, 0.014]]), m.rosewood, 0, 0);
  mesh(g, lathe([[0.0001, 0.012], [0.021, 0.012], [0.0215, 0.017], [0.019, 0.019], [0.0001, 0.02]]),
    new THREE.MeshPhysicalMaterial({ color: 0xa5520f, roughness: 0.08, clearcoat: 1, emissive: 0x2a0e01 }));
  return g;
}
export function pencil(m) {
  const g = new THREE.Group();
  const red = std({ color: 0x8c2418, roughness: 0.35 });
  mesh(g, new THREE.CylinderGeometry(0.0042, 0.0042, 0.14, 6), red, 0, 0.0042).rotation.z = Math.PI / 2;
  mesh(g, new THREE.CylinderGeometry(0.0012, 0.0042, 0.016, 6), m.pale, -0.078, 0.0042).rotation.z = Math.PI / 2;
  mesh(g, new THREE.ConeGeometry(0.0012, 0.005, 12), std({ color: 0x222222, roughness: 0.4, metalness: 0.4 }), -0.0885, 0.0042).rotation.z = Math.PI / 2;
  return g;
}

export function jar(m, { r = 0.038, h = 0.095, liquid = 0x8a3406, fill = 0.55, lid = true, label = true, brushes = 0, seed = 1 } = {}) {
  const g = new THREE.Group(), rnd = mulberry32(seed);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, transmission: 1, thickness: 0.004, ior: 1.48, attenuationColor: new THREE.Color(0xdfe8d8), attenuationDistance: 0.2 });
  mesh(g, lathe([[0.0001, 0.001], [r - 0.006, 0], [r, 0.006], [r, h * 0.78], [r * 0.93, h * 0.86], [r * 0.66, h * 0.93], [r * 0.66, h], [r * 0.72, h * 1.02], [r * 0.66, h * 1.035], [r * 0.6, h * 1.02]]), glass);
  if (fill > 0) mesh(g, lathe([[0.0001, 0.004], [r - 0.005, 0.004], [r - 0.003, 0.009], [r - 0.003, h * fill], [r - 0.006, h * fill + 0.0015], [0.0001, h * fill]]),
    new THREE.MeshPhysicalMaterial({ color: liquid, roughness: 0.1, clearcoat: 1, emissive: new THREE.Color(liquid).multiplyScalar(0.08) }));
  if (lid) mesh(g, lathe([[0.0001, h * 0.99], [r * 0.62, h * 0.99], [r * 0.75, h * 1.02], [r * 0.73, h * 1.13], [r * 0.65, h * 1.15], [0.0001, h * 1.15]]), std({ map: woodTexture(128, 128, [182, 134, 82], [116, 78, 46], 81, 6), roughness: 0.85 }));
  if (label) {
    const [c, x] = canvas(256, 128);
    x.fillStyle = '#d9c79c'; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(110,80,40,${rnd() * 0.12})`; x.fillRect(rnd() * 256, rnd() * 128, 2 + rnd() * 9, 1 + rnd() * 3); }
    x.strokeStyle = '#4a3018'; x.lineWidth = 3; x.strokeRect(10, 10, 236, 108);
    x.fillStyle = '#3a2412'; x.font = 'italic 36px Georgia, serif'; x.textAlign = 'center';
    x.fillText(['Vernice', 'Propolis', 'Colofonia', 'Olio di lino'][seed % 4], 128, 62);
    x.font = '22px Georgia, serif'; x.fillText(`Cremona · ${1711 + seed * 7}`, 128, 98);
    mesh(g, new THREE.CylinderGeometry(r + 0.0006, r + 0.0006, h * 0.34, 40, 1, true, -0.9, 1.8), std({ map: tex(c, { srgb: true }), roughness: 0.8 }), 0, h * 0.4);
  }
  for (let i = 0; i < brushes; i++) {
    const b = new THREE.Group();
    const len = 0.15 + rnd() * 0.04;
    mesh(b, new THREE.CylinderGeometry(0.0038, 0.0028, len, 14), [m.boxwood, m.rosewood, m.beech][i % 3], 0, len / 2);
    mesh(b, new THREE.CylinderGeometry(0.0046, 0.0042, 0.018, 16), m.brass, 0, len + 0.008);
    mesh(b, lathe([[0.0042, 0], [0.0062, 0.012], [0.004, 0.026], [0.0001, 0.034]], 24), std({ color: 0x3a2414, roughness: 0.6 }), 0, len + 0.016);
    const a = i / brushes * Math.PI * 2 + rnd();
    b.position.set(Math.cos(a) * r * 0.15, 0.008, Math.sin(a) * r * 0.15);
    b.rotation.set(Math.sin(a) * 0.19, 0, -Math.cos(a) * 0.19);
    g.add(b);
  }
  return g;
}

// curled plane shaving: a thin ribbon rolled along a tightening spiral
export function shaving(m, rnd) {
  const turns = 0.6 + rnd() * 2.3, R = 0.005 + rnd() * 0.009, width = 0.005 + rnd() * 0.01;
  const drift = (rnd() < 0.5 ? -1 : 1) * (0.008 + rnd() * 0.03), wob = rnd() * 6.3, N = 90, M = 5, pos = [], col = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * turns * Math.PI * 2, r = R * (1 - 0.55 * t) * (1 + 0.09 * Math.sin(t * 17 + wob));
    for (let j = 0; j <= M; j++) {
      const s = j / M - 0.5;
      const ragged = 1 + 0.12 * (noise(t * 20, j * 3, 3) - 0.5);
      pos.push(Math.cos(a) * r, Math.sin(a) * r, s * width * ragged + t * drift);
      const k = 0.66 + 0.62 * noise(s * 11 + wob * 9, t * 1.5, 5) - (Math.abs(s) > 0.45 ? 0.08 : 0) - 0.12 * t;
      col.push(k, k, k);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

// lute rose being carved on a pear-wood roundel: displacement + normal map
export function rosette() {
  const R = 0.056;
  const [h] = paint(768, 768, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
    const line = (d, w) => smooth(w, w * 0.35, Math.abs(d));
    let k = Math.max(line(r - 0.93, 0.045), line(r - 0.80, 0.03), line(r - 0.20, 0.035));
    if (r > 0.82 && r < 0.91) k = Math.max(k, smooth(0.2, 0.8, Math.sin(a * 36 + r * 60)));
    if (r < 0.80) {
      // six-fold interlaced circles
      for (let i = 0; i < 6; i++) {
        const t = i / 6 * Math.PI * 2;
        k = Math.max(k, line(Math.hypot(x - 0.4 * Math.cos(t), y - 0.4 * Math.sin(t)) - 0.4, 0.035) * (0.8 + 0.2 * Math.sin(a * 6 + r * 9)));
        const t2 = t + Math.PI / 6;
        k = Math.max(k, line(Math.hypot(x - 0.62 * Math.cos(t2), y - 0.62 * Math.sin(t2)) - 0.17, 0.03) * 0.85);
      }
    }
    if (r < 0.18) k = Math.max(k, 0.55 + 0.45 * Math.cos(a * 8) * smooth(0.02, 0.1, r));
    const bg = r > 0.95 ? smooth(1.0, 0.95, r) * 0.55 : 0.12 + 0.05 * noise(u * 160, v * 160, 4);
    const val = 255 * clamp(Math.max(bg, k), 0, 1);
    return [val, val, val];
  });
  const wood = woodTexture(512, 512, [206, 138, 84], [150, 88, 50], 91, 22);
  const hd = h.getContext('2d').getImageData(0, 0, 768, 768).data;
  const [c, x] = canvas(768, 768); x.drawImage(wood.image, 0, 0, 768, 768);
  const img = x.getImageData(0, 0, 768, 768);
  for (let i = 0; i < img.data.length; i += 4) { const k = 0.42 + 0.68 * smooth(20, 170, hd[i]); img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k; }
  x.putImageData(img, 0, 0);
  const mat = std({ map: tex(c, { srgb: true }), displacementMap: tex(h), displacementScale: 0.0055, normalMap: tex(normalFromHeight(h, 4)), roughness: 0.55 });
  const g = new THREE.Group();
  const top = mesh(g, new THREE.RingGeometry(0.0001, R, 360, 180), mat, 0, 0.009); top.rotation.x = -Math.PI / 2;
  mesh(g, lathe([[R - 0.002, 0], [R, 0.002], [R, 0.0082], [R - 0.0008, 0.009]], 180), std({ map: wood, roughness: 0.5 }));
  return g;
}

export function stringCoil(m) {
  const g = new THREE.Group(), rnd = mulberry32(5);
  for (let i = 0; i < 4; i++) {
    const t = mesh(g, new THREE.TorusGeometry(0.034 + rnd() * 0.006, 0.00075, 8, 120), m.steel, (rnd() - 0.5) * 0.008, 0.0008 + i * 0.0009, (rnd() - 0.5) * 0.008);
    t.rotation.x = -Math.PI / 2 + (rnd() - 0.5) * 0.04;
  }
  return g;
}

export function neckCradle(m, height) {
  const g = new THREE.Group(); // notch runs along x
  mesh(g, box(0.052, 0.012, 0.09, 0.004), m.beech, 0, 0.006);
  mesh(g, box(0.034, height - 0.022, 0.05, 0.005), m.beech, 0, 0.012 + (height - 0.022) / 2);
  for (const s of [-1, 1]) mesh(g, box(0.044, 0.022, 0.014, 0.005), m.beech, 0, height - 0.002, s * 0.019);
  mesh(g, box(0.045, 0.006, 0.026, 0.0028), m.leather, 0, height - 0.008);
  return g;
}

export function wallClamp(m) {
  const g = new THREE.Group();
  mesh(g, new THREE.CylinderGeometry(0.0045, 0.0045, 0.2, 14), m.steel);
  for (const y of [0.09, -0.04]) {
    mesh(g, box(0.085, 0.022, 0.02, 0.004), m.beech, 0.038, y);
    mesh(g, new THREE.CylinderGeometry(0.009, 0.009, 0.006, 20), m.leather, 0.072, y - 0.014);
  }
  mesh(g, lathe([[0.0001, 0], [0.008, 0.002], [0.012, 0.04], [0.007, 0.055], [0.0001, 0.056]], 24), m.rosewood, 0.072, -0.09);
  return g;
}

export { box, mesh, lathe, std };
