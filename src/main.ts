import './styles.css';
import { AssetLoadError, SceneManager } from './scene/scene-manager';

const controls = document.querySelector<HTMLDivElement>('#controls');
const sceneContainer = document.querySelector<HTMLDivElement>('#scene');
const progress = document.querySelector<HTMLDivElement>('#progress');
const fallbackStatus = document.querySelector<HTMLDivElement>('#fallback-status');

if (!controls || !sceneContainer || !progress || !fallbackStatus) throw new Error('Missing application container');

const scene = new SceneManager('medium', (value) => {
  progress.textContent = `石狮加载 ${Math.round(value * 100)}%`;
});

scene.mount(sceneContainer).then(() => {
  progress.textContent = '';
}).catch((error: unknown) => {
  fallbackStatus.textContent = error instanceof AssetLoadError
    ? '石狮模型暂时无法加载，请稍后重试。'
    : '当前浏览器无法启动 3D 展示。';
  fallbackStatus.style.display = 'grid';
});

const startButton = document.createElement('button');
startButton.type = 'button';
startButton.textContent = '石中藏形，等你唤醒';
startButton.addEventListener('click', () => {
  scene.sculpture.setPhase('roughing', 0.25);
});
controls.append(startButton);
