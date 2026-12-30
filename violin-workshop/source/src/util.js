import * as THREE from 'three/webgpu';

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, s = 0, o = 4) => {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < o; i++) { v += a * noise(x * f, y * f, s + i); a *= 0.5; f *= 2.03; }
  return v / (1 - Math.pow(0.5, o));
};
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
export let maxAniso = 16;
export const setAniso = (a) => { maxAniso = a; };

export function tex(c, { srgb = false, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

// fn(u, v) -> [r,g,b] in 0..255; v = 0 is the bottom of the texture
export function paint(w, h, fn) {
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h), d = img.data;
  for (let j = 0; j < h; j++) {
    const v = 1 - (j + 0.5) / h;
    for (let i = 0; i < w; i++) {
      const p = fn((i + 0.5) / w, v), k = (j * w + i) * 4;
      d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return [c, g];
}

// tangent-space normal map from a height canvas (red channel)
export function normalFromHeight(src, strength = 2, wrap = false) {
  const w = src.width, h = src.height;
  const s = src.getContext('2d').getImageData(0, 0, w, h).data;
  const at = (x, y) => {
    if (wrap) { x = (x + w) % w; y = (y + h) % h; } else { x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1); }
    return s[(y * w + x) * 4] / 255;
  };
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), k = (y * w + x) * 4;
    d[k] = (-dx / l * 0.5 + 0.5) * 255; d[k + 1] = (-dy / l * 0.5 + 0.5) * 255;
    d[k + 2] = (1 / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

let blobTex = null;
// soft contact decal laid flat on a surface (baked gradient half of a junction)
export function contactDecal(w, d, strength = 0.6, round = true) {
  if (!blobTex) blobTex = {};
  const key = round ? 'r' : 'b';
  if (!blobTex[key]) {
    const [c] = paint(128, 128, (u, v) => {
      const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2;
      const a = round ? Math.pow(clamp(1 - Math.hypot(x, y), 0, 1), 1.4)
        : smooth(1, 0.45, x) * smooth(1, 0.45, y);
      return [a * 255, a * 255, a * 255];
    });
    blobTex[key] = tex(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({
    color: 0x0c0602, alphaMap: blobTex[key], transparent: true, opacity: strength, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  m.userData.decal = true;
  return m;
}

export function shadowed(obj) {
  obj.traverse((o) => { if (o.isMesh && !o.userData.decal) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

// drop a group so its lowest vertex rests on height y
export function rest(obj, y = 0) {
  obj.updateMatrixWorld(true);
  let min = Infinity; const v = new THREE.Vector3();
  obj.traverse((o) => {
    if (!o.isMesh || o.userData.decal) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) min = Math.min(min, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y);
  });
  obj.position.y += y - min;
  return obj;
}
