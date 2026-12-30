# threejs-samples

Samples produced while testing a custom Three.js agent skill: every scene in
this repository is a single-shot build by an LLM — one prompt, no iterations,
fully procedural (geometry and textures generated in code, zero external
assets). The skill sets the floor; the model sets the ceiling.

Open any sample's folder for its details — each one carries its own README.

## Samples

### [violin-workshop](violin-workshop/) — *The Violin-Maker's Workshop*

A luthier workbench at late afternoon: a varnished violin on a velvet cloth,
hand planes, gouges, jars of pigment and wood shavings.

**Live demo:** https://mouramax.github.io/threejs-samples/violin-workshop/

| The bench | The instrument |
|---|---|
| ![The bench](violin-workshop/screenshots/hero.png) | ![The violin](violin-workshop/screenshots/close-view.png) |

Built by **Claude Sonnet 5.6** (effort Medium) in ~31 minutes — more than half
of it spent on verification (composition guides, exposure and clipping,
lighting/haze, contact shadows). Full details in
[violin-workshop/README.md](violin-workshop/README.md).

## License

MIT — use the scenes and sources freely (see `LICENSE`).
