export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h3 = (x: number, y: number, z: number) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const s = (t: number) => t * t * (3 - 2 * t);
const l = (a: number, b: number, t: number) => a + (b - a) * t;
/** value noise, 0..1 */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = s(x - i), v = s(y - j), w = s(z - k);
  return l(
    l(l(h3(i, j, k), h3(i + 1, j, k), u), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    l(l(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), l(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}
export function fbm(x: number, y: number, z: number, oct = 4): number {
  let a = 0.5, f = 1, sum = 0;
  for (let o = 0; o < oct; o++) { sum += a * noise3(x * f, y * f, z * f); a *= 0.5; f *= 2.03; }
  return sum;
}
export const smooth = (a: number, b: number, x: number) => s(Math.min(1, Math.max(0, (x - a) / (b - a))));
