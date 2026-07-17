# Asset attribution

## Shipped asset audit

Audited against `public/` on 2026-07-17. Every shipped model, texture and sound is listed below. No raster or compressed texture files are shipped; the warm-stone appearance is created with runtime materials.

| Shipped path | Type | Creator/origin | License or distribution permission | Source record | Modifications / production record | Audit status |
| --- | --- | --- | --- | --- | --- | --- |
| `public/models/quyang-lion.glb` | 3D model | rvscanners, Sketchfab scan | CC BY 4.0; attribution required in deployments/distributions | [Chinese guardian lion](https://sketchfab.com/3d-models/chinese-guardian-lion-afdb632cc23f4c0c9bbaa1100010039f), downloaded 2026-07-16 | Joined/welded/simplified to 66,436 triangles, quantized and Meshopt-compressed; runtime material and named proxy regions | Complete |
| `public/models/carving-tools.glb` | 3D model | Project-original procedural geometry | Project-original; may be distributed with the application | `scripts/generate-carving-tools.mjs` | Deterministically generates the chisel, hammer and polishing stone | Complete |
| `public/audio/stone-hit-1.ogg` | Sound | Project-original deterministic synthesis | Project-original; may be distributed with the application | FFmpeg `lavfi`, seed 5101, created 2026-07-17 | Synthesized/filtered/limited; stereo native Vorbis; decode-checked | Complete |
| `public/audio/stone-hit-2.ogg` | Sound | Project-original deterministic synthesis | Project-original; may be distributed with the application | FFmpeg `lavfi`, seed 5102, created 2026-07-17 | Synthesized/filtered/limited; stereo native Vorbis; decode-checked | Complete |
| `public/audio/stone-scrape.ogg` | Sound | Project-original deterministic synthesis | Project-original; may be distributed with the application | FFmpeg `lavfi`, seed 5201, created 2026-07-17 | Synthesized/filtered/limited; stereo native Vorbis; decode-checked | Complete |
| `public/audio/workshop.ogg` | Sound | Project-original deterministic synthesis | Project-original; may be distributed with the application | FFmpeg `lavfi`, seed 5301, created 2026-07-17 | Synthesized/filtered/limited; stereo native Vorbis; decode-checked | Complete |
| _None shipped_ | Texture | N/A | N/A | `public/` extension inventory | Runtime-generated materials only | Complete |

## Chinese guardian lion

- **Work:** [Chinese guardian lion](https://sketchfab.com/3d-models/chinese-guardian-lion-afdb632cc23f4c0c9bbaa1100010039f)
- **Creator:** rvscanners
- **License:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
- **Downloaded:** 2026-07-16
- **Original:** Sketchfab scan, approximately 2.8 million triangles (2,657,668 triangles / 7,973,004 rendered vertices reported by `gltf-transform inspect`). The user-supplied GLB and ZIP remain uncommitted source files.
- **Modifications:** joined 28 source meshes, welded equivalent vertices, removed unused UV data, simplified to 66,436 triangles, quantized vertex attributes, and applied Meshopt compression with glTF Transform 4.4.1. At runtime the scan receives a neutral warm-stone material and normalized scale/centering. Because Blender was unavailable, no `.blend` file was created and semantic areas were not destructively split in the scan; deterministic named proxy meshes (`lion_head`, `lion_chest`, `lion_paws`, `lion_mane`, `lion_face`) and detachable groups (`rough_01` through `rough_12`) are created by `SceneManager`.

Attribution must remain with public deployments or other distributions of the modified model.

## Carving tools

The chisel, hammer, and polishing stone are original procedural geometry created for this project by `scripts/generate-carving-tools.mjs`. No external art is embedded in `public/models/carving-tools.glb`.

## Audio

`stone-hit-1.ogg`, `stone-hit-2.ogg`, `stone-scrape.ogg`, and `workshop.ogg` are original deterministic audio assets created for this project on 2026-07-17. They contain no external recordings. Fixed-seed pink/brown noise, synthesized sine tones, filters, fades, and limiting were combined with FFmpeg's `lavfi` sources, then encoded as stereo Vorbis in an Ogg container. Seeds 5101/5102 produce the two impacts, 5201 the scrape, and 5301 the workshop ambience. The project's own audio files may be distributed with the application without third-party attribution.

The local FFmpeg build did not include `libvorbis`; its native Vorbis encoder was used with experimental mode and stereo output, then every result was decode-checked with FFmpeg and inspected with `ffprobe`.

## Visual references

The Cleveland Museum of Art Tang guardian-lion photograph mentioned in project research was treated only as a visual reference. No pixels, texture, or geometry from that photograph are included.
