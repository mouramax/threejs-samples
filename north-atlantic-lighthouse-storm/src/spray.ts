import * as THREE from 'three/webgpu';
import { Fn, If, cameraViewMatrix, cameraPosition, color, dot, float, hash, instanceIndex, instancedArray, length, max, mix, screenDPR, select, smoothstep, texture, uint, uniform, uniformArray, uv, vec2, vec3, vec4, viewportSize } from 'three/tsl';
import { MAP } from './land';
import { DIR } from './waves';
import { SUN } from './sky';

// three slots: a slot is reused only after its drops have died, and each crash gets a third of the pool
export const SLOTS = 3;
export const burstA = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, -99, 0, -99));
export const burstB = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 8, 0, 0));
export const uBreak = uniform(0);
export const uNow = uniform(0), uPrev = uniform(-1), uDt = uniform(1 / 30), uGust = uniform(1);

export function spray(count: number, land: THREE.DataTexture) {
  const P = instancedArray(count, 'vec4'), V = instancedArray(count, 'vec4');
  const A = uniformArray(burstA, 'vec4'), B = uniformArray(burstB, 'vec4');
  const init = Fn(() => {
    P.element(instanceIndex).assign(vec4(0, -50, 0, 99));
    V.element(instanceIndex).assign(vec4(0, 0, 0, 0));
  })().compute(count);

  const update = Fn(() => {
    const i = instanceIndex;
    const slot = i.mod(uint(SLOTS));
    const a = vec4(A.element(slot) as any), b = vec4(B.element(slot) as any);
    const seed = i.add(uint(b.w).mul(uint(7919)));
    const r = (k: number) => hash(seed.add(uint(k * 1000003)));
    const clump = i.div(uint(SLOTS * 260)).add(uint(b.w).mul(uint(131)));
    const c = (k: number) => hash(clump.add(uint(k * 90001)));
    const T = a.w.add(r(1).pow2().mul(0.55)).add(c(9).mul(0.22));
    const P0 = P.element(i), V0 = V.element(i);
    If(T.greaterThan(uPrev).and(T.lessThanEqual(uNow)), () => {
      const perp = vec3(-DIR.z, 0, DIR.x), fwd = vec3(DIR.x, 0, DIR.z);
      const lat = c(1).sub(0.5).add(r(2).sub(0.5).mul(0.14)).toVar();
      const centre = float(1).sub(lat.abs().mul(1.25)).toVar();
      const s = b.z;
      const type = c(2).add(r(3).sub(0.5).mul(0.2)).toVar();
      const origin = a.xyz.add(perp.mul(lat.mul(b.y))).add(fwd.mul(r(4).sub(0.5).mul(2.4))).add(vec3(0, r(5).mul(2.5), 0));
      const jit = vec3(r(6).sub(0.5), r(7).sub(0.5), r(8).sub(0.5));
      const jet = perp.mul(lat.mul(9).add(c(3).sub(0.5).mul(13))).add(fwd.mul(c(4).sub(0.68).mul(14)));
      const up = select(type.lessThan(0.55), c(5).pow(0.7).mul(27).add(13).mul(centre.mul(0.7).add(0.3)), select(type.lessThan(0.86), c(5).mul(13).add(4), c(5).mul(9).add(2)));
      const out = select(type.lessThan(0.55), float(0.75), float(1.7));
      const speed = r(9).pow(0.45).mul(0.6).add(0.48);
      const v = jet.mul(out).add(vec3(0, up, 0)).mul(s).mul(speed).add(jit.mul(r(10).mul(5).add(1)));
      P0.assign(vec4(origin.add(jit.mul(0.8)), 0));
      V0.assign(vec4(v, r(11).mul(3.5).add(4.5)));
      If(r(12).greaterThan(s.mul(s).add(0.1)), () => { V0.w.assign(0); });
    }).Else(() => {
      If(P0.w.lessThan(V0.w), () => {
        const age = P0.w.add(uDt).toVar();
        const mist = smoothstep(1.3, 3.8, age);
        const k = mix(hash(i).mul(0.14).add(0.05), float(2.0), mist);
        const wind = vec3(-9, 0, -3.2).mul(uGust);
        const acc = vec3(0, mix(float(-9.81), float(-1.3), mist), 0).sub(V0.xyz.sub(wind).mul(k));
        const v = V0.xyz.add(acc.mul(uDt)).toVar();
        const p = P0.xyz.add(v.mul(uDt)).toVar();
        // tower: water climbs and sheets round the stone
        const rad = length(p.xz);
        const R = select(p.y.lessThan(8.9), float(6.7), select(p.y.lessThan(25), float(4.3).sub(p.y.sub(4.4).mul(0.06)), float(3.1)));
        If(rad.lessThan(R).and(p.y.lessThan(32)), () => {
          const n = vec3(p.x, 0, p.z).div(max(rad, 0.01));
          p.assign(vec3(n.x.mul(R), p.y, n.z.mul(R)));
          v.subAssign(n.mul(dot(v, n).min(0).mul(1.25)));
          v.mulAssign(vec3(0.93, 0.985, 0.93));
        });
        const uvw = p.xz.sub(vec2(MAP.x0, MAP.z0)).div(MAP.size);
        const floorY = max(texture(land, uvw.clamp(0, 1)).level(float(0)).g, 0);
        If(p.y.lessThan(floorY).and(v.y.lessThan(0)), () => {
          p.y.assign(floorY.add(0.03));
          v.assign(vec3(v.x.mul(0.35), 0, v.z.mul(0.35)));
          age.addAssign(uDt.mul(5));
        });
        P0.assign(vec4(p, age));
        V0.assign(vec4(v, V0.w));
      });
    });
  })().compute(count);

  const mat = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
  const pa = P.toAttribute(), va = V.toAttribute();
  const age = pa.w, life = va.w;
  const t = age.div(max(life, 0.01)).clamp();
  const alive = age.lessThan(life);
  const rnd = hash(instanceIndex.add(uint(5)));
  const puff = hash(instanceIndex.add(uint(91))).lessThan(0.028);
  const mist = smoothstep(1.2, 3.6, age);
  const diam = select(puff, mix(float(1.2), float(3.6), t), mix(float(0.24), float(0.055), smoothstep(0.04, 0.75, t)).mul(rnd.pow(3).mul(1.6).add(0.55)));
  const viewDist = length(pa.xyz.sub(cameraPosition));
  const px = diam.mul(viewportSize.y.div(screenDPR)).mul(1.3).div(max(viewDist, 1));
  mat.positionNode = select(alive, pa.xyz, vec3(0, -500, 0));
  // streak each drop along its on-screen motion
  const vv = cameraViewMatrix.mul(vec4(va.xyz, 0)).xy;
  const speed = length(vv);
  const dir = vv.div(max(speed, 0.001));
  const stretch = select(puff, float(1), speed.div(9).clamp(0, 2.2).add(1));
  mat.sizeNode = select(alive, px.clamp(1.3, 90).mul(stretch.sqrt()), float(0));
  const fade = smoothstep(0, 0.02, t).mul(smoothstep(0.55, 1, t).oneMinus()).mul(mix(float(1), float(0.75), mist));
  const cover = px.div(1.3).clamp(0.15, 1);
  const alpha = select(puff, mix(float(0.05), float(0.03), smoothstep(0.3, 2.5, age)), rnd.mul(0.25).add(0.2).mul(cover)).mul(fade);
  const o = uv().sub(0.5);
  const local = vec2(dot(o, dir), dot(o, vec2(dir.y.negate(), dir.x)).mul(stretch));
  const disc = smoothstep(0.08, 0.5, length(local)).oneMinus();
  // a bigger pool draws fainter drops, so ?q=ultra adds grain, not a white slab
  mat.opacityNode = disc.mul(alpha).mul(Math.min(1, (2 ** 20 / count) ** 0.7));
  const look = pa.xyz.sub(cameraPosition).normalize();
  const fwdScatter = dot(look, vec3(SUN.x, SUN.y, SUN.z)).max(0).pow(4);
  const sunlit = smoothstep(-4, 7, dot(pa.xyz, vec3(SUN.x, 0.55, SUN.z)));
  const sky = color(0x8599ad).mul(mix(float(0.55), float(1.05), smoothstep(1, 22, pa.y)));
  const sun = vec3(1.0, 0.66, 0.38).mul(fwdScatter.mul(0.9).add(0.28)).mul(sunlit).mul(uBreak.mul(0.7).add(1));
  const fold = hash(instanceIndex.div(uint(SLOTS * 260)).add(uint(17)));
  mat.colorNode = sky.add(sun).mul(rnd.mul(0.3).add(0.82)).mul(fold.mul(0.55).add(0.64));
  const sprite = new THREE.Sprite(mat);
  sprite.count = count;
  sprite.frustumCulled = false;
  sprite.renderOrder = 2;
  return { sprite, init, update };
}
