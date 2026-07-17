# Final whole-branch fix report

Date: 2026-07-17
Branch/base: `main` from `22ff58e`

## Root cause

The game snapshot only drove semantic proxy meshes. The licensed lion scan, loaded tool GLB, rough-block completion, and final finish state were separate scene objects with no shared cumulative visual-stage application. Coverage also used raw mesh UVs, so the visible projected guide could not reach the rectangular tracker's 85% domain.

## RED evidence

- Baseline before changes: `npm run test:run` — 12 files, 72 tests passed.
- Added focused regressions first, then ran the four affected suites: 11 expected failures across licensed-lion reveal, cumulative transitions, loaded tools/recoil, fractional score, angle cycling, CC BY UI, ambience/scrape audio, and real material clipping.
- The browser regression initially remained at 0% because strokes beginning off the guide were correctly classified as rotation. After projecting hits into the guide bounds it reached 78–82% but could not reach 85%, proving that the elliptical raycast silhouette left rectangular coverage corners unreachable.
- Added a pure silhouette-domain regression; it failed with `projectSilhouetteCoverage is not a function` before implementation.

## Implemented behavior

- The licensed `Chinese guardian lion` scan is hidden in intro/tutorial, revealed cumulatively by roughing/shaping/detailing through renderer clipping, polished only in polishing, and receives a progress-driven finish glow in finishing.
- Semantic meshes remain raycast guides. Entering each later phase force-completes all prior visual layers; rough blocks are gone before shaping, shaping/details remain complete, polishing never resets them, and finishing starts at zero finish progress.
- `carving-tools.glb` now switches chisel/hammer versus polishing stone by phase, follows raycast hit points, and is the actual visual receiving `EffectsSystem` recoil.
- Coverage hits are normalized to the projected active-region bounds and the raycast silhouette is radially expanded into a reachable square domain. A 0.22 guided brush remains deterministic and mobile-friendly.
- Score remains fractional in state and is rounded only by result UI rendering.
- “换个角度” cycles four deterministic yaws bounded within ±45°.
- Result sources visibly credit **Chinese guardian lion**, **rvscanners**, its Sketchfab source, and CC BY 4.0 license; the built bundle contains this content.
- Workshop ambience starts once after audio unlock when unmuted, survives suspend/resume via the audio context, stops/restarts on mute changes, and scrape playback is capped at 8 Hz.
- Added an inline SVG favicon to avoid a favicon request/404.

## GREEN evidence

- Focused unit suites after implementation: 4 files, 40 tests passed.
- Focused silhouette mapping suite: 11 tests passed.
- Focused real-canvas Playwright regression: 1 passed; it uses actual mouse Pointer Events on `#scene`, completes tutorial coverage without storage injection, verifies transition to roughing, persisted non-zero score, and changed canvas pixels after angle cycling.
- Fresh full `npm run test:run`: 12 files, 83 tests passed.
- Fresh `npm run build`: TypeScript and Vite succeeded; PWA precache generated.
- Fresh `npm run check:budgets`: 1,380,225 bytes across 14 files, below 15 MiB.
- Fresh `npm run test:e2e`: 4/4 mobile Chromium tests passed, including the 19.5 s real-pointer flow.
- Lion remains 66,436 triangles, within the 50k–80k target.

## Concerns / release gates preserved

- Vite still reports the existing non-fatal >500 kB uncompressed JavaScript chunk warning; gzip output is about 175 kB and total dist remains well within budget.
- Cultural practitioner/teacher review, priority-device checks (WeChat, iPhone Safari, Chinese Android vendor browsers), and fresh 5–10 visitor usability validation remain external pending QA gates. This change does not mark them complete or alter their records.

## Mobile hot-path re-review follow-up

RED evidence:

- Focused `app` and `scene-manager` suites produced four expected failures: two raycasts for one carve move, unstable clipping array/plane identity, absent projection caching, and a finishing label of “羊毛刷” while the scene displayed the polishing stone.
- The material regression also demonstrated a new clipping `Plane`/array and material version increment on each ordinary progress update.

Implemented and GREEN:

- Each licensed-lion material now owns one cached clipping `Plane`, one stable clipped array, and one stable unclipped array. Progress mutates the plane constant and material values in place; `needsUpdate` is set only when switching clipped/unclipped configuration.
- `App` performs one raycast for each carve sample and passes that exact hit to `CarvingController`, tool placement, particles, and audio. A computed miss is also passed through without a fallback second raycast.
- Projected region bounds are cached by region, camera/sculpture revision, and viewport geometry. Reusable `Box3`, `Vector2`, and `Vector3` scratch objects remove per-sample projection allocations. Angle, focus, zoom/rotate/pan, resize, and loaded-sculpture changes invalidate the cache.
- The finishing HUD now labels the displayed tool “磨石·打亮”.
- Focused scene/app/coverage tests: 39 passed.
- Fresh full verification after this follow-up: 87/87 unit tests passed; TypeScript/Vite build passed; dist is 1,381,478 bytes under the 15 MiB limit; Playwright passed 4/4 including real pointer coverage.

Deferred Minor:

- The optional score continuity bonus remains deferred. Fractional score continuity is already preserved; adding a new bonus rule would change scoring design and require broader balancing outside this performance-focused re-review.
