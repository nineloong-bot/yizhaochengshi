# 《一凿成狮》Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Build a mobile-first, QR-accessible 3D web game in which an all-ages visitor completes a guided Quyang stone-lion carving in 2–3 minutes.

**Architecture:** A TypeScript finite-state game controls a Three.js scene, DOM interface, touch gesture interpreter, carving coverage engine, sculpture reveal system, effects/audio layer, and local persistence. The sculpture uses prepared breakaway stone groups and material/detail reveals instead of runtime boolean geometry, keeping the experience deterministic and mobile-friendly.

**Tech Stack:** Node.js 26+, Vite 8.1.5, TypeScript 7.0.2, Three.js 0.185.1, Vitest 4.1.10, jsdom 29.1.1, @playwright/test 1.61.1, vite-plugin-pwa 1.3.0, @gltf-transform/cli 4.4.1, Blender for GLB preparation.

## Global Constraints

- The game is portrait-first and must be playable without download, account, login, or personal-data collection.
- A first-time visitor must understand the interaction within 10 seconds and complete it in 2–3 minutes.
- The first release contains one small stone lion, one complete carving route, one result page, and the required fallback page only.
- Single-finger carving and rotation must coexist with two-finger pinch zoom and two-finger pan; two-finger gestures must never count as carving.
- Zoom is constrained to 0.75×–2.5× and camera pan keeps the sculpture visible.
- Initial playable resources target 10 MB or less; all resources target approximately 15 MB or less.
- The compressed lion target is 50,000–80,000 triangles.
- Mid-range phones target 45–60 FPS; degraded devices must maintain at least 30 FPS.
- Priority real-device checks are WeChat's embedded browser, iPhone Safari, and common Chinese Android vendor browsers. Chrome receives basic compatibility checks only.
- The five steps are described as an experience-oriented summary of representative technique, not the sole complete process for all Quyang sculpture.
- Every external asset must record author, source URL, download date, license text, and modifications.

---

## Planned File Map

- package.json — exact dependencies and commands.
- index.html — accessible application shell and WebGL fallback root.
- src/main.ts — composition root only.
- src/styles.css — responsive portrait layout and accessibility states.
- src/core/game-state.ts — finite-state transitions and progress.
- src/core/persistence.ts — safe save/restore with storage fallback.
- src/content/content.ts — reviewed Chinese copy and authoritative links.
- src/input/gesture-interpreter.ts — one/two-pointer gesture classification.
- src/carving/coverage.ts — stroke sampling and region completion.
- src/carving/carving-controller.ts — raycast hits converted to coverage events.
- src/scene/scene-manager.ts — renderer, camera, lights, resizing, pause/resume.
- src/scene/sculpture-system.ts — rough blocks, regions, reveal and polishing.
- src/scene/effects-system.ts — pooled chips, dust, cracks and tool recoil.
- src/audio/audio-system.ts — audio unlock, mute and feedback.
- src/performance/quality-controller.ts — quality tiers and FPS downgrade.
- src/ui/ui-controller.ts — instructions, progress, cultural cards and result UI.
- src/app.ts — event wiring and game-flow orchestration.
- public/models/quyang-lion.glb — optimized finished sculpture.
- public/models/carving-tools.glb — chisel, hammer and polishing stone.
- public/audio/*.ogg — licensed impact, scrape and ambience audio.
- public/fallback.html — lightweight cultural page when WebGL is unavailable.
- docs/assets/ATTRIBUTION.md — complete asset provenance and licenses.
- tests/unit/*.test.ts — deterministic core tests.
- tests/e2e/game-flow.spec.ts — phone-size browser flow.
- playwright.config.ts — mobile WebKit and Chromium smoke configuration.

---

### Task 1: Establish the Tested Application Foundation

**Files:**
- Create: package.json, tsconfig.json, vite.config.ts, index.html
- Create: src/main.ts, src/styles.css
- Create: src/core/game-state.ts
- Test: tests/unit/game-state.test.ts

**Interfaces:**
- Produces: GamePhase, GameSnapshot, GameEvent, createInitialSnapshot(), transition(snapshot, event).
- Consumes: none.

- [ ] **Step 1: Write the finite-state test**

~~~ts
import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, transition } from '../../src/core/game-state';

describe('game state', () => {
  it('moves through the five guided carving phases in order', () => {
    let state = createInitialSnapshot();
    state = transition(state, { type: 'START' });
    expect(state.phase).toBe('tutorial');
    for (const phase of ['roughing', 'shaping', 'detailing', 'polishing', 'finishing', 'result'] as const) {
      state = transition(state, { type: 'COMPLETE_PHASE' });
      expect(state.phase).toBe(phase);
    }
  });

  it('ignores phase completion while paused', () => {
    const state = transition(transition(createInitialSnapshot(), { type: 'START' }), { type: 'PAUSE' });
    expect(transition(state, { type: 'COMPLETE_PHASE' }).phase).toBe('tutorial');
  });
});
~~~

- [ ] **Step 2: Create package/config files and run the failing test**

Create package.json exactly as follows, then configure TypeScript with strict: true, target ES2022, moduleResolution Bundler, and noEmit: true. Configure Vite's test environment as jsdom.

~~~json
{
  "name": "yizhaochengshi",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest",
    "test:run": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "three": "0.185.1"
  },
  "devDependencies": {
    "@gltf-transform/cli": "4.4.1",
    "@playwright/test": "1.61.1",
    "@types/three": "0.185.1",
    "jsdom": "29.1.1",
    "typescript": "7.0.2",
    "vite": "8.1.5",
    "vite-plugin-pwa": "1.3.0",
    "vitest": "4.1.10"
  }
}
~~~

Run: npm install && npm run test:run -- tests/unit/game-state.test.ts

Expected: FAIL because src/core/game-state.ts does not exist.

- [ ] **Step 3: Implement the finite-state core**

~~~ts
export type GamePhase =
  | 'intro' | 'tutorial' | 'roughing' | 'shaping'
  | 'detailing' | 'polishing' | 'finishing' | 'result';

export interface GameSnapshot {
  phase: GamePhase;
  phaseProgress: number;
  score: number;
  paused: boolean;
}

export type GameEvent =
  | { type: 'START' }
  | { type: 'SET_PROGRESS'; value: number }
  | { type: 'COMPLETE_PHASE' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'RESET' };

const next: Record<GamePhase, GamePhase> = {
  intro: 'tutorial', tutorial: 'roughing', roughing: 'shaping',
  shaping: 'detailing', detailing: 'polishing', polishing: 'finishing',
  finishing: 'result', result: 'result',
};

export const createInitialSnapshot = (): GameSnapshot => ({
  phase: 'intro', phaseProgress: 0, score: 0, paused: false,
});

export function transition(state: GameSnapshot, event: GameEvent): GameSnapshot {
  if (event.type === 'RESET') return createInitialSnapshot();
  if (event.type === 'PAUSE') return { ...state, paused: true };
  if (event.type === 'RESUME') return { ...state, paused: false };
  if (state.paused) return state;
  if (event.type === 'START' && state.phase === 'intro') return { ...state, phase: 'tutorial' };
  if (event.type === 'SET_PROGRESS') {
    return { ...state, phaseProgress: Math.min(1, Math.max(0, event.value)) };
  }
  if (event.type === 'COMPLETE_PHASE') {
    return { ...state, phase: next[state.phase], phaseProgress: 0 };
  }
  return state;
}
~~~

- [ ] **Step 4: Add a minimal portrait application shell**

index.html must contain #app, #scene, #hud, #instruction, #progress, #controls and #fallback-status. CSS must fill 100dvh, apply safe-area insets, maintain 44px minimum controls, and show a rotate-device message in landscape. main.ts should render a temporary “石中藏形，等你唤醒” start button only.

- [ ] **Step 5: Verify and commit**

Run: npm run test:run && npm run build

Expected: all tests PASS and dist/ builds without TypeScript errors.

~~~bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html src tests
git commit -m "chore: establish tested mobile game foundation"
~~~

---

### Task 2: Add Cultural Content and Safe Progress Persistence

**Files:**
- Create: src/content/content.ts
- Create: src/core/persistence.ts
- Modify: src/main.ts
- Test: tests/unit/persistence.test.ts, tests/unit/content.test.ts

**Interfaces:**
- Consumes: GameSnapshot from Task 1.
- Produces: PHASE_CONTENT, CULTURE_CARDS, SOURCE_LINKS, saveProgress(), loadProgress(), clearProgress().

- [ ] **Step 1: Write content and persistence tests**

~~~ts
import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress } from '../../src/core/persistence';
import { PHASE_CONTENT, SOURCE_LINKS } from '../../src/content/content';

describe('project content', () => {
  it('labels the five steps as an experience summary', () => {
    expect(PHASE_CONTENT.roughing.disclaimer).toContain('体验化概括');
    expect(SOURCE_LINKS.every((item) => item.url.startsWith('https://'))).toBe(true);
  });
});

describe('persistence', () => {
  it('round-trips a valid snapshot and rejects malformed data', () => {
    const storage = new Map<string, string>();
    const adapter = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) };
    const snapshot = { phase: 'shaping' as const, phaseProgress: 0.4, score: 25, paused: false };
    saveProgress(snapshot, adapter);
    expect(loadProgress(adapter)).toEqual(snapshot);
    storage.set('yizaocengshi.progress.v1', '{bad');
    expect(loadProgress(adapter)).toBeNull();
  });
});
~~~

- [ ] **Step 2: Run tests and confirm failure**

Run: npm run test:run -- tests/unit/content.test.ts tests/unit/persistence.test.ts

Expected: FAIL because both modules are missing.

- [ ] **Step 3: Implement authoritative copy**

PHASE_CONTENT must define tutorial, roughing, shaping, detailing, polishing and finishing with a title, instruction, short cultural line and the disclaimer “本游戏根据代表性曲阳石雕技法进行体验化概括”. CULTURE_CARDS must contain the three approved completion facts. SOURCE_LINKS must contain the four URLs in the approved design spec and no copied article body.

- [ ] **Step 4: Implement defensive persistence**

~~~ts
import type { GameSnapshot } from './game-state';

const KEY = 'yizaocengshi.progress.v1';
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const phases = new Set(['intro', 'tutorial', 'roughing', 'shaping', 'detailing', 'polishing', 'finishing', 'result']);

export function saveProgress(value: GameSnapshot, storage: StorageLike = localStorage): void {
  try { storage.setItem(KEY, JSON.stringify(value)); } catch { /* play continues without persistence */ }
}

export function loadProgress(storage: StorageLike = localStorage): GameSnapshot | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as GameSnapshot;
    if (!phases.has(value.phase) || typeof value.phaseProgress !== 'number' || typeof value.score !== 'number') return null;
    return { ...value, paused: false };
  } catch { return null; }
}

export function clearProgress(storage: StorageLike = localStorage): void {
  try { storage.removeItem(KEY); } catch { /* no-op */ }
}
~~~

- [ ] **Step 5: Verify and commit**

Run: npm run test:run && npm run build

Expected: PASS.

~~~bash
git add src/content src/core src/main.ts tests
git commit -m "feat: add reviewed cultural content and progress recovery"
~~~

---

### Task 3: Prepare Licensed Sculpture Assets and the Three.js Scene

**Files:**
- Create: art/source/, art/quyang-lion.blend
- Create: public/models/quyang-lion.glb, public/models/carving-tools.glb
- Create: docs/assets/ATTRIBUTION.md
- Create: src/scene/scene-manager.ts, src/scene/sculpture-system.ts
- Test: tests/unit/sculpture-system.test.ts

**Interfaces:**
- Consumes: GamePhase from Task 1.
- Produces: SceneManager.mount(), setPaused(), focusRegion(), applyCameraGesture(); SculptureSystem.setPhase(), revealRegion(), setPolish(), reset().

- [ ] **Step 1: Record and acquire the approved source candidate**

Use “Chinese guardian lion” by rvscanners, Sketchfab model afdb632cc23f4c0c9bbaa1100010039f, licensed CC BY 4.0, as the editable geometry source. Save the downloaded original under art/source/ without committing it if its package terms prohibit redistribution. ATTRIBUTION.md must record author, URL, CC BY 4.0 link, download date, original 2.8M triangle count, and all modifications. Use the CC0 Cleveland Museum Tang guardian-lion photograph linked in the research notes only as visual reference, not texture.

- [ ] **Step 2: Build the Blender asset**

In Blender: remove scan background; repair non-manifold areas; simplify the base; retopologize/decimate the lion to 50,000–80,000 triangles; UV unwrap; replace porcelain appearance with neutral stone; create named region meshes lion_head, lion_chest, lion_paws, lion_mane, lion_face; surround them with detachable rough groups rough_01 through rough_12; model chisel, hammer and polishing stone. Export GLB with Draco/Meshopt-compatible geometry, 1K textures, applied transforms and no embedded unused images.

Run: npx gltf-transform inspect public/models/quyang-lion.glb

Expected: triangle count is within budget, textures are at most 1024×1024, and named region meshes exist.

- [ ] **Step 3: Write the sculpture contract test**

~~~ts
import { describe, expect, it, vi } from 'vitest';
import { SculptureSystem } from '../../src/scene/sculpture-system';

it('reveals a region and clamps polish', () => {
  const adapter = { setVisible: vi.fn(), setMaterialMix: vi.fn(), reset: vi.fn() };
  const sculpture = new SculptureSystem(adapter);
  sculpture.revealRegion('lion_head', 0.6);
  sculpture.setPolish(2);
  expect(adapter.setMaterialMix).toHaveBeenCalledWith('lion_head', 0.6);
  expect(sculpture.polish).toBe(1);
});
~~~

- [ ] **Step 4: Implement scene and sculpture systems**

SceneManager must create a WebGLRenderer with alpha false, antialias enabled only above the low quality tier, SRGBColorSpace, capped pixelRatio, perspective camera, warm key light, cool fill light and contact-shadow plane. SculptureSystem must accept an adapter so reveal logic stays unit-testable without WebGL. SceneManager must expose load progress and reject with a typed AssetLoadError after one automatic retry.

- [ ] **Step 5: Verify scene on phone dimensions and commit**

Run: npm run test:run && npm run dev -- --host 0.0.0.0

Expected: at 390×844 the lion is centered, all named parts load, resizing does not stretch, and the console has no GLTF errors.

~~~bash
git add art/quyang-lion.blend public/models docs/assets src/scene tests
git commit -m "feat: add licensed stone lion scene and staged sculpture"
~~~

---

### Task 4: Implement Conflict-Free Touch Gestures and Carving Coverage

**Files:**
- Create: src/input/gesture-interpreter.ts
- Create: src/carving/coverage.ts, src/carving/carving-controller.ts
- Test: tests/unit/gesture-interpreter.test.ts, tests/unit/coverage.test.ts

**Interfaces:**
- Consumes: SceneManager raycast and camera methods from Task 3.
- Produces: GestureEvent union; CoverageTracker.addSample(), progress(), complete; CarvingController event callbacks.

- [ ] **Step 1: Write failing gesture tests**

~~~ts
import { expect, it } from 'vitest';
import { GestureInterpreter } from '../../src/input/gesture-interpreter';

it('cancels carving as soon as a second pointer appears', () => {
  const g = new GestureInterpreter();
  expect(g.down(1, 100, 100, true).type).toBe('carve-start');
  expect(g.down(2, 200, 100, true).type).toBe('camera-start');
  expect(g.move([{ id: 1, x: 90, y: 100 }, { id: 2, x: 210, y: 100 }]).type).toBe('pinch');
});

it('rotates only when a single pointer starts outside the sculpture', () => {
  const g = new GestureInterpreter();
  expect(g.down(1, 10, 10, false).type).toBe('rotate-start');
});
~~~

- [ ] **Step 2: Write failing coverage tests**

~~~ts
import { expect, it } from 'vitest';
import { CoverageTracker } from '../../src/carving/coverage';

it('reduces reward for repeated samples and completes at 85 percent', () => {
  const tracker = new CoverageTracker(20, 20, 0.85);
  const first = tracker.addSample(0.5, 0.5, 0.15);
  const repeated = tracker.addSample(0.5, 0.5, 0.15);
  expect(repeated - first).toBeLessThan(first);
  for (let y = 0; y <= 1; y += 0.05) for (let x = 0; x <= 1; x += 0.05) tracker.addSample(x, y, 0.12);
  expect(tracker.complete).toBe(true);
});
~~~

- [ ] **Step 3: Implement the gesture state machine**

Use Pointer Events and setPointerCapture. GestureEvent must distinguish carve-start, carve-move, carve-end, rotate-start, rotate, camera-start, pinch, pan, double-tap and idle. On the second pointer down, emit camera-start before any pinch/pan event and permanently suppress carving until fewer than two pointers remain. Clamp zoom requests to 0.75–2.5 in SceneManager, not only in UI code.

- [ ] **Step 4: Implement grid coverage and raycast controller**

CoverageTracker must store a Uint8Array grid, stamp circular UV samples, count each cell once, and expose progress in [0,1] plus complete at the constructor threshold. CarvingController must raycast only meshes belonging to the active region, convert the intersection UV to addSample(), emit progress, and invoke complete once at 0.85.

- [ ] **Step 5: Verify and commit**

Run: npm run test:run -- tests/unit/gesture-interpreter.test.ts tests/unit/coverage.test.ts

Expected: PASS, including the second-pointer cancellation case.

~~~bash
git add src/input src/carving tests
git commit -m "feat: add mobile gestures and guided carving coverage"
~~~

---

### Task 5: Add Stone Feedback, Audio and Adaptive Quality

**Files:**
- Create: src/scene/effects-system.ts
- Create: src/audio/audio-system.ts
- Create: src/performance/quality-controller.ts
- Create: public/audio/stone-hit-1.ogg, stone-hit-2.ogg, stone-scrape.ogg, workshop.ogg
- Modify: docs/assets/ATTRIBUTION.md
- Test: tests/unit/quality-controller.test.ts, tests/unit/audio-system.test.ts

**Interfaces:**
- Consumes: carving progress events from Task 4 and scene coordinates from Task 3.
- Produces: EffectsSystem.impact(), dust(), dropBlock(), setQuality(); AudioSystem.unlock(), hit(), scrape(), setMuted(); QualityController.sample().

- [ ] **Step 1: Write adaptive-quality tests**

~~~ts
import { expect, it } from 'vitest';
import { QualityController } from '../../src/performance/quality-controller';

it('downgrades only after sustained low frame rate', () => {
  const quality = new QualityController('high', 45);
  for (let i = 0; i < 119; i += 1) quality.sample(30);
  expect(quality.tier).toBe('high');
  expect(quality.sample(30)).toBe('medium');
});
~~~

- [ ] **Step 2: Implement pooled effects**

Preallocate chip and dust particles; never allocate inside the render loop. high/medium/low tiers use at most 140/80/35 visible particles. dropBlock() animates only prepared rough groups. Tool recoil is a short transform animation and must not change raycast geometry.

- [ ] **Step 3: Implement resilient audio and vibration**

AudioSystem must unlock AudioContext on the first pointer action, rotate between two impact samples, throttle impacts to at most 12 per second, persist mute preference, and silently continue if decoding fails. Call navigator.vibrate(8) only when available and not muted by the user's vibration toggle.

- [ ] **Step 4: Implement the quality controller**

Start from device-memory/pixel-ratio hints when available. Downgrade after 120 consecutive frames below the tier threshold; never upgrade during an active carving stroke. Tier changes adjust renderer pixel ratio, shadow use, particle cap and material detail.

- [ ] **Step 5: Verify and commit**

Run: npm run test:run && npm run build

Expected: PASS; a forced low-FPS test switches tiers without interrupting phase state.

~~~bash
git add src/scene/effects-system.ts src/audio src/performance public/audio docs/assets tests
git commit -m "feat: add carving feedback audio and adaptive quality"
~~~

---

### Task 6: Wire the Complete Game, Results, Recovery and PWA Fallback

**Files:**
- Create: src/app.ts, src/ui/ui-controller.ts
- Create: public/fallback.html
- Modify: src/main.ts, src/styles.css, vite.config.ts, index.html
- Test: tests/unit/app.test.ts, tests/e2e/game-flow.spec.ts
- Create: playwright.config.ts

**Interfaces:**
- Consumes: every public interface from Tasks 1–5.
- Produces: App.start(), pause(), resume(), reset(), destroy(); complete playable flow.

- [ ] **Step 1: Write the orchestration test**

~~~ts
import { expect, it, vi } from 'vitest';
import { App } from '../../src/app';

it('completes a region once, saves the new phase and updates UI', () => {
  const deps = {
    scene: { setPhase: vi.fn(), setPaused: vi.fn() },
    ui: { render: vi.fn(), showCultureCards: vi.fn() },
    persistence: { save: vi.fn(), load: vi.fn(() => null), clear: vi.fn() },
  };
  const app = new App(deps as never);
  app.start();
  app.completeCurrentPhase();
  expect(deps.persistence.save).toHaveBeenCalled();
  expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'roughing' }));
});
~~~

- [ ] **Step 2: Implement application wiring**

App owns the GameSnapshot and is the only component allowed to call transition(). It routes coverage progress to state, state to UI/sculpture, and phase completion to persistence. visibilitychange pauses/resumes rendering and audio. Reset clears progress and returns all sculpture/effects systems to their initial state.

- [ ] **Step 3: Implement the approved DOM interface**

UIController must render the start screen, one-line phase instructions, progress ring, tool label, sound/vibration toggles, “换个角度”, 3-second idle hint, three cultural cards, result time, 匠心值, “再雕一次”, “了解曲阳石雕” and “资料来源”. The screenshot-friendly result card is ordinary DOM at 9:16 so the visitor can use the phone's native screenshot; do not add upload or server sharing.

- [ ] **Step 4: Add PWA caching and fallback behavior**

Configure vite-plugin-pwa to precache the shell, models and core audio with a versioned cache. Detect WebGL before constructing SceneManager; when unavailable, replace #app with the contents/link of fallback.html. Show real model-loading progress, retry once on AssetLoadError, then show “重新加载” and “阅读曲阳石雕介绍”.

- [ ] **Step 5: Write the mobile happy-path E2E test**

~~~ts
import { expect, test } from '@playwright/test';

test('visitor can start and reach the carving HUD', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '开始雕刻' }).click();
  await expect(page.getByText('试凿一下')).toBeVisible();
  await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '0');
});
~~~

- [ ] **Step 6: Verify and commit**

Run: npm run test:run && npm run build && npm run test:e2e

Expected: unit and E2E tests PASS; generated manifest and service worker exist in dist/.

~~~bash
git add src public/fallback.html index.html vite.config.ts playwright.config.ts tests
git commit -m "feat: complete the guided carving game flow"
~~~

---

### Task 7: Performance, Compatibility, Cultural Review and Release Evidence

**Files:**
- Create: docs/qa/device-matrix.md, docs/qa/usability-results.md, docs/qa/cultural-review.md
- Create: scripts/check-budgets.mjs
- Modify: package.json, docs/assets/ATTRIBUTION.md

**Interfaces:**
- Consumes: production build from Task 6.
- Produces: reproducible budget check and signed-off release evidence.

- [ ] **Step 1: Add a deterministic bundle-budget check**

~~~js
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = readdirSync('dist', { recursive: true }).map(String);
const bytes = files.reduce((sum, file) => {
  const path = join('dist', file);
  return statSync(path).isFile() ? sum + statSync(path).size : sum;
}, 0);
const limit = 15 * 1024 * 1024;
if (bytes > limit) throw new Error(`dist size ${bytes} exceeds ${limit}`);
console.log(`budget ok: ${bytes} bytes`);
~~~

Add npm script check:budgets = node scripts/check-budgets.mjs.

- [ ] **Step 2: Run automated release checks**

Run: npm run test:run && npm run build && npm run check:budgets && npm run test:e2e

Expected: all tests PASS, dist is no more than 15 MB, and the mobile smoke test passes.

- [ ] **Step 3: Complete the real-device matrix**

Record device model, OS, browser, load time, average carving FPS, minimum FPS, audio, vibration, pinch behavior, resume behavior and result-page outcome. Required rows: WeChat embedded browser on one iPhone and one Android; iPhone Safari; two common Chinese Android vendor browsers at different performance levels. Add one Chrome smoke row marked non-priority.

- [ ] **Step 4: Run visitor usability testing**

Give 5–10 first-time visitors only the QR code. Record completion time, whether staff help was needed, gesture errors, unread text and recalled cultural points. Release passes when at least 80% finish unaided in 2–3 minutes. If it fails, fix the observed blocking issue and repeat the automated checks before retesting.

- [ ] **Step 5: Complete cultural and asset review**

Ask the supervising teacher or a Quyang stone-carving practitioner to review the lion silhouette, the five-step disclaimer, the three result facts and all source links. Record reviewer, date, exact requested changes and approval in cultural-review.md. Verify every shipped model, texture and sound has a complete row in ATTRIBUTION.md.

- [ ] **Step 6: Final verification and commit**

Run: git status --short && npm run test:run && npm run build && npm run check:budgets && npm run test:e2e

Expected: only the QA documents intended for this task are uncommitted before the commit; all checks PASS.

~~~bash
git add docs/qa docs/assets scripts package.json package-lock.json
git commit -m "test: document mobile release validation"
~~~

---

## Plan Self-Review Result

- Spec coverage: all approved gameplay, interaction, content, architecture, licensing, performance, fallback, privacy and QA requirements map to Tasks 1–7.
- Scope: one sculpture and one route only; no account, leaderboard, multiplayer, store, admin system or free boolean carving was added.
- Type consistency: GameSnapshot, GamePhase, App, CoverageTracker, SceneManager and system method names are defined before their consumers.
- Placeholder scan: every task has concrete paths, commands, expected results and assigned verification.
- Chrome priority: Chrome is explicitly a non-priority smoke check, matching the final user correction.
