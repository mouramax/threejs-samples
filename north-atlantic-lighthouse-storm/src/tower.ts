import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from './rng';
import { stoneMaterial } from './shade';

export const BASE_Y = 4.4;
export const radiusAt = (h: number) => 4.5 - 1.6 * Math.min(1, h / 21) + 0.9 * Math.exp(-h / 3);

export function lighthouse(): THREE.Group {
  const g = new THREE.Group();
  const rnd = mulberry32(31);
  const stone = stoneMaterial({ base: 0xb4aa97, dark: 0x6b665d, lichen: 0.15, vertexAO: false, bump: 0.12, wetTop: 8 });
  const trim = stoneMaterial({ base: 0xc6bca8, dark: 0x8b8374, lichen: 0.05, vertexAO: false, bump: 0.08, wetTop: 8 });
  const mortar = stoneMaterial({ base: 0x57534c, dark: 0x3a3834, lichen: 0, vertexAO: false, bump: 0.1, wetTop: 8 });
  const iron = new THREE.MeshStandardNodeMaterial({ color: 0x14181b, roughness: 0.35, metalness: 0.8 });
  const hole = new THREE.MeshStandardNodeMaterial({ color: 0x0b0c0d, roughness: 0.55 });
  const block = new RoundedBoxGeometry(1, 1, 1, 2, 0.09);
  const blocks: THREE.Matrix4[] = [], trims: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  /** block centred at angle a, radius r; sx tangential, sy vertical, sz radial */
  const put = (list: THREE.Matrix4[], a: number, r: number, y: number, sx: number, sy: number, sz: number, roll = 0) => {
    o.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    o.rotation.set(0, a, roll, 'YXZ'); o.scale.set(sx, sy, sz); o.updateMatrix(); list.push(o.matrix.clone());
  };
  const windows = [{ a: 0.12, h: 8.4 }, { a: 0.55, h: 13.2 }, { a: -0.1, h: 17.6 }, { a: 2.4, h: 11 }, { a: -2.2, h: 15 }];
  const CH = 0.62;
  for (let c = 0, h = 4.7; h < 21; h += CH, c++) {
    const r = radiusAt(h), n = Math.round((Math.PI * 2 * r) / 1.25);
    for (let k = 0; k < n; k++) {
      const a = ((k + (c % 2) * 0.5) / n) * Math.PI * 2;
      if (windows.some((w) => Math.abs(h - w.h) < 1.1 && Math.abs(Math.atan2(Math.sin(a - w.a), Math.cos(a - w.a))) < 1.05 / r)) continue;
      put(blocks, a, r - 0.12 + rnd() * 0.05, BASE_Y + h, ((Math.PI * 2 * r) / n) - 0.06, CH - 0.06, 0.42);
    }
  }
  for (const w of windows) {
    const r = radiusAt(w.h), y = BASE_Y + w.h;
    const dark = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.9, 0.2), hole);
    dark.position.set(Math.sin(w.a) * (r - 0.34), y, Math.cos(w.a) * (r - 0.34)); dark.rotation.y = w.a; g.add(dark);
    for (const s of [-1, 1]) put(trims, w.a + (s * 0.68) / r, r + 0.02, y - 0.1, 0.34, 1.6, 0.55);
    for (let k = 0; k <= 6; k++) { const t = Math.PI * (k / 6); put(trims, w.a + (Math.cos(t) * 0.66) / r, r + 0.04, y + 0.7 + Math.sin(t) * 0.62, 0.36, 0.34, 0.55, t - Math.PI / 2); }
    put(trims, w.a, r + 0.12, y - 1.02, 1.9, 0.24, 0.75);
    put(trims, w.a, r - 0.22, y, 0.07, 1.9, 0.08);
  }
  // arcade: eight bays of piers, imposts and voussoirs standing proud of a shadowed wall
  const AR = 6.15, SPRING = 1.85, RAD = 1.72;
  for (let b = 0; b < 8; b++) {
    const a = (b / 8) * Math.PI * 2 + 0.05;
    for (let k = 0; k < 4; k++) put(blocks, a, AR - 0.35, BASE_Y + 0.23 + k * 0.45, 1.05 - (k ? 0.1 : -0.1), 0.42, 0.95);
    put(trims, a, AR - 0.3, BASE_Y + SPRING + 0.02, 1.2, 0.22, 1.15);
    const mid = a + Math.PI / 8;
    for (let k = 0; k < 11; k++) {
      const t = Math.PI * ((k + 0.5) / 11);
      put(trims, mid - (Math.cos(t) * RAD) / AR, AR - 0.2, BASE_Y + SPRING + 0.1 + Math.sin(t) * RAD, 0.47, k === 5 ? 0.62 : 0.42, k === 5 ? 0.9 : 0.75, Math.PI / 2 - t);
    }
    for (const [off, y, w] of [[0, 2.45, 0.8], [0, 2.95, 1.2], [0, 3.45, 1.7], [0.09, 3.68, 0.9], [-0.09, 3.68, 0.9]] as const) put(blocks, a + off, AR - 0.45, BASE_Y + y, w, 0.46, 0.7);
  }
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number) => { const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; g.add(mesh); return mesh; };
  const lathe = (pts: [number, number][], m: THREE.Material, y: number) => add(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 64), m, y);
  lathe([[6.9, -0.6], [6.75, 0], [6.3, 0.18], [5, 0.25]], trim, BASE_Y);
  lathe([[5.05, 0], ...Array.from({ length: 22 }, (_, i): [number, number] => [radiusAt(i) - 0.2, i]), [2.6, 21.6]], mortar, BASE_Y);
  lathe([[5.4, 0.2], [5.3, 3.9]], hole.clone(), BASE_Y);
  lathe([[5.3, 3.9], [6.25, 4.2], [6.35, 4.45], [6.1, 4.6], [radiusAt(4.7), 4.75]], trim, BASE_Y);
  for (const h of [11, 15.7, 20.4]) { const r = radiusAt(h); lathe([[r, -0.28], [r + 0.3, -0.08], [r + 0.32, 0.12], [r + 0.1, 0.26], [r - 0.1, 0.3]], trim, BASE_Y + h); }
  // gallery
  for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; put(trims, a, 3.2, BASE_Y + 21.2, 0.28, 0.45, 0.6); put(trims, a, 3.42, BASE_Y + 21.65, 0.3, 0.45, 1.0); }
  lathe([[2.8, 0], [4.15, 0.05], [4.3, 0.3], [4.15, 0.5], [2.6, 0.55]], trim, BASE_Y + 21.85);
  const post = new THREE.CylinderGeometry(0.045, 0.06, 1.15, 6);
  for (let k = 0; k < 36; k++) { const a = (k / 36) * Math.PI * 2; add(post, iron, BASE_Y + 22.95).position.set(Math.sin(a) * 4.08, BASE_Y + 22.95, Math.cos(a) * 4.08); }
  for (const [y, t] of [[23.55, 0.075], [23.05, 0.04]] as const) add(new THREE.TorusGeometry(4.08, t, 6, 96), iron, BASE_Y + y).rotation.x = Math.PI / 2;
  // lantern room
  lathe([[2.55, 0], [2.55, 0.9], [2.75, 1.0], [2.5, 1.1]], trim, BASE_Y + 22.4);
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; add(new THREE.BoxGeometry(0.1, 2.4, 0.14), iron, 0).position.set(Math.sin(a) * 2.35, BASE_Y + 24.65, Math.cos(a) * 2.35); }
  for (const y of [23.5, 24.65, 25.85]) add(new THREE.TorusGeometry(2.35, 0.07, 6, 56), iron, BASE_Y + y).rotation.x = Math.PI / 2;
  const lamp = new THREE.MeshStandardNodeMaterial({ color: 0x221100, emissive: 0xffa343, emissiveIntensity: 3.2 });
  add(new THREE.CylinderGeometry(0.62, 0.62, 1.35, 16), lamp, BASE_Y + 24.55);
  for (const y of [23.8, 25.3]) add(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 24), iron, BASE_Y + y);
  lathe([[2.85, 0], [2.9, 0.18], [2.45, 0.35], [2.0, 1.05], [1.2, 1.65], [0.42, 1.95], [0.4, 2.45], [0.55, 2.6], [0.3, 2.9], [0.05, 3.0]], iron, BASE_Y + 25.85);
  add(new THREE.CylinderGeometry(0.035, 0.05, 2.2, 6), iron, BASE_Y + 29.8);
  const light = new THREE.PointLight(0xffa552, 60, 16, 2); light.position.y = BASE_Y + 24.6; g.add(light);
  const inst = (list: THREE.Matrix4[], m: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(block, m, list.length);
    const col = new THREE.Color();
    list.forEach((mx, i) => { mesh.setMatrixAt(i, mx); const v = 0.72 + rnd() * 0.4; mesh.setColorAt(i, col.setRGB(v, v * 0.99, v * 0.96)); });
    g.add(mesh);
  };
  inst(blocks, stone); inst(trims, trim);
  g.traverse((x) => { x.castShadow = x.receiveShadow = true; });
  return g;
}
