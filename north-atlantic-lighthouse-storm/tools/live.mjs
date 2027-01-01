// behaviour checks on the live loop: frames advance, hidden tab pauses, reduced motion holds, two loads match
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(process.env.PLAYWRIGHT_PATH ?? 'playwright'); }
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const srv = http.createServer((q, r) => { let p = path.join(dist, q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (!fs.existsSync(p)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : 'text/html'); fs.createReadStream(p).pipe(r); }).listen(0);
await new Promise((r) => srv.on('listening', r));
const base = `http://localhost:${srv.address().port}/`;
const args = process.platform === 'linux'
  ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=vulkan', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface', '--disable-gpu-watchdog', '--disable-background-networking']
  : ['--enable-unsafe-webgpu', '--enable-features=WebGPU', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--disable-background-networking'];
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args });
const errors = [], outside = [];
const open = async (query, opts = {}) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, ...opts });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) outside.push(r.url()); });
  await page.goto(base + query);
  await page.waitForFunction(() => window.__scene?.ready, null, { timeout: 120000 });
  return page;
};
const hash = async (page, t) => createHash('sha1').update(await page.evaluate(async (t) => { await window.__scene.seek(t); await window.__scene.render(); return document.querySelector('canvas').toDataURL(); }, t)).digest('hex').slice(0, 12);
const a = await open('?capture&q=low&t=1'), b = await open('?capture&q=low&t=1');
console.log('two loads, same frame:', await hash(a, 27.4), await hash(b, 27.4));
await a.close(); await b.close();
const still = await open('?q=low', { reducedMotion: 'reduce' });
const f0 = await still.evaluate(() => [window.__scene.frame, window.__scene.simTime]); await still.waitForTimeout(4000);
console.log('reduced motion frame/time', f0, await still.evaluate(() => [window.__scene.frame, window.__scene.simTime]));
await still.close();
const live = await open('?q=low');
const at = () => live.evaluate(() => ({ frame: window.__scene.frame, simTime: +window.__scene.simTime.toFixed(2), frameMs: window.__scene.frameMs, phase: window.__scene.phase }));
await live.waitForTimeout(3000); const s1 = await at(); await live.waitForTimeout(15000); const s2 = await at();
console.log('live', s1, s2);
const hide = (h) => live.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
await hide(true); await live.waitForTimeout(3000); const h1 = await at(); await live.waitForTimeout(5000); const h2 = await at();
console.log('hidden', h1.frame, '->', h2.frame);
await hide(false); await live.waitForTimeout(6000); console.log('resumed', (await at()).frame);
console.log('console errors/warnings:', errors.slice(0, 6)); console.log('requests outside server:', outside);
await browser.close(); srv.close();
