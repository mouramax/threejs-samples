# threejs-samples

Samples produced while testing a custom Three.js agent skill: each scene below
is a single-shot build by an LLM — one prompt, no iterations, fully procedural
(geometry and textures generated in code, zero external assets).

## violin-workshop

**The Violin-Maker's Workshop** — a luthier workbench at late afternoon: a
varnished violin resting on a velvet cloth, hand planes, gouges, jars of
pigment and wood shavings.

**Live demo:** https://mouramax.github.io/threejs-samples/violin-workshop/

| The bench | The instrument |
|---|---|
| ![The bench](violin-workshop/screenshots/hero.png) | ![The violin](violin-workshop/screenshots/close-view.png) |

- **Model:** Claude Sonnet 5.6, reasoning effort Medium
- **Mode:** single-shot — one prompt, no follow-ups
- **Assets:** 100% procedural, no downloads
- **Time:** ~31 minutes, more than half of it spent on verification — the
  skill ships scripts that check composition guides, exposure and clipping,
  lighting/haze and contact shadows
- **Stack:** Three.js `WebGPURenderer` (WebGL2 fallback), TSL node materials,
  bundled by esbuild into one self-contained HTML file

### Open it

Double-click `violin-workshop/index.html` in any modern browser (WebGPU when
available, WebGL2 otherwise), or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/violin-workshop/
```

Drag to look around, scroll to lean in, keys 1–7 for close views.

### Rebuild from source

```sh
cd violin-workshop/source
npm install
node build.mjs   # writes violin-workshop.html; ship it as index.html
```

### Techniques on show

Velvet cloth with sculpted folds, clearcoat varnish, glass pigment jars
(transmission), metal strings, baked light pools, and contact integration at
every junction between separate objects.

## License

MIT — use the scenes and sources freely (see `LICENSE`).
