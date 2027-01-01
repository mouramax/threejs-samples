// usage: node tools/capture.mjs <quality> <WxH> name:t:view ...
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const srv = http.createServer((q, r) => { let p = path.join(dist, q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (!fs.existsSync(p)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : 'text/html'); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise((r) => srv.on('listening', r));
const base = `http://localhost:${srv.address().port}/`;
const [quality, size, ...shots] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
fs.mkdirSync(path.join(root, 'captures'), { recursive: true });
const args = process.platform === 'linux'
  ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=vulkan', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface', '--disable-gpu-watchdog', '--disable-background-networking']
  : ['--enable-unsafe-webgpu', '--enable-features=WebGPU', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--disable-background-networking'];
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR ?? 1) });
const log = [], external = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 700)); });
page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) external.push(r.url()); });
const t0 = Date.now();
await page.goto(`${base}?capture&q=${quality}&t=1`);
await page.waitForFunction(() => window.__scene?.ready, null, { timeout: 180000 }).catch(() => log.push('not ready'));
console.log('load ms', Date.now() - t0);
if (process.env.STRIKES) console.log(await page.evaluate(() => window.__scene.strikes.map((c) => [+c.time.toFixed(1), c.strength.toFixed(2), c.site].join(' '))));
for (const s of shots) {
  const [name, t, view] = s.split(':');
  const a = Date.now();
  const st = await page.evaluate(async ([t, view]) => { const s = window.__scene; await s.setView(view); await s.seek(t);
    await s.render(); const png = document.querySelector('canvas').toDataURL('image/png');
    return { png, backend: s.backend, gpu: s.gpu, particles: s.particles, simTime: s.simTime, phase: s.phase, camera: s.camera, frame: s.frame }; }, [Number(t), view]);
  fs.writeFileSync(path.join(root, 'captures', name + '.png'), Buffer.from(st.png.split(',')[1], 'base64')); delete st.png;
  console.log(name, Date.now() - a, 'ms', JSON.stringify(st));
}
console.log('console:', log.slice(0, 8));
console.log('external requests:', external);
await browser.close(); srv.close();
