import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/app';
import { UIController } from '../../src/ui/ui-controller';

function createDeps() {
  return {
    scene: {
      setPaused: vi.fn(),
      focusRegion: vi.fn(),
      applyCameraGesture: vi.fn(),
      raycast: vi.fn(() => ({ uv: { x: 0.5, y: 0.5 } })),
      sculpture: { setPhase: vi.fn(), reset: vi.fn() },
      effects: { impact: vi.fn(), dust: vi.fn(), reset: vi.fn(), setQuality: vi.fn() },
    },
    ui: { render: vi.fn(), showCultureCards: vi.fn(), setIdleHint: vi.fn(), destroy: vi.fn() },
    audio: {
      unlock: vi.fn(), hit: vi.fn(), scrape: vi.fn(), setPaused: vi.fn(),
      setMuted: vi.fn(), setVibrationEnabled: vi.fn(),
    },
    persistence: { save: vi.fn(), load: vi.fn(() => null), clear: vi.fn() },
  };
}

describe('App orchestration', () => {
  it('completes a region once, saves the new phase and updates UI', () => {
    const deps = createDeps();
    const app = new App(deps);

    app.start();
    app.completeCurrentPhase();

    expect(deps.persistence.save).toHaveBeenCalledOnce();
    expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'roughing' }));
    expect(deps.scene.sculpture.setPhase).toHaveBeenLastCalledWith('roughing', 0);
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

  it('reset clears persisted progress and restores sculpture and effects', () => {
    const deps = createDeps();
    const app = new App(deps);
    app.start();

    app.reset();

    expect(deps.persistence.clear).toHaveBeenCalledOnce();
    expect(deps.scene.sculpture.reset).toHaveBeenCalledOnce();
    expect(deps.scene.effects.reset).toHaveBeenCalledOnce();
    expect(deps.ui.render).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'intro' }));
  });
});

describe('UIController', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main id="app"><div id="scene"></div><div id="interface"></div></main>';
  });

  it('renders the start action and the carving HUD accessibly', () => {
    const onStart = vi.fn();
    const ui = new UIController(document.querySelector('#interface')!, { onStart });

    ui.render({ phase: 'intro', phaseProgress: 0, score: 0, paused: false });
    const start = document.querySelector<HTMLButtonElement>('[data-action="start"]')!;
    start.click();
    expect(start.textContent).toContain('开始雕刻');
    expect(onStart).toHaveBeenCalledOnce();

    ui.render({ phase: 'tutorial', phaseProgress: 0, score: 0, paused: false });
    expect(document.body.textContent).toContain('试凿一下');
    expect(document.querySelector('#progress')?.getAttribute('aria-valuenow')).toBe('0');
    expect(document.body.textContent).toContain('锤子·粗錾');
    expect(document.body.textContent).toContain('换个角度');
  });

  it('renders three facts and a screenshot-friendly result card', () => {
    const ui = new UIController(document.querySelector('#interface')!, {});

    ui.render({ phase: 'result', phaseProgress: 0, score: 88, paused: false });

    expect(document.querySelectorAll('.culture-card')).toHaveLength(3);
    expect(document.querySelector('.result-card')?.getAttribute('aria-label')).toBe('可截图保存的雕刻成果卡');
    expect(document.body.textContent).toContain('匠心值');
    expect(document.body.textContent).toContain('再雕一次');
    expect(document.body.textContent).toContain('了解曲阳石雕');
    expect(document.body.textContent).toContain('资料来源');
  });
});
