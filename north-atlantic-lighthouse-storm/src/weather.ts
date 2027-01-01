import * as THREE from 'three/webgpu';
import { cameraPosition, color, exp, fract, instancedBufferAttribute, length, mx_noise_float, sin, smoothstep, uv, vec2, vec3, viewportSize, screenDPR, float, max } from 'three/tsl';
import { mulberry32 } from './rng';
import { uTime } from './shade';

function sprites(n: number, seed: number) {
  const rnd = mulberry32(seed);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < a.length; i++) a[i] = rnd();
  return instancedBufferAttribute<'vec3'>(new THREE.InstancedBufferAttribute(a, 3), 'vec3');
}
function make(mat: THREE.PointsNodeMaterial, n: number) {
  const s = new THREE.Sprite(mat);
  s.count = n; s.frustumCulled = false; s.renderOrder = 3;
  return s;
}
export function weather(): THREE.Group {
  const g = new THREE.Group();
  const px = viewportSize.y.div(screenDPR);
  // rain, wrapped in a box that travels with the drone
  const r = sprites(4200, 11);
  const rain = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
  const box = vec3(70, 44, 70);
  const moved = r.mul(box).add(vec3(-11, -19, -4).mul(uTime));
  const rp = fract(moved.sub(cameraPosition).div(box).add(0.5)).sub(0.5).mul(box).add(cameraPosition);
  rain.positionNode = rp;
  rain.sizeNode = px.mul(0.62).div(max(length(rp.sub(cameraPosition)), 5)).clamp(3, 70);
  const u = uv().sub(0.5);
  const squall = smoothstep(-0.25, 0.45, mx_noise_float(rp.xz.mul(0.03).add(vec2(uTime.mul(0.35), 0))));
  rain.opacityNode = exp(u.x.sub(u.y.mul(0.42)).mul(34).pow2().negate()).mul(smoothstep(0.5, 0.15, u.y.abs())).mul(0.2).mul(squall);
  rain.colorNode = color(0x9fb1c2);
  g.add(make(rain, 4200));
  // spindrift veils torn off the sea
  const s = sprites(420, 23);
  const veil = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
  const x = fract(s.x.sub(uTime.mul(0.028))).mul(260).sub(130);
  const z = fract(s.z.sub(uTime.mul(0.01))).mul(220).sub(150);
  const vp = vec3(x, s.y.pow(2).mul(9).add(1.2).add(sin(uTime.mul(0.7).add(s.x.mul(40)))), z);
  veil.positionNode = vp;
  const dist = length(vp.sub(cameraPosition));
  veil.sizeNode = px.mul(s.y.mul(8).add(7)).div(max(dist, 8)).clamp(2, 420);
  const q = uv().sub(0.5);
  const tex = mx_noise_float(vec3(uv().mul(vec2(3, 7)).add(s.xz.mul(50)), uTime.mul(0.25))).add(0.55).clamp();
  const offTower = smoothstep(9, 24, length(vec2(x, z)));
  veil.opacityNode = smoothstep(0.5, 0.05, length(q.mul(vec2(1, 2.2)))).mul(tex).mul(smoothstep(12, 45, dist)).mul(offTower).mul(0.11).mul(float(1));
  veil.colorNode = color(0x93a6b6);
  g.add(make(veil, 420));
  return g;
}
