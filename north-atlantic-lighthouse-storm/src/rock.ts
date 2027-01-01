import * as THREE from 'three/webgpu';
import { color, mix, mx_noise_float, positionLocal, positionWorld, sin, uv, vec3 } from 'three/tsl';
import { fbm, mulberry32, noise3, smooth } from './rng';
import { ground, shore } from './land';
import { stoneMaterial, uTime } from './shade';

interface Col { x: number; z: number; top: number; r: number }
const S = 1.9;
export function columns(): Map<string, Col> {
  const rnd = mulberry32(77);
  const out = new Map<string, Col>();
  for (let j = -48; j < 26; j++) for (let i = -108; i < 12; i++) {
    const x = (i + (j & 1) * 0.5) * S + (rnd() - 0.5) * 0.45, z = j * S * 0.866 + (rnd() - 0.5) * 0.45;
    let h = ground(x, z);
    if (h < -2) { rnd(); rnd(); continue; }
    const edge = smooth(-12, -2, shore(x, z));
    const cluster = (noise3(x * 0.2, 4, z * 0.2) - 0.5) * 8 * edge;
    h += cluster + (rnd() - 0.5) * (0.35 + edge * 1.4);
    if (Math.hypot(x, z) < 7.6) h = 4.5 - rnd() * 0.12;
    out.set(i + ',' + j, { x, z, top: h, r: (S / 1.732) * (1.02 + rnd() * 0.1) });
  }
  return out;
}
export function topAt(cols: Map<string, Col>) {
  return (x: number, z: number): number => {
    const j = Math.round(z / (S * 0.866)), i = Math.round(x / S - (j & 1) * 0.5);
    return cols.get(i + ',' + j)?.top ?? -6;
  };
}
function columnGeometry(cols: Map<string, Col>): THREE.BufferGeometry {
  const pos: number[] = [], ao: number[] = [];
  const at = topAt(cols);
  const SEG = 3; // subdivisions per hex face
  for (const c of cols.values()) {
    const ys: number[] = [-4];
    for (let y = Math.max(-3, c.top - 9); y < c.top - 0.3; y += 0.65) ys.push(y);
    ys.push(c.top - 0.16, c.top);
    const n = 6 * SEG;
    const ring = (y: number, shrink: number): THREE.Vector3[] => {
      const pts: THREE.Vector3[] = [];
      const joint = noise3(c.x * 3.1, y * 0.9, c.z * 3.1) > 0.68 ? 0.82 : 1;
      for (let k = 0; k < n; k++) {
        const f = Math.floor(k / SEG), t = (k % SEG) / SEG;
        const a0 = (f / 6) * Math.PI * 2 + Math.PI / 6, a1 = ((f + 1) / 6) * Math.PI * 2 + Math.PI / 6;
        let px = Math.cos(a0) * (1 - t) + Math.cos(a1) * t, pz = Math.sin(a0) * (1 - t) + Math.sin(a1) * t;
        const wx = c.x + px * c.r, wz = c.z + pz * c.r;
        const d = (0.74 + 0.4 * fbm(wx * 0.8, y * 0.55, wz * 0.8, 3) + 0.16 * noise3(wx * 3.1, y * 2.3, wz * 3.1)) * joint * shrink;
        px = c.x + px * c.r * d; pz = c.z + pz * c.r * d;
        const dy = y > c.top - 0.5 ? (noise3(wx * 0.9, 2, wz * 0.9) - 0.5) * 0.5 : (noise3(wx, y, wz) - 0.5) * 0.3;
        pts.push(new THREE.Vector3(px, y + dy, pz));
      }
      return pts;
    };
    let nb = 0;
    for (let k = 0; k < 6; k++) nb += Math.max(at(c.x + Math.cos(k * 1.047) * S, c.z + Math.sin(k * 1.047) * S), -2);
    nb /= 6;
    const occ = (y: number) => 1 - 0.6 * smooth(0, 3.5, nb - y);
    const push = (...v: THREE.Vector3[]) => { for (const p of v) { pos.push(p.x, p.y, p.z); ao.push(occ(p.y)); } };
    let prev = ring(ys[0]!, 1);
    for (let l = 1; l < ys.length; l++) {
      const cur = ring(ys[l]!, l === ys.length - 1 ? 0.86 : 1);
      for (let k = 0; k < n; k++) {
        const k1 = (k + 1) % n;
        push(prev[k]!, cur[k]!, cur[k1]!, prev[k]!, cur[k1]!, prev[k1]!);
      }
      prev = cur;
    }
    const mid = new THREE.Vector3(c.x, c.top + (noise3(c.x, 0, c.z) - 0.4) * 0.35, c.z);
    for (let k = 0; k < n; k++) push(prev[k]!, mid, prev[(k + 1) % n]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1));
  g.computeVertexNormals();
  return g;
}
function boulderGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  const rnd = mulberry32(seed);
  const cuts = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), d: 0.62 + rnd() * 0.3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) { const e = v.dot(c.n) - c.d; if (e > 0) v.addScaledVector(c.n, -e); }
    v.multiplyScalar(0.85 + 0.35 * fbm(v.x * 2 + seed, v.y * 2, v.z * 2, 3));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute('ao', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => 0.45 + 0.55 * smooth(-0.6, 0.3, p.getY(i))), 1));
  return g;
}
export function headland(cols: Map<string, Col>): THREE.Group {
  const group = new THREE.Group();
  const mat = stoneMaterial({ base: 0x575954, dark: 0x262a2e, lichen: 0.5, vertexAO: true, bump: 0.4, wetTop: 3.4 });
  group.add(new THREE.Mesh(columnGeometry(cols), mat));
  const rnd = mulberry32(5);
  const at = topAt(cols);
  const m = new THREE.Object3D();
  for (let v = 0; v < 4; v++) {
    const inst = new THREE.InstancedMesh(boulderGeometry(v + 1), mat, 90);
    let k = 0;
    for (let tries = 0; tries < 6000 && k < 90; tries++) {
      const x = -130 + rnd() * 148, z = -38 + rnd() * 62, d = shore(x, z);
      const water = d > -1 && d < 4.5, turf = d < -3 && x < -20 && rnd() < 0.02;
      if (!(water || turf) || Math.hypot(x, z) < 7.4) continue;
      const s = 0.35 + rnd() ** 3 * 2.4;
      m.position.set(x, water ? Math.max(at(x, z), -0.4) + s * 0.2 : at(x, z) + s * 0.1, z);
      m.rotation.set(rnd() * 0.6, rnd() * 6.3, rnd() * 0.6);
      m.scale.set(s, s * (0.55 + rnd() * 0.45), s * (0.8 + rnd() * 0.4));
      m.updateMatrix(); inst.setMatrixAt(k++, m.matrix);
    }
    inst.count = k;
    group.add(inst);
  }
  group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  group.add(grass(cols));
  return group;
}
function grass(cols: Map<string, Col>): THREE.InstancedMesh {
  const rnd = mulberry32(9);
  const pos: number[] = [], uvs: number[] = [];
  for (let b = 0; b < 9; b++) {
    const a = rnd() * 6.28, r = rnd() * 0.45, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.3 + rnd() * 0.45, w = 0.035, lx = (rnd() - 0.5) * 0.25 - 0.18;
    pos.push(x - w, 0, z, x + w, 0, z, x + lx, h, z + (rnd() - 0.5) * 0.2);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  const patch = mx_noise_float(positionWorld.mul(0.3)).add(0.5);
  mat.colorNode = mix(color(0x222b17), mix(color(0x55602f), color(0x8a7a48), patch), uv().y);
  const gust = sin(uTime.mul(2.3).add(positionLocal.x.mul(0.31)).add(positionLocal.z.mul(0.17))).mul(0.5).add(sin(uTime.mul(5.1).add(positionLocal.x.mul(1.3))).mul(0.18)).add(1);
  const bend = uv().y.mul(uv().y);
  mat.positionNode = positionLocal.add(vec3(-0.45, -0.16, -0.14).mul(bend).mul(gust));
  const MAX = 24000;
  const inst = new THREE.InstancedMesh(g, mat, MAX);
  const list = [...cols.values()].filter((c) => c.top > 9.5 && shore(c.x, c.z) < -2.5);
  const m = new THREE.Object3D();
  let k = 0;
  for (; k < MAX && list.length; k++) {
    const c = list[Math.floor(rnd() * list.length)]!;
    m.position.set(c.x + (rnd() - 0.5) * 1.5, c.top - 0.12, c.z + (rnd() - 0.5) * 1.5);
    m.rotation.set(0, (rnd() - 0.5) * 1.2, 0);
    m.scale.setScalar((0.6 + rnd() * 0.8) * smooth(-1, -9, shore(c.x, c.z)) + 0.35);
    m.updateMatrix(); inst.setMatrixAt(k, m.matrix);
  }
  inst.count = k;
  inst.receiveShadow = true;
  return inst;
}
