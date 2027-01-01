import * as THREE from 'three/webgpu';
import { fbm, smooth } from './rng';

export const SUN = new THREE.Vector3(0.66, 0.15, -0.74).normalize();

/** HDR storm sky painted once into an equirect map: backdrop and environment are the same world. */
export function skyTexture(): THREE.DataTexture {
  const W = 1536, H = 768;
  const data = new Uint16Array(W * H * 4);
  const h = THREE.DataUtils.toHalfFloat;
  const sunAz = Math.atan2(SUN.z, SUN.x);
  for (let j = 0; j < H; j++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI;
    for (let i = 0; i < W; i++) {
      const az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      const x = Math.cos(el) * Math.cos(az), y = Math.sin(el), z = Math.cos(el) * Math.sin(az);
      let r: number, g: number, b: number;
      if (y < -0.02) { r = 0.025; g = 0.04; b = 0.05; }
      else {
        const k = 1 / (Math.max(y, 0) + 0.16);
        const cx = x * k, cz = z * k;
        const warp = fbm(cx * 0.9, 7, cz * 0.9, 4) * 1.8;
        const c = fbm(cx * 1.3 + warp, 1, cz * 1.3 - warp, 6);
        const fine = fbm(cx * 4.2 + warp, 5, cz * 4.2, 4);
        const dens = smooth(0.32, 0.66, c + (fine - 0.47) * 0.35);
        const hor = Math.pow(1 - Math.max(y, 0), 5);
        const mass = smooth(0.38, 0.62, fbm(cx * 0.45 - warp * 0.4, 9, cz * 0.45, 4));
        const lum = (0.02 + 0.17 * (1 - dens) + 0.06 * smooth(0.5, 0.7, fine) * dens) * (1 - 0.6 * mass * (1 - hor)) + 0.13 * hor;
        const dim = 1 - 0.5 * smooth(0.07, 0.3, y);
        r = lum * 0.82 * dim; g = lum * 0.98 * dim; b = lum * 1.18 * dim;
        let dA = Math.abs(az - sunAz); if (dA > Math.PI) dA = Math.PI * 2 - dA;
        const near = Math.exp(-((dA / 1.05) ** 2));
        const streak = fbm(az * 3.5 + warp, el * 38, 2, 5);
        const slot = smooth(0.005, 0.035, y) * (1 - smooth(0.1 + 0.12 * streak, 0.22 + 0.12 * streak, y));
        const open = near * slot * smooth(0.36, 0.62, streak);
        r += open * 2.6; g += open * 1.35; b += open * 0.5;
        const under = near * smooth(0.1, 0.2, y) * (1 - smooth(0.2, 0.5, y)) * dens * smooth(0.45, 0.62, fine);
        r += under * 0.55; g += under * 0.26; b += under * 0.1;
        const ang = Math.acos(Math.min(1, x * SUN.x + y * SUN.y + z * SUN.z));
        const glow = Math.exp(-ang / 0.14) * 0.9 * (1 - dens * 0.8) + (ang < 0.012 ? 14 : 0);
        r += glow; g += glow * 0.68; b += glow * 0.38;
      }
      const p = (j * W + i) * 4;
      data[p] = h(r); data[p + 1] = h(g); data[p + 2] = h(b); data[p + 3] = h(1);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
