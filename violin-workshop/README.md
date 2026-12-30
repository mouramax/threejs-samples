# The Violin-Maker's Workshop

A luthier workbench at late afternoon: a varnished violin resting on a velvet
cloth, hand planes, gouges, jars of pigment and wood shavings.

**Live demo:** https://threejs-samples.web.app/violin-workshop/

| The bench | The instrument |
|---|---|
| ![The bench](screenshots/hero.png) | ![The violin](screenshots/close-view.png) |

## How it was made

- **Model:** Claude Sonnet 5.6, reasoning effort Medium
- **Mode:** single-shot — one prompt, no follow-ups
- **Prompt:** shipped verbatim in [`prompt.md`](prompt.md) — the exact text
  the model received, no edits
- **Assets:** 100% procedural, no downloads
- **Time:** ~31 minutes, more than half of it spent on verification — the
  skill ships scripts that check composition guides, exposure and clipping,
  lighting/haze and contact shadows
- **Stack:** Three.js `WebGPURenderer` (WebGL2 fallback), TSL node materials,
  bundled by esbuild into one self-contained HTML file

## Open it

Double-click `index.html` in any modern browser (WebGPU when available,
WebGL2 otherwise), or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/violin-workshop/
```

Drag to look around, scroll to lean in, keys 1–7 for close views.

## Rebuild from source

```sh
npm install
node build.mjs   # writes violin-workshop.html; ship it as index.html
```

## Techniques on show

Velvet cloth with sculpted folds, clearcoat varnish, glass pigment jars
(transmission), metal strings, baked light pools, and contact integration at
every junction between separate objects.
