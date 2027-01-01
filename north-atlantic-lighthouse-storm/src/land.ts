import * as THREE from 'three/webgpu';
import { fbm, noise3, smooth } from './rng';

const capsule = (x: number, z: number, ax: number, az: number, bx: number, bz: number, r: number) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t) - r;
};
/** signed distance to the shoreline, negative on land */
export function shore(x: number, z: number): number {
  const wob = (fbm(x * 0.09, 0, z * 0.09) - 0.47) * 8;
  let d = Math.min(Math.hypot(x, z) - 10, capsule(x, z, -12, -5, -190, -24, 19));
  d = Math.max(d, -(Math.hypot(x + 27, z - 13) - 11));
  return d + wob * smooth(7, 16, Math.hypot(x, z));
}
/** ground height of the headland before column quantisation */
export function ground(x: number, z: number): number {
  const d = shore(x, z);
  if (d > 1.5) return -6;
  const inland = smooth(-9, -28, x);
  const top = 4.4 + inland * (13 + (fbm(x * 0.055, 3, z * 0.055) - 0.47) * 15 + smooth(-35, -90, x) * 4);
  const cleft = smooth(0.62, 0.72, noise3(x * 0.17, 1, z * 0.09)) * smooth(-14, -1, d) * inland;
  return Math.min(top, 1.2 - d * (1.4 + noise3(x * 0.11, 8, z * 0.11) * 2.6)) - cleft * 7;
}

export const MAP = { x0: -220, z0: -120, size: 260, n: 384 } as const;
/** RG float map: r = shore distance, g = ground height */
export function landTexture(tops: (x: number, z: number) => number): THREE.DataTexture {
  const { n, size, x0, z0 } = MAP;
  const data = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * size, z = z0 + ((j + 0.5) / n) * size;
    const k = (j * n + i) * 4;
    data[k] = shore(x, z); data[k + 1] = tops(x, z);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
export { noise3 };
