import * as THREE from 'three/webgpu';
import { Fn, abs, cameraPosition, cameraViewMatrix, color, exp, float, max, mix, mx_noise_float, positionLocal, positionWorld, pow, select, sin, smoothstep, texture, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { MAP } from './land';
import { DIR } from './waves';
import { uSplash, uTime } from './shade';

export const uCrest = Array.from({ length: 4 }, () => new THREE.Vector4(1e4, 0, 0, 0));
export const uSwell = uniform(1);

export function ocean(land: THREE.DataTexture): THREE.Mesh {
  const N = 420;
  const g = new THREE.PlaneGeometry(2, 2, N, N);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    const w = (t: number) => Math.sign(t) * (Math.abs(t) * 130 + Math.abs(t) ** 4 * 2400);
    p.setXYZ(i, w(u), 0, -w(v));
  }
  g.computeBoundingSphere();
  const crests = uniformArray(uCrest, 'vec4');
  const d = vec2(DIR.x, DIR.z);
  const shoreAt = (q: any) => {
    const uvw = q.sub(vec2(MAP.x0, MAP.z0)).div(MAP.size);
    const inside = uvw.x.greaterThan(0).and(uvw.x.lessThan(1)).and(uvw.y.greaterThan(0)).and(uvw.y.lessThan(1));
    return select(inside, texture(land, uvw).level(float(0)).r, float(60));
  };
  const wave = (q: any, ang: number, len: number, amp: number) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const dir = vec2(DIR.x * c - DIR.z * s, DIR.x * s + DIR.z * c);
    const k = (Math.PI * 2) / len;
    const ph = q.dot(dir).mul(k).sub(uTime.mul(Math.sqrt(9.81 * k))).add(sin(q.x.mul(7.3 / len).add(q.y.mul(4.1 / len)).add(ang * 5)).mul(1.1)).add(sin(q.y.mul(9.7 / len).sub(q.x.mul(3.3 / len)).add(len)).mul(0.9));
    return pow(sin(ph).mul(0.5).add(0.5), 1.7).mul(2).sub(0.7).mul(amp);
  };
  /** returns (height, breaker profile, shore distance) */
  const surface = Fn(([q_]: any[]) => {
    const q = vec2(q_);
    const sd = shoreAt(q);
    const h = wave(q, 0, 58, 1.25).add(wave(q, 0.42, 33, 0.7)).add(wave(q, -0.55, 19, 0.42))
      .add(wave(q, 0.9, 8.5, 0.19)).add(wave(q, -1.2, 5.1, 0.11)).mul(uSwell)
      .mul(smoothstep(-2, 14, sd).mul(0.65).add(0.35)).toVar();
    const along = q.dot(vec2(-DIR.z, DIR.x));
    const qd = q.dot(d).add(sin(along.mul(0.083)).mul(2.6)).add(sin(along.mul(0.197).add(1.7)).mul(1.3));
    const prof = float(0).toVar();
    for (let i = 0; i < 4; i++) {
      const c = crests.element(i) as any;
      const x = qd.sub(c.x);
      const w = select(x.greaterThan(0), float(2.6), float(9));
      const e = exp(x.div(w).pow2().negate());
      const lat = sin(along.mul(0.071).add(c.z)).mul(0.22).add(sin(along.mul(0.173).add(c.z.mul(2.3))).mul(0.14)).add(0.9);
      const shoal = smoothstep(65, 6, sd).mul(0.55).add(0.45);
      const a = c.y.mul(shoal).mul(lat).mul(smoothstep(-1.5, 3, sd));
      h.addAssign(e.mul(a));
      prof.assign(max(prof, e.mul(a).div(5)));
    }
    return vec3(h, prof, sd);
  });
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const s0 = surface(positionLocal.xz).toVar();
  m.positionNode = positionLocal.add(vec3(d.x.mul(s0.y.pow2()).mul(3.2), s0.x, d.y.mul(s0.y.pow2()).mul(3.2)));
  const q = positionWorld.xz;
  const e = 0.45;
  const c0 = surface(q).toVar('c0');
  const hx = surface(q.add(vec2(e, 0))).x, hz = surface(q.add(vec2(0, e))).x;
  const dist = positionWorld.sub(cameraPosition).length();
  const rip = smoothstep(300, 50, dist);
  const wq = vec2(q.x.add(uTime.mul(3.5)), q.y.add(uTime.mul(1.4)));
  const n1 = mx_noise_float(vec3(wq.mul(0.75), uTime.mul(0.6))), n2 = mx_noise_float(vec3(wq.mul(0.75).add(31), uTime.mul(0.6)));
  const n3 = mx_noise_float(wq.mul(2.6)), n4 = mx_noise_float(wq.mul(2.6).add(57));
  const nw = vec3(c0.x.sub(hx).div(e).add(n1.mul(0.22).add(n3.mul(0.13)).mul(rip)), 1, c0.x.sub(hz).div(e).add(n2.mul(0.22).add(n4.mul(0.13)).mul(rip))).normalize();
  m.normalNode = cameraViewMatrix.transformDirection(nw);
  const drift = vec2(q.dot(vec2(0.94, 0.33)).mul(0.035).add(uTime.mul(0.32)), q.dot(vec2(-0.33, 0.94)).mul(0.24));
  const streak = smoothstep(0.3, 0.7, mx_noise_float(drift).add(mx_noise_float(drift.mul(3.1)).mul(0.5)));
  const lace = mx_noise_float(vec3(q.mul(0.9), uTime.mul(0.45))).add(mx_noise_float(vec3(q.mul(2.7), uTime.mul(0.8))).mul(0.55));
  const patch = mx_noise_float(q.mul(0.16).add(uTime.mul(0.12)));
  const crest = smoothstep(0.34, 0.82, c0.y.add(patch.mul(0.22)));
  const rocks = smoothstep(13, 0, c0.z.add(patch.mul(6))).mul(uSplash.mul(0.4).add(0.9));
  const cap = smoothstep(1.0, 2.3, c0.x.add(patch.mul(1.6)));
  const cover = crest.add(rocks).add(cap.mul(0.6)).add(streak.mul(0.34)).clamp(0, 1.2);
  const foam = smoothstep(float(0.62).sub(cover.mul(0.95)), float(0.95).sub(cover.mul(0.7)), lace).mul(smoothstep(0.02, 0.2, cover)).toVar('foam');
  const shallow = smoothstep(22, 1, c0.z);
  const body = mix(color(0x06141a), color(0x1d4a47), shallow.add(smoothstep(0.5, 2.8, c0.x).mul(0.45)).add(crest.mul(0.5)).clamp());
  const aer = mix(body, color(0x4f7f7c), cover.mul(0.45).clamp());
  m.colorNode = mix(aer, color(0xbfcbd0), foam);
  m.roughnessNode = mix(float(0.15).add(smoothstep(60, 320, dist).mul(0.36)), float(0.75), foam);
  m.emissiveNode = color(0x123f3e).mul(smoothstep(0.45, 0.9, c0.y).mul(foam.oneMinus()).mul(0.22)).add(abs(n1).mul(0));
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
