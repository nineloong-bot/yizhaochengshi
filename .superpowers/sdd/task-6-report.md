# Task 6 Report: Complete Game, Results, Recovery and PWA Fallback

## Outcome

Implemented the complete browser application composition for the guided stone-carving experience: state-owned phase orchestration, pointer/gesture routing, sculpture/effects/audio/quality coordination, persistence recovery, lifecycle pause/resume, reset, loading recovery, WebGL fallback, refined mobile DOM interface, result card, PWA precaching, and mobile Playwright coverage.

No user data is uploaded. Progress and sound/vibration preferences remain local to the browser. The result card is ordinary 9:16 DOM and only instructs visitors to use the phone's native screenshot.

## RED / GREEN

### Application and UI orchestration

- RED: `npm run test:run -- tests/unit/app.test.ts`
  - Failed because `src/app.ts` and `src/ui/ui-controller.ts` did not exist.
- Intermediate RED: same command after the first implementation
  - Three App tests passed; two DOM assertions errored because this repository does not install DOM-specific Chai matchers.
  - Corrected those assertions to inspect `getAttribute()` directly; production behavior was unchanged.
- GREEN: `npm run test:run -- tests/unit/app.test.ts`
  - 1 file, 5 tests passed.

### Audio lifecycle and effects composition

- RED: `npm run test:run -- tests/unit/audio-system.test.ts tests/unit/scene-manager.test.ts`
  - Failed with `audio.setPaused is not a function` and missing `manager.effects`.
- GREEN: `npm run test:run -- tests/unit/audio-system.test.ts tests/unit/scene-manager.test.ts tests/unit/app.test.ts`
  - 3 files, 19 tests passed.
- Post-integration focused verification: same focused command plus `git diff --check`
  - 3 files, 19 tests passed; whitespace check passed.

### E2E

- First sandboxed `npm run test:e2e`
  - Local Vite server could not bind `127.0.0.1:4173`: `listen EPERM`.
- Approved retry exposed a configuration error rather than a product failure:
  - The `iPhone 13` device preset selected WebKit, whose executable was not installed at `/Users/nineloong/Library/Caches/ms-playwright/webkit-2311/pw_run.sh`.
  - Explicitly set `browserName: 'chromium'` for the `mobile-chromium` project.
- GREEN: `npm run test:e2e`
  - 2 tests passed: start-to-HUD at 390×844 and forced-WebGL-unavailable cultural fallback.

## Final verification

The first attempted full command, `npm run test:run && npm run build && npm run test:e2e`, found that Vitest was collecting `tests/e2e/game-flow.spec.ts`. It stopped after 61 passing unit tests because Playwright's `test()` cannot run inside Vitest. `vite.config.ts` was corrected to include only `tests/unit/**/*.test.ts`.

Fresh corrected full command:

```text
npm run test:run && npm run build && npm run test:e2e
```

Results:

- Vitest: 11 files, 61 tests passed.
- TypeScript: `tsc --noEmit` passed.
- Vite production build passed in 128 ms.
- Playwright mobile Chromium: 2 tests passed in 3.2 s.
- PWA: 19 precache entries, 1325.93 KiB.
- Generated: `dist/manifest.webmanifest`, `dist/registerSW.js`, `dist/sw.js`, and `dist/workbox-778a14ff.js`.
- Confirmed `dist/sw.js` contains the fallback, both GLB model paths, and core audio paths.
- `git diff --check` passed.

The build retains the existing large-chunk advisory: the integrated main JS is 666.39 kB minified / 173.54 kB gzip, above Vite's 500 kB advisory threshold.

## UI decisions

- Committed to a “modern digital exhibition inside a traditional stone-carving workshop” rather than an application dashboard.
- The 3D stage occupies the central/right visual field (approximately 65%); controls remain in a narrow top process spine and bottom workbench strip.
- Palette uses warm Hanbaiyu white, graphite, wood brown, and a restrained gilt interaction accent through CSS custom properties.
- Display text uses device-available Chinese Song/serif fallbacks for a stele character; body copy uses locally available Chinese sans fallbacks. There are no font or image network dependencies.
- Atmospheric depth comes from warm side-light gradients, a restrained grain layer, workshop-plane perspective, and deliberate staged reveals.
- Controls have at least 44 px targets, visible keyboard focus, high contrast, safe-area padding, portrait recovery, and `prefers-reduced-motion` handling.
- The result uses a 9:16 ordinary DOM exhibition card, three approved cultural facts, completion time, 匠心值, replay, official introduction, and expandable sources.
- Avoided purple gradients, rounded card grids, generic dashboard composition, uploads, accounts, and server sharing.

## Application wiring and recovery

- `App` owns `GameSnapshot` and is the only new component that calls `transition()`.
- Coverage updates flow through `CarvingController` into state, score, sculpture phase, UI, and persistence.
- Valid 3D ray hits route their world point into chips/dust; roughing thresholds drop prepared stone blocks; polishing uses scrape audio and other carving uses throttled impact audio.
- `QualityController` updates both renderer/material settings and pooled effect caps through `SceneManager`.
- `visibilitychange` pauses/resumes scene rendering and Web Audio context state.
- Reset clears local progress and restores sculpture/effects/UI; destroy removes UI/runtime resources.
- Stored phase/progress is reapplied after asynchronous model mounting, preventing a recovered HUD from disagreeing with the sculpture.
- Model loading displays real aggregate progress. `SceneManager` retries each failed asset once and the UI then offers “重新加载” and “阅读曲阳石雕介绍”.
- WebGL is detected before constructing `SceneManager`; unsupported devices receive the lightweight cultural page and approved source links.

## Files

- Created: `src/app.ts`, `src/ui/ui-controller.ts`, `public/fallback.html`, `playwright.config.ts`, `tests/unit/app.test.ts`, `tests/e2e/game-flow.spec.ts`.
- Modified: `src/main.ts`, `src/styles.css`, `index.html`, `vite.config.ts`.
- Integration support modified with tests: `src/audio/audio-system.ts`, `src/scene/scene-manager.ts`, `tests/unit/audio-system.test.ts`, `tests/unit/scene-manager.test.ts`.

## Concerns / handoff

- The production JS chunk remains above Vite's advisory threshold. Task 7 can consider Three.js/code splitting while measuring QR-load behavior; this does not prevent current PWA generation or E2E operation.
- Playwright covers the required mobile start-to-HUD path and WebGL fallback. It does not synthesize the full 2–3 minute coverage-grid carving path; phase/result orchestration and result DOM are covered by unit tests.
- The low-poly proxy remains the immediately available sculpture while licensed GLB details load, as designed by the existing scene system.

## Review follow-up — 2026-07-17

Addressed all seven verified Task 6 review findings with regression tests first.

### Root causes and corrections

- **Progress continuity:** `App.synchronize()` rebuilt `CarvingController` with a new zeroed `CoverageTracker`, so restored or pre-load live progress could drop on the next sample. `CoverageTracker` now accepts exact initial progress, seeds its grid deterministically while retaining the fractional remainder, and `App` passes the current `phaseProgress` whenever it rebuilds the controller. Explicit tests cover restored 50%, pre-load 50% followed by `refresh()`, next-sample non-regression, and the unchanged 0.85 completion threshold.
- **Quality ownership:** `main.ts` previously owned the `QualityController` callback and directly changed `SceneManager`. `QualityController` is now an `AppDependency`; `main.ts` only forwards frame-rate samples to `App.samplePerformance()`, and `App` routes actual tier changes to both scene and effects.
- **Paused reset:** `RESET` made the snapshot unpaused but left renderer/audio paused. `App.reset()` now explicitly resumes both runtimes before rendering the fresh intro. A pause → reset → start regression proves runtime and snapshot agree.
- **Orchestration coverage:** direct `App` tests now drive real gesture handling, 3D hit effects/audio, rough-block drops, score accumulation, all six transitions, persistence saves, elapsed result time, and cultural result reveal. Persistence recovery is also exercised through `App`, not only direct UI rendering.
- **Preference synchronization:** `AudioSystem` exposes read-only restored preference getters; `main.ts` passes them into `UIController`, whose initial toggles now match persisted sound/vibration state.
- **Independent haptics:** `AudioSystem.hit()` no longer returns early when muted. Muting suppresses sample playback only; enabled vibration still calls `vibrate(8)`. Turning vibration off remains independent and prevents subsequent calls.
- **Exact result aspect:** the card width now contains itself using `min(100%, 22rem, calc(72dvh * 9 / 16))`, with `aspect-ratio: 9 / 16` and no conflicting max-height clamp. A real Chromium test at 390×600 asserts the rendered bounding-box ratio.

### RED / GREEN evidence

- RED: `npm run test:run -- tests/unit/coverage.test.ts tests/unit/app.test.ts tests/unit/audio-system.test.ts`
  - 10 expected failures: two coverage seeding/threshold, six App orchestration/preference, and two audio independence/preference failures.
- First component GREEN check: `npm run test:run -- tests/unit/coverage.test.ts tests/unit/app.test.ts`
  - Coverage continuity was green; four still-unimplemented App/UI issues remained red, isolating the first fix.
- Focused GREEN: `npm run test:run -- tests/unit/coverage.test.ts tests/unit/app.test.ts tests/unit/audio-system.test.ts tests/unit/quality-controller.test.ts`
  - 4 files, 33 tests passed.
- Focused build: `npm run build`
  - The first attempt caught a test-only overly narrow mock type (`'high'` rather than `QualityTier`). After correcting the mock type, TypeScript and Vite passed.
- Focused browser GREEN: `npm run test:e2e -- tests/e2e/game-flow.spec.ts`
  - 3 mobile Chromium tests passed, including the short-screen 9:16 assertion.

### Fresh final verification

```text
npm run test:run && npm run build && npm run test:e2e
```

- Vitest: 11 files, 70 tests passed.
- TypeScript: `tsc --noEmit` passed.
- Vite production build passed in 116 ms.
- PWA: 19 precache entries, 1326.81 KiB; manifest and service worker generated.
- Playwright mobile Chromium: 3 tests passed in 4.5 s.
- Integrated main JS: 667.29 kB minified / 173.76 kB gzip. The existing Vite 500 kB advisory remains the only build warning.
