import fs from 'node:fs';
let s = fs.readFileSync(new URL('./capture.mjs', import.meta.url), 'utf8');
s = s.replace("for (const s of shots) {", `for (const n of [1]) {
  console.log('frame ms at', width, height, quality, await page.evaluate(async () => { const s = window.__scene; await s.seek(27.4);     const one = async () => { const a = performance.now(); await s.render(); await s.gpuDone(); return performance.now() - a; };
    await one(); const v = []; for (let i = 0; i < 3; i++) v.push(Math.round(await one())); return v; }));
}
for (const s of shots) {`);
fs.writeFileSync(new URL('./.perf-run.mjs', import.meta.url), s);
await import('./.perf-run.mjs');
