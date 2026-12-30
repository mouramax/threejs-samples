import { build } from 'esbuild';
import { writeFileSync } from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, legalComments: 'inline' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
writeFileSync('violin-workshop.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Violin-Maker's Workshop</title><meta name="claude:search" content="An interactive 3D luthier workbench in late-afternoon light: a varnished violin on a cloth, with hand planes, gouges, jars and wood shavings. Drag to look around, scroll to move closer, and press keys 1 to 7 for close views."><link rel="icon" href="data:,">
<style>
html,body{margin:0;height:100%;overflow:hidden;background:#1a0f08;font:14px/1.4 Georgia,serif;color:#e9d6b4}
canvas{display:block;width:100%;height:100%;touch-action:none;opacity:0;transition:opacity .6s}
.ready canvas{opacity:1}
h1{position:fixed;left:24px;bottom:34px;margin:0;font:italic 400 22px Georgia,serif;text-shadow:0 1px 8px #000;pointer-events:none}
p{position:fixed;left:24px;bottom:14px;margin:0;font-size:12px;opacity:.8;text-shadow:0 1px 6px #000;pointer-events:none}
#load{position:fixed;inset:0;display:grid;place-items:center;font-style:italic}.ready #load{display:none}
</style></head><body>
<div id="load">Warming the glue pot…</div>
<h1>The Violin-Maker's Workshop</h1><p>Drag to look around · scroll to lean in · keys 1–7 for close views</p>
<script type="module">${js}</script></body></html>`);
