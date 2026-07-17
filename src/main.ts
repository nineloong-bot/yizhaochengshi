import './styles.css';

import { App } from './app';
import { AudioSystem } from './audio/audio-system';
import { clearProgress, loadProgress, saveProgress } from './core/persistence';
import { GestureInterpreter } from './input/gesture-interpreter';
import { QualityController, chooseInitialQuality } from './performance/quality-controller';
import { AssetLoadError, SceneManager } from './scene/scene-manager';
import type { LionRegion } from './scene/sculpture-system';
import { UIController } from './ui/ui-controller';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

async function renderFallback(appRoot: HTMLElement): Promise<void> {
  try {
    const response = await fetch('/fallback.html');
    const html = await response.text();
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const fallback = parsed.querySelector('main');
    fallback?.classList.add('fallback-content');
    appRoot.replaceChildren(fallback ?? document.createTextNode('当前设备无法启动 3D 雕刻体验。'));
  } catch {
    appRoot.innerHTML = '<section class="recovery"><h1>当前设备不支持 3D 雕刻</h1><a class="text-link" href="/fallback.html">阅读曲阳石雕介绍</a></section>';
  }
}

const appRoot = document.querySelector<HTMLElement>('#app');
const sceneContainer = document.querySelector<HTMLElement>('#scene');
const interfaceRoot = document.querySelector<HTMLElement>('#interface');

if (!appRoot || !sceneContainer || !interfaceRoot) throw new Error('Missing application container');

if (!supportsWebGL()) {
  void renderFallback(appRoot);
} else {
  let app: App;
  let scene: SceneManager;
  const audio = new AudioSystem();
  const initialQuality = chooseInitialQuality();
  const quality = new QualityController(initialQuality, 45);
  const ui = new UIController(interfaceRoot, {
    onStart: () => app.start(),
    onReset: () => app.reset(),
    onChangeAngle: () => app.changeAngle(),
    onMutedChange: (muted) => app.setMuted(muted),
    onVibrationChange: (enabled) => app.setVibrationEnabled(enabled),
  }, { muted: audio.isMuted, vibrationEnabled: audio.isVibrationEnabled });
  scene = new SceneManager(initialQuality, (progress) => ui.setLoading(progress));
  app = new App({
    scene,
    ui,
    audio,
    quality,
    persistence: { save: saveProgress, load: loadProgress, clear: clearProgress },
  });

  const gestures = new GestureInterpreter();
  const phaseRegions: Partial<Record<string, LionRegion>> = {
    tutorial: 'lion_head', roughing: 'lion_chest', shaping: 'lion_paws',
    detailing: 'lion_mane', polishing: 'lion_face', finishing: 'lion_head',
  };
  const currentRegion = (): LionRegion => phaseRegions[app.state.phase] ?? 'lion_head';

  sceneContainer.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    void audio.unlock();
    const hitsSculpture = Boolean(scene.raycast(event.clientX, event.clientY, currentRegion()));
    app.handleGesture(gestures.handlePointerDown(event, hitsSculpture));
  });
  sceneContainer.addEventListener('pointermove', (event) => {
    event.preventDefault();
    app.handleGesture(gestures.handlePointerMove(event));
  });
  sceneContainer.addEventListener('pointerup', (event) => app.handleGesture(gestures.handlePointerUp(event)));
  sceneContainer.addEventListener('pointercancel', (event) => app.handleGesture(gestures.handlePointerCancel(event)));
  sceneContainer.addEventListener('lostpointercapture', (event) => app.handleGesture(gestures.handleLostPointerCapture(event)));

  const handleVisibility = (): void => {
    if (document.hidden) app.pause();
    else app.resume();
  };
  document.addEventListener('visibilitychange', handleVisibility);

  let qualityFrame = 0;
  let previousTime = performance.now();
  const sampleQuality = (time: number): void => {
    const elapsed = time - previousTime;
    previousTime = time;
    if (elapsed > 0 && !document.hidden) app.samplePerformance(1000 / elapsed);
    qualityFrame = requestAnimationFrame(sampleQuality);
  };
  qualityFrame = requestAnimationFrame(sampleQuality);

  scene.mount(sceneContainer)
    .then(() => app.refresh())
    .catch((error: unknown) => {
      if (error instanceof AssetLoadError) ui.showLoadError();
      else void renderFallback(appRoot);
    });

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(qualityFrame);
    document.removeEventListener('visibilitychange', handleVisibility);
    app.destroy();
  }, { once: true });
}
