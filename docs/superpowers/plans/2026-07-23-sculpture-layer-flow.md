# Sculpture Layer Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the misaligned ad-hoc proxy/clone flow with one canonical sculpture transform and a deterministic block blank → coarse lion → fine lion progression driven independently by top, middle, and bottom coverage.

**Architecture:** Normalize the existing lion GLB once and derive all visible layers and hit volumes beneath one canonical root. Keep phase-to-layer mapping pure in `SculptureSystem`, geometry generation in a focused `sculpture-layers` module, Three.js application in `SceneManager`, and phase interaction settings in one configuration module.

**Tech Stack:** TypeScript 7, Three.js 0.185, Vitest 4, Playwright 1.61, Vite 8.

## Global Constraints

- Do not add, edit, or generate another GLB file.
- Derive the block blank and coarse model at runtime from `public/models/quyang-lion.glb`.
- Preserve the six-phase order, intermissions, persistence, and result screen.
- Do not rebuild geometry on pointer move; all derived layers are prepared once during scene mount.
- Preserve unrelated uncommitted workspace changes and stage only task-owned files.
- Use the existing portrait-first mobile performance budget.

---

## File Structure

- `src/core/phase-config.ts` — single source of truth for active regions, section mode, completion threshold, tool label, and audio feedback.
- `src/scene/sculpture-layers.ts` — canonical normalization, hierarchy-preserving coarse clone, voxel block classification, and shared layer names.
- `src/scene/sculpture-system.ts` — pure phase/section-progress to visual-layer-state mapping.
- `src/scene/scene-manager.ts` — constructs the canonical layers and applies adapter state to Three.js objects/materials.
- `src/scene/effects-system.ts` — animates registered generated blank blocks without a fixed 12-name allowlist.
- `src/carving/coverage.ts` — correctly routes single-section samples to the one active tracker.
- `src/carving/carving-controller.ts` — consumes actual model bounds.
- `src/app.ts` — consumes phase configuration and reports correct single-section progress.
- `src/ui/ui-controller.ts` — reads tool labels from phase configuration.
- `tests/unit/sculpture-layers.test.ts` — canonical alignment and deterministic block generation.
- Existing unit and browser tests — layer mapping, coverage, orchestration, loading, refresh, and full-flow regressions.

---

### Task 1: Pure phase-to-layer state

**Files:**
- Modify: `src/scene/sculpture-system.ts`
- Modify: `tests/unit/sculpture-system.test.ts`

**Interfaces:**
- Produces: `SculptureLayerState`, `layerStateForPhase(phase, progress, sectionProgress)`, and `SculptureAdapter.applyLayerState(state)`.
- Consumes: existing `GamePhase` and three normalized section progress values.

- [ ] **Step 1: Write failing state-mapping tests**

Add focused assertions that do not depend on Three.js:

```ts
import { layerStateForPhase } from '../../src/scene/sculpture-system';

it('ends roughing with only the retained block embryo visible', () => {
  expect(layerStateForPhase('roughing', 1, [1, 1, 1])).toMatchObject({
    blankRetention: [0, 0, 0],
    embryoVisibility: [1, 1, 1],
    coarseReveal: [0, 0, 0],
    fineReveal: [0, 0, 0],
  });
});

it('shapes one section without revealing its neighbours', () => {
  expect(layerStateForPhase('shaping', 0.25, [0.75, 0, 0])).toMatchObject({
    embryoVisibility: [0.25, 1, 1],
    coarseReveal: [0.75, 0, 0],
    fineReveal: [0, 0, 0],
  });
});

it('details one section from coarse to fine independently', () => {
  expect(layerStateForPhase('detailing', 0.2, [0, 0.6, 0])).toMatchObject({
    embryoVisibility: [0, 0, 0],
    coarseReveal: [1, 0.4, 1],
    fineReveal: [0, 0.6, 0],
  });
});

it('keeps only the fine layer for polishing and finishing', () => {
  expect(layerStateForPhase('polishing', 0.4, [0.4, 0, 0])).toMatchObject({
    embryoVisibility: [0, 0, 0], coarseReveal: [0, 0, 0], fineReveal: [1, 1, 1], polish: 0.4,
  });
  expect(layerStateForPhase('finishing', 0.4, [0.4, 0, 0])).toMatchObject({
    embryoVisibility: [0, 0, 0], coarseReveal: [0, 0, 0], fineReveal: [1, 1, 1], polish: 1, finish: 0.4,
  });
});
```

- [ ] **Step 2: Run the tests and confirm the expected red failure**

Run: `npm test -- --run tests/unit/sculpture-system.test.ts`

Expected: FAIL because `layerStateForPhase` and the new adapter state do not exist.

- [ ] **Step 3: Implement the minimal pure state function**

Define the exact state type and mapping:

```ts
export interface SculptureLayerState {
  blankRetention: [number, number, number];
  embryoVisibility: [number, number, number];
  coarseReveal: [number, number, number];
  fineReveal: [number, number, number];
  coarseBlockiness: number;
  polish: number;
  finish: number;
  guideSections: [boolean, boolean, boolean];
}

export function layerStateForPhase(
  phase: GamePhase,
  progress = 0,
  sectionProgress: [number, number, number] = [0, 0, 0],
): SculptureLayerState {
  const sections = sectionProgress.map(clamp01) as [number, number, number];
  const zero: [number, number, number] = [0, 0, 0];
  const one: [number, number, number] = [1, 1, 1];
  if (phase === 'roughing') return {
    blankRetention: sections.map((value) => 1 - value) as [number, number, number],
    embryoVisibility: one, coarseReveal: zero, fineReveal: zero,
    coarseBlockiness: 1, polish: 0, finish: 0,
    guideSections: sections.map((value) => value < 1) as [boolean, boolean, boolean],
  };
  if (phase === 'shaping') return {
    blankRetention: zero,
    embryoVisibility: sections.map((value) => 1 - value) as [number, number, number],
    coarseReveal: sections, fineReveal: zero,
    coarseBlockiness: 1, polish: 0, finish: 0,
    guideSections: sections.map((value) => value < 1) as [boolean, boolean, boolean],
  };
  if (phase === 'detailing') return {
    blankRetention: zero, embryoVisibility: zero,
    coarseReveal: sections.map((value) => 1 - value) as [number, number, number],
    fineReveal: sections,
    coarseBlockiness: 1, polish: 0, finish: 0,
    guideSections: sections.map((value) => value < 1) as [boolean, boolean, boolean],
  };
  const fineVisible = ['polishing', 'finishing', 'result'].includes(phase) ? one : zero;
  return {
    blankRetention: zero, embryoVisibility: zero, coarseReveal: zero, fineReveal: fineVisible,
    coarseBlockiness: 1,
    polish: phase === 'polishing' ? clamp01(progress) : ['finishing', 'result'].includes(phase) ? 1 : 0,
    finish: phase === 'finishing' ? clamp01(progress) : phase === 'result' ? 1 : 0,
    guideSections: [false, false, false],
  };
}
```

Update `SculptureSystem.setPhase()` to call `adapter.applyLayerState(layerStateForPhase(...))`, and update its test harness to provide that method. Do not retain a second granular adapter path.

- [ ] **Step 4: Run the state tests**

Run: `npm test -- --run tests/unit/sculpture-system.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit this task**

```bash
git add src/scene/sculpture-system.ts tests/unit/sculpture-system.test.ts
git commit -m "refactor: make sculpture layer state deterministic"
```

---

### Task 2: Canonical model normalization and aligned coarse clone

**Files:**
- Create: `src/scene/sculpture-layers.ts`
- Create: `tests/unit/sculpture-layers.test.ts`
- Modify: `src/scene/scene-manager.ts`
- Modify: `tests/unit/scene-manager.test.ts`

**Interfaces:**
- Produces: `prepareSculptureLayers(source, targetHeight)`, returning `{ root, fine, coarse, bounds }`, and `createHitRegions(bounds)`.
- Consumes: the one loaded lion `THREE.Group`.

- [ ] **Step 1: Write failing canonical-alignment tests**

```ts
import * as THREE from 'three';
import { prepareSculptureLayers } from '../../src/scene/sculpture-layers';

it('places fine and coarse layers on the same center, base and size', () => {
  const source = new THREE.Group();
  const parent = new THREE.Group();
  parent.position.set(3, 4, -2);
  parent.rotation.y = 0.35;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 3));
  mesh.position.set(1, 2, 0.5);
  parent.add(mesh);
  source.add(parent);

  const layers = prepareSculptureLayers(source, 2.8);
  layers.root.updateMatrixWorld(true);
  const fineBox = new THREE.Box3().setFromObject(layers.fine);
  const coarseBox = new THREE.Box3().setFromObject(layers.coarse);

  expect(fineBox.min.toArray()).toEqual(coarseBox.min.toArray());
  expect(fineBox.max.toArray()).toEqual(coarseBox.max.toArray());
  expect(fineBox.min.y).toBeCloseTo(0);
  expect(fineBox.max.y - fineBox.min.y).toBeCloseTo(2.8);
});

it('preserves nested source transforms in the coarse hierarchy', () => {
  const source = nestedTransformedMeshFixture();
  const { fine, coarse } = prepareSculptureLayers(source, 2.8);
  expect(new THREE.Box3().setFromObject(coarse)).toEqual(new THREE.Box3().setFromObject(fine));
});
```

- [ ] **Step 2: Run the new tests and confirm red**

Run: `npm test -- --run tests/unit/sculpture-layers.test.ts`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement hierarchy-preserving preparation**

Use two deep object clones before modifying materials. Apply the same transform to each layer root:

```ts
export interface PreparedSculptureLayers {
  root: THREE.Group;
  fine: THREE.Group;
  coarse: THREE.Group;
  bounds: THREE.Box3;
}

export function prepareSculptureLayers(source: THREE.Group, targetHeight = 2.8): PreparedSculptureLayers {
  source.updateMatrixWorld(true);
  const sourceBox = new THREE.Box3().setFromObject(source);
  const size = sourceBox.getSize(new THREE.Vector3());
  if (sourceBox.isEmpty() || !Number.isFinite(size.y) || size.y <= 0) {
    throw new Error('Lion model has invalid bounds');
  }
  const scale = targetHeight / size.y;
  const center = sourceBox.getCenter(new THREE.Vector3());
  const root = new THREE.Group();
  root.name = 'canonical_sculpture';
  const makeLayer = (name: string): THREE.Group => {
    const layer = new THREE.Group();
    layer.name = name;
    const clone = source.clone(true);
    const normalizer = new THREE.Group();
    normalizer.scale.setScalar(scale);
    normalizer.position.set(-center.x * scale, -sourceBox.min.y * scale, -center.z * scale);
    normalizer.add(clone);
    layer.add(normalizer);
    return layer;
  };
  const fine = makeLayer('fine_lion');
  const coarse = makeLayer('coarse_lion');
  root.add(fine, coarse);
  root.updateMatrixWorld(true);
  return { root, fine, coarse, bounds: new THREE.Box3().setFromObject(fine) };
}
```

Replace every coarse mesh material with its own `MeshStandardMaterial` using `flatShading: true`, without flattening or manually copying mesh-local transforms. Replace fine materials independently.

- [ ] **Step 4: Integrate the canonical root into `SceneManager.prepareLion()`**

Remove the current second normalization and manual mesh extraction. Add the returned `root` once to `sculptureRoot`, store the returned bounds, and point the adapter at the named `fine_lion` and `coarse_lion` layers.

Add a failing test that `createHitRegions(bounds)` returns exactly the five existing region names, that every region center lies within the canonical bounds, and that their materials have `transparent: true`, `opacity: 0`, and `depthWrite: false`. Implement the hit volumes from normalized bound proportions: head and mane in the top third, chest and face in the middle/top transition, and paws in the bottom third. Add the returned `hit_regions` group under the canonical root; never use these meshes as visible sculpture layers.

- [ ] **Step 5: Run focused tests**

Run: `npm test -- --run tests/unit/sculpture-layers.test.ts tests/unit/scene-manager.test.ts`

Expected: PASS, including the nested transform fixture.

- [ ] **Step 6: Commit this task**

```bash
git add src/scene/sculpture-layers.ts tests/unit/sculpture-layers.test.ts src/scene/scene-manager.ts tests/unit/scene-manager.test.ts
git commit -m "fix: align sculpture layers to one canonical transform"
```

---

### Task 3: Deterministic block blank and section transitions

**Files:**
- Modify: `src/scene/sculpture-layers.ts`
- Modify: `src/scene/scene-manager.ts`
- Modify: `src/scene/effects-system.ts`
- Modify: `tests/unit/sculpture-layers.test.ts`
- Modify: `tests/unit/scene-manager.test.ts`
- Modify: `tests/unit/effects-system.test.ts`

**Interfaces:**
- Produces: `createBlockBlank(fine, bounds, grid)`, `BlockBlank`, and `EffectsSystem.registerDropTargets(names)`.
- Consumes: canonical fine geometry and the layer state from Task 1.

- [ ] **Step 1: Write failing block-classification tests**

Use a small box/sphere fixture and assert deterministic output:

```ts
it('creates a full blank and a stable blocky embryo from fine vertices', () => {
  const fine = new THREE.Group();
  fine.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8)));
  const bounds = new THREE.Box3().setFromObject(fine);
  const first = createBlockBlank(fine, bounds, { x: 5, y: 8, z: 4 });
  const second = createBlockBlank(fine, bounds, { x: 5, y: 8, z: 4 });
  expect(first.blocks.length).toBe(160);
  expect(first.retainedNames).toEqual(second.retainedNames);
  expect(first.removableBySection.flat().length).toBeGreaterThan(0);
  expect(first.retainedNames.length).toBeGreaterThan(0);
});

it('groups removable blocks into top middle and bottom in stable outer-first order', () => {
  const blank = createBlockBlank(fixture, new THREE.Box3().setFromObject(fixture), { x: 5, y: 8, z: 4 });
  expect(blank.removableBySection).toHaveLength(3);
  expect(blank.removableBySection[0][0].distance).toBeGreaterThanOrEqual(blank.removableBySection[0].at(-1)!.distance);
});
```

- [ ] **Step 2: Run the block tests and confirm red**

Run: `npm test -- --run tests/unit/sculpture-layers.test.ts`

Expected: FAIL because `createBlockBlank` is missing.

- [ ] **Step 3: Implement low-resolution occupancy and block generation**

Traverse fine mesh position attributes once, transform vertices into canonical-root space, and mark their voxel cells. Dilate marked cells by one direct neighbour and fill between occupied x-extents per `(y,z)` slice so the retained result is a solid, blocky lion rather than a hollow surface. Generate every grid cell as a blank block and classify cells not in the retained occupancy as removable.

Use these exact stable names and records:

```ts
export interface BlankBlockRecord {
  name: string;
  section: 0 | 1 | 2;
  retained: boolean;
  distance: number;
  mesh: THREE.Mesh;
}

export interface BlockBlank {
  root: THREE.Group;
  blocks: BlankBlockRecord[];
  retainedNames: string[];
  removableBySection: [BlankBlockRecord[], BlankBlockRecord[], BlankBlockRecord[]];
}
```

Name blocks `blank_y${y}_z${z}_x${x}`. Sort removable records by descending distance from the nearest retained cell, then by name. If occupancy is empty, mark the center column in each y row as retained so the stage never renders nothing.

- [ ] **Step 4: Write failing adapter transition tests**

Assert that roughing progress 0, 0.25, 0.5, 0.75, and 1 maps to monotonically fewer removable blocks only in the changed section; shaping replaces embryo blocks with coarse reveal; detailing replaces coarse reveal with fine reveal.

- [ ] **Step 5: Apply layer state without rebuilding geometry**

Store block records after mount. `applyLayerState()` must only change existing object visibility, shader uniforms, and material properties. Map each section's `blankRetention` to a stable prefix length of its sorted removable list. Retained embryo blocks remain visible throughout roughing and fade/hide by `embryoVisibility` during shaping.

Implement per-layer section clipping uniforms for both coarse and fine layers. Use a shared helper that injects section uniforms into each material; do not keep the current fine-only shader path.

- [ ] **Step 6: Generalize block-drop effects safely**

Replace the fixed `rough_01`–`rough_12` set with registered generated names:

```ts
private readonly dropTargets = new Set<string>();

registerDropTargets(names: readonly string[]): void {
  this.dropTargets.clear();
  names.forEach((name) => this.dropTargets.add(name));
}

dropBlock(name: string): boolean {
  if (!this.dropTargets.has(name)) return false;
  // existing guarded animation setup
}
```

Register only removable blank blocks after scene preparation. Set `DROP_DURATION_SECONDS = 0.45`, hide the block when elapsed time reaches that value, and add a fake-timer/update test proving the block stays active before 0.45 seconds and is hidden at 0.45 seconds. Reset restores every registered block transform before `SculptureSystem` reapplies the current phase.

- [ ] **Step 7: Run focused tests**

Run: `npm test -- --run tests/unit/sculpture-layers.test.ts tests/unit/sculpture-system.test.ts tests/unit/scene-manager.test.ts tests/unit/effects-system.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit this task**

```bash
git add src/scene/sculpture-layers.ts src/scene/scene-manager.ts src/scene/effects-system.ts tests/unit/sculpture-layers.test.ts tests/unit/sculpture-system.test.ts tests/unit/scene-manager.test.ts tests/unit/effects-system.test.ts
git commit -m "feat: derive progressive block blank from lion geometry"
```

---

### Task 4: Central phase configuration and correct progress semantics

**Files:**
- Create: `src/core/phase-config.ts`
- Modify: `src/app.ts`
- Modify: `src/ui/ui-controller.ts`
- Modify: `src/carving/coverage.ts`
- Modify: `src/carving/carving-controller.ts`
- Modify: `tests/unit/app.test.ts`
- Modify: `tests/unit/coverage.test.ts`
- Modify: `tests/unit/content.test.ts`

**Interfaces:**
- Produces: `CARVING_PHASE_CONFIG`, `CarvingPhaseConfig`, and `phaseConfig(phase)`.
- Consumes: actual bounds from `SceneManager.getModelBounds()`.

- [ ] **Step 1: Write failing configuration and single-section progress tests**

```ts
it('keeps phase behaviour in one configuration record', () => {
  expect(CARVING_PHASE_CONFIG.polishing).toMatchObject({
    regions: ['lion_face'], sectionMode: 'single', threshold: 0.7, audio: 'scrape', toolLabel: '磨石',
  });
});

it('routes every single-section hit to section zero', () => {
  const tracker = new SectionCoverageTracker(
    { minY: 10, maxY: 20 }, [0, 0, 0], { singleSection: true, threshold: 0.7 },
  );
  expect(tracker.addSample(10.1, 0.5, 0.5, 0.2).section).toBe(0);
  expect(tracker.addSample(19.9, 0.7, 0.7, 0.2).section).toBe(0);
});

it('reports full progress for tutorial instead of averaging with two unused sections', () => {
  const app = startedApp();
  app.setSectionProgress(0, 0.175);
  expect(app.state.phaseProgress).toBeCloseTo(0.7);
});
```

- [ ] **Step 2: Run focused tests and confirm red**

Run: `npm test -- --run tests/unit/coverage.test.ts tests/unit/app.test.ts tests/unit/content.test.ts`

Expected: FAIL because the configuration does not exist and single-section progress is averaged.

- [ ] **Step 3: Add the central phase configuration**

```ts
export interface CarvingPhaseConfig {
  regions: LionRegion[];
  sectionMode: 'single' | 'three';
  threshold: number;
  toolLabel: string;
  audio: 'hit' | 'scrape';
}

export const CARVING_PHASE_CONFIG = {
  tutorial: { regions: ['lion_head', 'lion_mane'], sectionMode: 'single', threshold: 0.25, toolLabel: '锤子·粗錾', audio: 'hit' },
  roughing: { regions: [...LION_REGIONS], sectionMode: 'three', threshold: 0.7, toolLabel: '锤子·粗錾', audio: 'hit' },
  shaping: { regions: [...LION_REGIONS], sectionMode: 'three', threshold: 0.7, toolLabel: '锤子·平錾', audio: 'hit' },
  detailing: { regions: [...LION_REGIONS], sectionMode: 'three', threshold: 0.7, toolLabel: '锤子·细錾', audio: 'hit' },
  polishing: { regions: ['lion_face'], sectionMode: 'single', threshold: 0.7, toolLabel: '磨石', audio: 'scrape' },
  finishing: { regions: ['lion_head'], sectionMode: 'single', threshold: 0.7, toolLabel: '磨石·打亮', audio: 'scrape' },
} satisfies Record<CarvingGamePhase, CarvingPhaseConfig>;
```

Use this record in `App`, `UIController`, and scene tool switching. Remove duplicate `PHASE_REGIONS`, `TOOLS`, and unused phase-region maps.

- [ ] **Step 4: Fix single-section tracking and display**

Store `singleSection` in `SectionCoverageTracker`. In `addSample()`, force `section = 0` for single-section mode. In `App.setSectionProgress()`, normalize using the current phase's threshold and set `phaseProgress = normalized` for single mode; only average three values for three-section mode.

Pass `dependencies.scene.getModelBounds?.() ?? { minY: 0, maxY: 2.8 }` into `CarvingController`, and extend its constructor to accept the bounds explicitly.

- [ ] **Step 5: Drive block-drop milestones from normalized section progress**

Replace hard-coded four old block names with an adapter callback that receives `{ section, previousProgress, progress }`. Emit only newly crossed quarters. Scene code converts each crossed milestone to the next stable batch from Task 3.

- [ ] **Step 6: Run focused tests**

Run: `npm test -- --run tests/unit/coverage.test.ts tests/unit/app.test.ts tests/unit/content.test.ts tests/unit/scene-manager.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit this task**

```bash
git add src/core/phase-config.ts src/app.ts src/ui/ui-controller.ts src/carving/coverage.ts src/carving/carving-controller.ts tests/unit/app.test.ts tests/unit/coverage.test.ts tests/unit/content.test.ts tests/unit/scene-manager.test.ts
git commit -m "fix: centralize phase rules and coverage progress"
```

---

### Task 5: Restore/reset determinism and remove legacy layer paths

**Files:**
- Modify: `src/scene/sculpture-system.ts`
- Modify: `src/scene/scene-manager.ts`
- Modify: `src/scene/effects-system.ts`
- Modify: `src/app.ts`
- Modify: `tests/unit/app.test.ts`
- Modify: `tests/unit/sculpture-system.test.ts`
- Modify: `tests/unit/scene-manager.test.ts`

**Interfaces:**
- Consumes: the canonical `applyLayerState()` path from Tasks 1–3.
- Produces: one idempotent synchronization path for start, restore, refresh, completion, and reset; `SceneManager.getLayerDebugState(): SculptureLayerDebugState` for deterministic tests and development diagnostics.

- [ ] **Step 1: Write failing restore-equivalence tests**

```ts
it('restores the same shaping layers as uninterrupted play', async () => {
  const restored = await mountedScene();
  restored.sculpture.setPhase('shaping', 0.5, [1, 0.5, 0]);
  const restoredState = restored.debugLayerState();

  const continuous = await mountedScene();
  continuous.sculpture.setPhase('shaping', 0.2, [0.6, 0, 0]);
  continuous.sculpture.setPhase('shaping', 0.5, [1, 0.5, 0]);
  expect(continuous.debugLayerState()).toEqual(restoredState);
});

it('reset followed by start shows a full blank with no coarse or fine residue', async () => {
  const manager = await mountedScene();
  manager.sculpture.setPhase('detailing', 1, [1, 1, 1]);
  manager.sculpture.reset();
  manager.sculpture.setPhase('roughing', 0, [0, 0, 0]);
  expect(manager.debugLayerState()).toMatchObject({ blank: 'full', coarse: 'hidden', fine: 'hidden' });
});
```

- [ ] **Step 2: Run the restore tests and confirm red**

Run: `npm test -- --run tests/unit/app.test.ts tests/unit/scene-manager.test.ts`

Expected: FAIL because old adapter mutations retain call-order-dependent state.

- [ ] **Step 3: Make synchronization idempotent**

Ensure every `applyLayerState()` call sets all block visibility, all coarse/fine section uniforms, all layer root visibility, all polish/finish uniforms, all proxy visibility, and all guide state. Reset cancels active drops and restores transforms before applying the initial layer state.

Define a serializable snapshot with no Three.js object references:

```ts
export interface SculptureLayerDebugState {
  blankVisible: boolean;
  visibleRemovableBlocks: number;
  visibleEmbryoBlocks: number;
  coarseVisible: boolean;
  fineVisible: boolean;
  coarseSections: [number, number, number];
  fineSections: [number, number, number];
  layerBounds: {
    fine: { min: [number, number, number]; max: [number, number, number] };
    coarse: { min: [number, number, number]; max: [number, number, number] };
  };
}
```

Return coordinates rounded to four decimal places. Use this exact method in the restore-equivalence tests instead of inspecting private scene fields.

Remove these legacy concepts completely:

- `rough_lion_scan` built by flattening mesh descendants;
- visible `lion_head`, `lion_chest`, `lion_paws`, `lion_mane`, and `lion_face` primitive sculpture parts;
- `ROUGH_GROUPS` and `rough_01`–`rough_12` assumptions;
- fine-only `setSectionReveal()`;
- duplicate `PHASE_REGION` maps.

- [ ] **Step 4: Run all unit tests**

Run: `npm run test:run`

Expected: all test files PASS with zero unhandled errors.

- [ ] **Step 5: Commit this task**

```bash
git add src/app.ts src/scene/sculpture-system.ts src/scene/scene-manager.ts src/scene/effects-system.ts tests/unit/app.test.ts tests/unit/sculpture-system.test.ts tests/unit/scene-manager.test.ts
git commit -m "fix: make sculpture restore and reset idempotent"
```

---

### Task 6: Browser flow and visual verification

**Files:**
- Modify: `tests/e2e/game-flow.spec.ts`
- Modify if required by observed defects: `src/styles.css`, `src/scene/scene-manager.ts`
- Modify: `docs/qa/usability-results.md`

**Interfaces:**
- Consumes: completed canonical layer flow.
- Produces: browser evidence for phase visuals, rotation alignment, and mobile interaction.

- [ ] **Step 1: Add a failing browser regression using the existing app test hooks**

Expose a development/test-only `window.__SCULPTURE_DEBUG__()` snapshot backed by `SceneManager.getLayerDebugState()`, plus a phase setter that calls the existing sculpture synchronization entry point. Add assertions:

```ts
test('middle phases keep aligned exclusive sculpture layers', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '开始雕刻' }).click();

  await page.evaluate(() => window.__SCULPTURE_DEBUG_SET_PHASE__('roughing', [0, 0, 0]));
  await expect.poll(() => page.evaluate(() => window.__SCULPTURE_DEBUG__())).toMatchObject({
    blankVisible: true, coarseVisible: false, fineVisible: false,
  });

  await page.evaluate(() => window.__SCULPTURE_DEBUG_SET_PHASE__('shaping', [1, 0.5, 0]));
  const before = await page.evaluate(() => window.__SCULPTURE_DEBUG__());
  await page.getByRole('button', { name: /换个角度/ }).click();
  const after = await page.evaluate(() => window.__SCULPTURE_DEBUG__());
  expect(after.layerBounds).toEqual(before.layerBounds);
});
```

The hooks must be installed only when `import.meta.env.DEV` or `import.meta.env.MODE === 'test'`.

- [ ] **Step 2: Run the browser test and confirm red**

Run: `npx playwright test tests/e2e/game-flow.spec.ts --project=chromium`

Expected: FAIL because the debug state and new layer behaviour are not yet exposed.

- [ ] **Step 3: Add the minimal debug snapshot and fix only observed visual defects**

Return serializable numbers rounded to four decimals. Do not expose Three.js objects. If screenshots show clipping or framing issues, adjust only the canonical root/camera constants and record the exact reason in the QA document.

- [ ] **Step 4: Run full verification**

Run these commands independently and require exit code 0 from each:

```bash
npm run test:run
npm run build
npm run check:budgets
npx playwright test tests/e2e/game-flow.spec.ts --project=chromium
```

Expected:

- all unit tests pass;
- TypeScript and Vite build finish without errors;
- budget check passes;
- all focused Chromium game-flow tests pass.

- [ ] **Step 5: Inspect the final diff and update QA evidence**

Run:

```bash
git diff --check
git status --short
git diff --stat
```

Record viewport, phase sequence, layer exclusivity, rotation alignment, and any remaining device-only validation in `docs/qa/usability-results.md`. Do not claim physical-device validation unless it was actually performed.

- [ ] **Step 6: Commit this task**

```bash
git add tests/e2e/game-flow.spec.ts src/scene/scene-manager.ts src/styles.css docs/qa/usability-results.md
git commit -m "test: verify aligned carving layer flow"
```
