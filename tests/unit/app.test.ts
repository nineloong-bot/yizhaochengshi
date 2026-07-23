import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/app';
import type { QualityTier } from '../../src/scene/scene-manager';
import type { LionRegion } from '../../src/scene/sculpture-system';
import { UIController } from '../../src/ui/ui-controller';

function createDeps() {
  return {
    scene: {
      setPaused: vi.fn(),
      setQuality: vi.fn(),
      focusRegion: vi.fn(),
      cycleAngle: vi.fn(),
      dropSectionBlocks: vi.fn(),
      setToolPhase: vi.fn(),
      positionTool: vi.fn(),
      hideTool: vi.fn(),
      getModelBounds: vi.fn(() => ({ minY: 0, maxY: 2.8 })),
      applyCameraGesture: vi.fn(),
      raycast: vi.fn((_x: number, _y: number, _region: LionRegion): {
        uv: { x: number; y: number };
        point: { x: number; y: number; z: number };
      } | undefined => ({ uv: { x: 0.9, y: 0.9 }, point: { x: 1, y: 2, z: 3 } })),
      sculpture: { setPhase: vi.fn(), reset: vi.fn() },
      effects: { impact: vi.fn(), dust: vi.fn(), dropBlock: vi.fn(), reset: vi.fn(), setQuality: vi.fn() },
    },
    ui: { render: vi.fn(), renderIntermission: vi.fn(), showCultureCards: vi.fn(), setIdleHint: vi.fn(), notifyInteraction: vi.fn(), destroy: vi.fn() },
    audio: {
      unlock: vi.fn(), hit: vi.fn(), scrape: vi.fn(), setPaused: vi.fn(),
      setMuted: vi.fn(), setVibrationEnabled: vi.fn(),
    },
    quality: {
      tier: 'high' as QualityTier,
      sample: vi.fn((_framesPerSecond: number, _carvingActive?: boolean): QualityTier => 'high'),
    },
  };
}

describe('App orchestration', () => {
  it('always opens at the intro without a stored-progress dependency', () => {
    const app = new App(createDeps());

    expect(app.state).toMatchObject({ phase: 'intro', phaseProgress: 0, sectionProgress: [0, 0, 0] });
  });

  it('lets the tutorial gain progress from every visible part of the sculpture', () => {
    const deps = createDeps();
    deps.scene.raycast.mockImplementation((_x, _y, region) => (
      region === 'lion_paws'
        ? { uv: { x: 0.5, y: 0.5 }, point: { x: 0, y: 0.4, z: 1 } }
        : undefined
    ));
    const app = new App(deps);
    app.start();

    app.handleGesture({ type: 'carve-start', id: 1, x: 100, y: 120 });

    expect(app.state.phaseProgress).toBeGreaterThan(0);
  });

  it('completes a region once, enters intermission, then advances to next phase', () => {
    vi.useFakeTimers();
    const deps = createDeps();
    const app = new App(deps);

    app.start();
    app.completeCurrentPhase();

    expect(app.state.intermission).toBe('tutorial');
    // Scene updated to completed state immediately
    expect(deps.scene.sculpture.setPhase).toHaveBeenLastCalledWith('tutorial', 1, [1, 1, 1]);
    // Intermission screen shown after 600ms delay
    expect(deps.ui.renderIntermission).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(deps.ui.renderIntermission).toHaveBeenLastCalledWith('tutorial');

    app.advanceIntermission();

    expect(app.state.phase).toBe('roughing');
    expect(app.state.intermission).toBeNull();
    expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'roughing' }));
    expect(deps.scene.sculpture.setPhase).toHaveBeenLastCalledWith('roughing', 0, [0, 0, 0]);
    vi.useRealTimers();
  });

  it('pauses and resumes rendering and audio with the current state', () => {
    const deps = createDeps();
    const app = new App(deps);

    app.pause();
    app.resume();

    expect(deps.scene.setPaused).toHaveBeenNthCalledWith(1, true);
    expect(deps.scene.setPaused).toHaveBeenNthCalledWith(2, false);
    expect(deps.audio.setPaused).toHaveBeenNthCalledWith(1, true);
    expect(deps.audio.setPaused).toHaveBeenNthCalledWith(2, false);
  });

  it('reset restores sculpture and effects', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();

    app.reset();

    expect(deps.scene.sculpture.reset).toHaveBeenCalledOnce();
    expect(deps.scene.effects.reset).toHaveBeenCalledOnce();
    expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'intro' }));
  });

  it('reset from paused resumes runtime and can start a fresh game', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();
    app.pause();

    app.reset();
    app.start();

    expect(app.state).toMatchObject({ phase: 'tutorial', paused: false, phaseProgress: 0 });
    expect(deps.scene.setPaused).toHaveBeenLastCalledWith(false);
    expect(deps.audio.setPaused).toHaveBeenLastCalledWith(false);
  });

  it('reports full tutorial progress without averaging two unused sections', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();

    app.setSectionProgress(0, 0.175);

    expect(app.state.phaseProgress).toBeCloseTo(0.35);
  });

  it('keeps live pre-load progress when scene mounting triggers refresh', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();
    app.setSectionProgress(0, 0.5);
    app.setSectionProgress(1, 0.5);
    app.setSectionProgress(2, 0.5);

    app.refresh();
    app.handleGesture({ type: 'carve-start', id: 1, x: 100, y: 120 });

    expect(app.state.phaseProgress).toBeGreaterThanOrEqual(0.5);
  });

  it('routes a quality tier change once through the scene manager', () => {
    const deps = createDeps();
    deps.quality.sample.mockReturnValue('medium');
    const app = new App(deps);

    app.samplePerformance(31);

    expect(deps.quality.sample).toHaveBeenCalledWith(31, false);
    expect(deps.scene.setQuality).toHaveBeenCalledWith('medium');
    expect(deps.scene.effects.setQuality).not.toHaveBeenCalled();
  });

  it('drives gestures, rough drops and every phase through the cultural result', () => {
    let now = 1_000;
    const deps = createDeps();
    const app = new App({ ...deps, now: () => now });
    app.start();

    app.handleGesture({ type: 'carve-start', id: 1, x: 100, y: 120 });
    expect(deps.scene.effects.impact).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(deps.scene.effects.dust).toHaveBeenCalled();
    expect(deps.audio.hit).toHaveBeenCalled();
    expect(app.state.phaseProgress).toBeGreaterThan(0);

    // Complete tutorial phase
    for (let s = 0; s < 3; s += 1) app.setSectionProgress(s, 1);
    app.completeCurrentPhase();
    app.advanceIntermission();
    // Roughing: partial progress triggers block drops
    app.setSectionProgress(0, 0.25);
    expect(deps.scene.dropSectionBlocks).toHaveBeenCalled();

    // Complete roughing
    for (let s = 0; s < 3; s += 1) app.setSectionProgress(s, 1);
    app.completeCurrentPhase();
    app.advanceIntermission();
    // Complete shaping, detailing, polishing
    for (let index = 0; index < 3; index += 1) {
      for (let s = 0; s < 3; s += 1) app.setSectionProgress(s, 1);
      app.completeCurrentPhase();
      app.advanceIntermission();
    }
    now = 126_000;
    for (let s = 0; s < 3; s += 1) app.setSectionProgress(s, 1);
    app.completeCurrentPhase();
    app.advanceIntermission();

    expect(app.state).toMatchObject({ phase: 'result', score: 100 });
    expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({
      phase: 'result', score: 100, elapsedSeconds: 125,
    }));
    expect(deps.ui.showCultureCards).toHaveBeenCalledOnce();
  });

  it('preserves fractional score across realistic small coverage stamps', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();

    for (let index = 1; index <= 12; index += 1) app.setSectionProgress(index % 3, index / 1024);

    expect(app.state.score).toBeGreaterThan(0);
  });

  it('cycles scene angles and moves the active tool to carving hits', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();

    app.changeAngle();
    app.changeAngle();
    app.handleGesture({ type: 'carve-start', id: 1, x: 100, y: 120 });

    expect(deps.scene.cycleAngle).toHaveBeenCalledTimes(2);
    expect(deps.scene.positionTool).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(deps.scene.setToolPhase).toHaveBeenCalledWith('tutorial');
  });

  it('reuses one raycast hit for coverage, tool placement and effects per carve move', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();
    app.handleGesture({ type: 'carve-start', id: 1, x: 100, y: 120 });
    deps.scene.raycast.mockClear();
    deps.scene.positionTool.mockClear();
    deps.scene.effects.impact.mockClear();
    deps.scene.raycast.mockReturnValue({ uv: { x: 0.1, y: 0.1 }, point: { x: 1, y: 2, z: 3 } });
    const before = app.state.phaseProgress;

    app.handleGesture({ type: 'carve-move', id: 1, x: 110, y: 125 });

    expect(deps.scene.raycast).toHaveBeenCalled();
    expect(deps.scene.positionTool).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(deps.scene.effects.impact).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(app.state.phaseProgress).toBeGreaterThan(before);
  });
});

describe('UIController', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="app"><div id="scene"></div><div id="interface"></div></main>';
  });

  it('renders the start action and the carving HUD accessibly', () => {
    const onStart = vi.fn();
    const ui = new UIController(document.querySelector('#interface')!, { onStart });

    ui.render({ phase: 'intro', phaseProgress: 0, sectionProgress: [0, 0, 0], score: 0, paused: false, intermission: null });
    const start = document.querySelector<HTMLButtonElement>('[data-action="start"]')!;
    start.click();
    expect(start.textContent).toContain('开始雕刻');
    expect(onStart).toHaveBeenCalledOnce();

    ui.render({ phase: 'tutorial', phaseProgress: 0, sectionProgress: [0, 0, 0], score: 0, paused: false, intermission: null });
    expect(document.body.textContent).toContain('试凿一下');
    expect(document.querySelector('#progress')?.getAttribute('aria-valuenow')).toBe('0');
    expect(document.body.textContent).toContain('锤子·粗錾');
    expect(document.body.textContent).toContain('换个角度');
  });

  it('renders three facts and a screenshot-friendly result card', () => {
    const ui = new UIController(document.querySelector('#interface')!, {});

    ui.render({ phase: 'result', phaseProgress: 0, sectionProgress: [1, 1, 1], score: 88, paused: false, intermission: null });

    expect(document.querySelectorAll('.culture-card')).toHaveLength(3);
    expect(document.querySelector('.result-card')?.getAttribute('aria-label')).toBe('可截图保存的雕刻成果卡');
    expect(document.body.textContent).toContain('匠心值');
    expect(document.body.textContent).toContain('再雕一次');
    expect(document.body.textContent).toContain('了解曲阳石雕');
    expect(document.body.textContent).toContain('资料来源');
    expect(document.body.textContent).toContain('Chinese guardian lion');
    expect(document.body.textContent).toContain('rvscanners');
    expect(document.querySelector('a[href="https://sketchfab.com/3d-models/chinese-guardian-lion-afdb632cc23f4c0c9bbaa1100010039f"]')).not.toBeNull();
    expect(document.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]')).not.toBeNull();
  });

  it('rounds fractional score only when rendering the result', () => {
    const ui = new UIController(document.querySelector('#interface')!, {});
    ui.render({ phase: 'result', phaseProgress: 0, sectionProgress: [1, 1, 1], score: 12.6, paused: false, intermission: null });
    expect(document.querySelector('.result-card')?.textContent).toContain('13');
  });

  it('labels the finishing tool as the polishing stone shown in the scene', () => {
    const ui = new UIController(document.querySelector('#interface')!, {});
    ui.render({ phase: 'finishing', phaseProgress: 0, sectionProgress: [1, 1, 1], score: 80, paused: false, intermission: null });
    expect(document.querySelector('.tool-readout strong')?.textContent).toContain('磨石');
    expect(document.querySelector('.tool-readout strong')?.textContent).not.toContain('羊毛刷');
  });

  it('renders restored sound and vibration preferences in the HUD', () => {
    const ui = new UIController(document.querySelector('#interface')!, {}, {
      muted: true,
      vibrationEnabled: false,
    });

    ui.render({ phase: 'tutorial', phaseProgress: 0, sectionProgress: [0, 0, 0], score: 0, paused: false, intermission: null });

    expect(document.querySelector<HTMLInputElement>('[data-control="sound"]')?.checked).toBe(false);
    expect(document.querySelector<HTMLInputElement>('[data-control="vibration"]')?.checked).toBe(false);
  });
});
