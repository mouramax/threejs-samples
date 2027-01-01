# Lighthouse in a North Atlantic Storm

A stone lighthouse on a grass-topped basalt headland in a North Atlantic storm:
long breakers cross the sea, strike the tower and the rocks, burst into spray
that drifts off as mist, and drain back over wet rock as low sun breaks under
slate cloud.

**Inspired by:** [@poteto](https://x.com/poteto)'s
[storm-lighthouse scene](https://maple-pebble-kite.potetos.workers.dev/scene/storm-lighthouse).

**Live demo:** https://threejs-samples.web.app/north-atlantic-lighthouse-storm/

| The storm | The tower |
|---|---|
| ![Lighthouse in the storm](screenshots/hero.png) | ![The tower](screenshots/close-view.png) |

## How it was made

- **Model:** Claude Sonnet 5.6, reasoning effort Medium
- **Mode:** single-shot — one prompt, no follow-ups
- **Prompt:** shipped verbatim in [`prompt.md`](prompt.md) — the exact text
  the model received, no edits
- **Assets:** 100% procedural, no downloads
- **Time:** ~47 minutes, inside a 60-minute budget
- **Stack:** Three.js r188 `WebGPURenderer`, TSL node materials, GPU compute
  for the spray, TypeScript and Vite 7; WebGPU only, no WebGL2 fallback
- **Verified:** clean console, zero external requests, identical frames from
  two loads, reduced-motion still, static serving; the hero capture has
  0.00% blown whites and 0.00% crushed blacks
- **Not verified:** real-GPU performance (built and checked on software
  WebGPU; 60 fps unverified), smooth motion and camera sway, hidden-tab pause
  on the final build, quality shedding, a disconnected network and a
  two-minute run

## Open it

Needs a WebGPU browser. Open the live demo, or build and serve locally:

```sh
npm install
npm run build
npm run serve   # serves dist/ at http://localhost:8080
```

Any static file server on `dist/` works; the page makes no external requests.
Without a query the drone shot loops at 1M drops on a hardware GPU (131k on a
software renderer), shedding resolution and then drawn drops if frames run
long. `?q=low|medium|high|ultra` picks 131k, 524k, 1M or 2M drops;
`?capture&t=27.6` renders a still at that sim time; with reduced motion the
page shows one still frame. There are no controls: the camera flies its own
slow, gusty arc, and the status line names the sea phase and frame rate.

## Rebuild from source

```sh
npm install
npm run build   # tsc --noEmit && vite build -> dist/
npm run dev     # Vite dev server, instead of building first
```

`npm run serve` serves the built `dist/`.

## Test tools

`tools/` holds the scripts that verified the scene. They need Playwright and
a WebGPU-capable Chrome (`PLAYWRIGHT_PATH` and `CHROME` override the paths):

```sh
node tools/capture.mjs high 960x540 hero_big_strike:27.6:hero
node tools/live.mjs    # determinism, reduced motion, hidden-tab pause, console, requests
node tools/perf.mjs high 1280x720
```

`window.__scene` exposes frame, backend, gpu, particles, simTime, phase,
camera, strikes, `seek(t)` and `setView(name)`. Views: hero, tower, contact,
runoff, gallery, outline.

## Techniques on show

GPU-computed spray in three phases (burst, ballistic fall, wind-blown mist),
with the pool split across three crash slots. Irregular seeded wave sets with
lulls drive the sea and the spray; each crash draws about a third of the 1M
default pool. Faceted hexagonal basalt columns under a grass top, a
mortar-jointed tower built from rounded blocks, and one TSL stone shader with
lichen, wet tops and time-driven runoff streaks. A painted HDR storm sky is
both backdrop and environment, and the drone camera jolts with each strike as
the cloud gap opens.

## Known limits

- WebGPU only; there is no WebGL2 path.
- A single splash draws about 350k drops at the default tier, short of the
  brief's "millions".
- Spray hides much of the tower at the peak of the largest strike, the rock
  still reads blocky in close-up, and the tower-to-rock contact has no baked
  shading.
- No lantern glass or bloom.

## Credits

No external textures, environment maps or models. The sky, land, rock, grass
and tower are procedural. Runtime library: three.js (MIT, licence in
[`public/three.LICENSE.txt`](public/three.LICENSE.txt)); `RoundedBoxGeometry`
is from its addons. Inspired by [@poteto](https://x.com/poteto)'s
[storm-lighthouse](https://maple-pebble-kite.potetos.workers.dev/scene/storm-lighthouse).
