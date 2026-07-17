# Task 7 report: Performance, Compatibility, Cultural Review and Release Evidence

## Status

**DONE_WITH_CONCERNS**

The deterministic budget gate, complete shipped-asset audit, automated release suite, and non-priority local Chromium smoke are implemented and executed. Public release is not signed off: the required physical-device matrix, 5–10 visitor usability study, and supervising-teacher/曲阳 practitioner cultural review remain external gates.

## Implemented

- Added `scripts/check-budgets.mjs` and `npm run check:budgets` with deterministic recursive path ordering, total-byte accounting and a 15 MiB failure threshold.
- Added focused tests for recursive accounting and rejection above the configured budget.
- Removed the redundant `effects.setQuality` call from `App`; `SceneManager.setQuality` remains the single forwarding path. A regression asserts that App sends one quality update through the scene manager.
- Added honest compatibility, usability and cultural-review records under `docs/qa/`.
- Audited `public/`: 2 shipped GLB files and 4 shipped OGG files have complete attribution rows; no shipped texture files were found.

## TDD evidence

Focused red command:

```text
npm run test:run -- tests/unit/check-budgets.test.ts tests/unit/app.test.ts
```

Observed before implementation: budget suite failed to resolve the missing `scripts/check-budgets.mjs`; App regression failed because `effects.setQuality('medium')` was called once. Exit 1.

Focused green command (same command): 2 files passed, 13 tests passed, exit 0.

## Automated release evidence

Executed on 2026-07-17 in the local workspace:

```text
npm run test:run && npm run build && npm run check:budgets && npm run test:e2e
```

- Unit/component tests: 12 files passed, 72 tests passed.
- Production build: TypeScript check and Vite 8.1.5 build passed; 24 modules transformed. Vite reported a non-failing >500 kB chunk warning for the 667.24 kB minified JS chunk.
- Budget: `budget ok: 1376309 bytes (14 files; limit 15728640)` — 8.75% of the 15 MiB cap, with 14,352,331 bytes headroom.
- The chained E2E invocation initially could not bind `127.0.0.1:4173` inside the filesystem sandbox (`listen EPERM`). Re-running the unchanged `npm run test:e2e` with approved local-server permission passed all 3 mobile-chromium tests in 4.6 s: tutorial HUD, WebGL cultural fallback and 9:16 result card.

The 1,376,309-byte budget total covers these deterministic production files:

```text
assets/index-BQ-7mXNi.js
assets/index-DqnmDTxE.css
audio/stone-hit-1.ogg
audio/stone-hit-2.ogg
audio/stone-scrape.ogg
audio/workshop.ogg
fallback.html
index.html
manifest.webmanifest
models/carving-tools.glb
models/quyang-lion.glb
registerSW.js
sw.js
workbox-778a14ff.js
```

## Local browser evidence

Using the required Playwright CLI wrapper and a named session, the desktop Chromium browser opened the local app, was resized to 390×844, snapshotted before using the element reference, clicked **开始雕刻**, and showed the **试凿一下** HUD at 0% with sound/vibration controls and **换个角度**. A viewport screenshot was created at:

```text
output/playwright/mobile-cli/.playwright-cli/page-2026-07-17T02-36-22-397Z.png
```

This is non-priority desktop-hosted Chromium smoke evidence, not iPhone, Android, WeChat or vendor-browser evidence. Console inspection reported one missing optional `favicon.ico` (404) and no other console error; this did not affect the tested flow.

## Pending external release gates

1. Execute all five required physical-device rows: WeChat on iPhone, WeChat on Android, iPhone Safari, and two different Chinese Android vendor browsers at different performance levels. Capture observed load time, average/minimum carving FPS, audio, hardware vibration, pinch, background/lock resume and result outcome.
2. Run 5–10 first-time QR-only visitor sessions. Release threshold: at least 80% finish unaided in 2–3 minutes. Record help, gesture errors, unread text and unprompted cultural recall.
3. Obtain a supervising teacher's or 曲阳 stone-carving practitioner's review of the lion silhouette, experiential-process disclaimer, five named stages, three result facts and all four source links. Record identity/role with consent, date, exact changes, reviewed commit and explicit approval.

Until those observations and approval are entered, compatibility, usability and cultural sign-off remain **PENDING**, and this report must not be treated as public-release approval.
