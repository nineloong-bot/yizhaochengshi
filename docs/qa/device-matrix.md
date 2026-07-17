# Device and compatibility matrix

## Evidence status

**Release gate: PENDING external validation.** The repository checks below are executed evidence, but they do not replace testing on the required physical devices and embedded/vendor browsers. Blank or pending values must not be interpreted as a pass.

### Executed automated and local evidence (2026-07-17, Asia/Shanghai)

| Environment | Priority | Viewport | Evidence executed | Load time | Carving FPS (avg/min) | Audio | Vibration | Pinch | Resume | Result page | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Playwright 1.61.1 `mobile-chromium`, desktop-hosted Chromium using the iPhone 13 device profile | Non-priority automation | Project device profile; start test additionally sets 390×844, result test sets 390×600 | `npm run test:e2e`: start reaches tutorial HUD; WebGL fallback shows cultural introduction; result card remains 9:16 | Not measured | Not measured | Not exercised | Not exercised | Not exercised | Not exercised | Restored result card checked | PASS, 3/3 automated tests |
| Playwright CLI desktop Chromium smoke on local macOS host | Non-priority smoke | 390×844 | Opened app, captured fresh snapshot, activated **开始雕刻**, confirmed **试凿一下**, 0% progress, tool controls and angle action; captured screenshot | Not measured | Not measured | Control visible and enabled; playback not validated | Control visible and enabled; hardware feedback not validated | Not exercised | Not exercised | Not exercised | PASS for the limited start/HUD smoke; one unrelated `favicon.ico` 404 |

CLI artifact (ignored build evidence, not a committed product asset): `output/playwright/mobile-cli/.playwright-cli/page-2026-07-17T02-36-22-397Z.png`.

### Required physical-device matrix

No row below has been executed yet. Device model, OS/browser versions, timings, frame rates and behavior must be entered from direct observation.

| Required environment | Device model | OS | Browser/version | Load time | Carving FPS (avg/min) | Audio | Vibration | Pinch | Resume after lock/app switch | Result-page outcome | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WeChat embedded browser on iPhone | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **NOT RUN** |
| WeChat embedded browser on Android | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **NOT RUN** |
| iPhone Safari | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **NOT RUN** |
| Common Chinese Android vendor browser, mid/high tier | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **NOT RUN** |
| Different Chinese Android vendor browser, lower tier | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | **NOT RUN** |

## Physical-device protocol

For each row, use the deployed HTTPS/QR build and record the tester, date/time, exact device model, OS build, browser/app version and network type. Then:

1. Clear site data and cold-load from the QR code. Measure navigation/scan to enabled **开始雕刻**; do not estimate.
2. Play one complete carving route. Capture carving-only average and minimum FPS with an available browser/vendor performance tool; record `not measurable` if the environment exposes no trustworthy counter.
3. After a user gesture, verify ambience, hit and scrape audio; toggle sound off/on.
4. Verify the vibration toggle and actual hardware vibration. `navigator.vibrate` availability alone is not proof.
5. Verify two-finger pinch/pan does not add carving progress and keeps the sculpture visible.
6. Complete at least one phase, lock/unlock and background/foreground the app, then confirm progress, rendering and audio resume behavior.
7. Complete the route and inspect all three cultural cards, elapsed time, score, 9:16 result card, restart and source links.
8. Repeat once under a throttled or naturally weak network and record any blank screen, retry/fallback or service-worker issue.

Release compatibility passes only after every required row has an observed outcome and all release-blocking defects are resolved and rechecked.
