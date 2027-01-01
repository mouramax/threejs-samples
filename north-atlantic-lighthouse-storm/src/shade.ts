import * as THREE from 'three/webgpu';
import { Fn, abs, color, float, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, uniform, vec3, cameraViewMatrix, attribute } from 'three/tsl';

export const uTime = uniform(0);
export const uDrain = uniform(0);
export const uSplash = uniform(0);

/** wet, streaming, lichened stone shared by rock and tower */
export function stoneMaterial(opts: { base: number; dark: number; lichen: number; vertexAO: boolean; bump: number; wetTop: number }): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const p = positionWorld;
  const big = mx_noise_float(p.mul(0.23));
  const mid = mx_noise_float(p.mul(1.1));
  const fine = mx_noise_float(p.mul(4.3));
  const wetLine = float(opts.wetTop).add(big.mul(2.5)).add(mid.mul(0.8)).add(uSplash.mul(5));
  const wet = smoothstep(wetLine.sub(2.5), wetLine.add(1.5), p.y).oneMinus().toVar('wet');
  // runoff: threads that travel downward over steep faces
  const flow = mx_noise_float(vec3(p.x.mul(1.05).add(mid.mul(0.6)), p.y.mul(0.12).add(uTime.mul(0.75)), p.z.mul(1.05)));
  const steep = smoothstep(0.75, 0.2, normalWorld.y);
  const reach = smoothstep(wetLine.add(6), wetLine, p.y);
  const stream = smoothstep(0.2, 0.42, flow).mul(steep).mul(reach).mul(uDrain).toVar('stream');
  const edge = smoothstep(0.02, 0.1, abs(flow.sub(0.33))).oneMinus().mul(steep).mul(reach).mul(uDrain).toVar('edge');
  const bent = p.add(vec3(flow.mul(stream).mul(0.5), flow.mul(stream).mul(-0.35), 0));
  const grain = mx_noise_float(bent.mul(2.2)).mul(0.5).add(mx_noise_float(bent.mul(7)).mul(0.25));
  const rock = mix(color(opts.dark), color(opts.base), big.mul(0.9).add(grain).add(0.5).clamp());
  const lichenMask = smoothstep(0.08, 0.32, mid.add(fine.mul(0.5)).add(big.mul(0.3))).mul(smoothstep(5, 11, p.y)).mul(opts.lichen).mul(wet.oneMinus());
  const lich = mix(color(0x6f7466), color(0x7d6a38), smoothstep(-0.1, 0.3, fine));
  let albedo: THREE.Node<'color'> | any = mix(rock, lich, lichenMask);
  albedo = albedo.mul(mix(float(1), float(0.45), wet)).mul(stream.mul(-0.15).add(1));
  if (opts.vertexAO) albedo = albedo.mul(attribute('ao', 'float'));
  m.colorNode = albedo;
  m.roughnessNode = mix(float(0.92), mid.mul(0.2).add(0.45), wet).sub(stream.mul(0.62)).clamp(0.05, 1);
  const n = vec3(mx_noise_float(bent.mul(3.1)), mx_noise_float(bent.mul(3.1).add(19)), mx_noise_float(bent.mul(3.1).add(41)));
  const nw = normalWorld.add(n.mul(float(opts.bump).mul(stream.mul(-0.7).add(1)))).normalize();
  m.normalNode = cameraViewMatrix.transformDirection(nw);
  m.emissiveNode = color(0x8fa9c4).mul(edge.mul(0.028));
  return m;
}
export { Fn };
