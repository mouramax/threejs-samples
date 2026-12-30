CHALLENGE: build The Violin-Maker Workshop - a luthier workbench at late afternoon, a violin resting on a cloth, tools and wood shavings around, warm light through a side window. One self-contained web page (single HTML preferred, small asset folder allowed). **Use our `threejs` skill** and follow it fully - it is the floor you must clear, not the ceiling. Aim for great quality. The skill is the minimum you must deliver; exceed it wherever you can.

Scene requirements - creative within these:

- A violin (or acoustic guitar) resting on a cloth on the workbench. The strings are thin cylinders and the body outline is curved: both must read clean against the background. Make the anti-aliasing decision explicitly (samples on every render target, pixel ratio).
- Varnished body with clearcoat (MeshPhysicalMaterial).
- Carved relief somewhere real - the rosette around the sound hole, or the carved scroll: use at least two rungs of the relief ladder (normalMap, displacementMap, or the official parallaxOcclusionMapping TSL node).
- Metal tuners and strings reflecting a PMREM environment (procedural room env or downloaded HDRI).
- Tools, shavings, jars resting on surfaces: EVERY junction between separate objects must integrate - a screen-space AO pass or a baked contact gradient on both surfaces of each junction.
- Wood grain seen at grazing angles: anisotropy and mip decisions on every texture, authored or loaded.
- One baked light pool in a texture standing in for an extra light, where it fits.

Resources: if you cannot generate images, author textures procedurally on canvas or download free CC0 PBR maps from sites like ambientcg.com or polyhaven.com.

Quality floor is the skill itself: WebGPURenderer from three/webgpu, seeded randomness, colour space per map role, no razor 90-degree silhouette the camera resolves, an environment map, clean console, then screenshot and judge the frame at close range too - junctions and edges, not just the hero view.

Work efficiently: a small verified scene beats a large unverified one. Aim to finish within about 25 minutes of work. Verify before you claim done.
