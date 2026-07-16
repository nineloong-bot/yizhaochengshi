import './styles.css';

const controls = document.querySelector<HTMLDivElement>('#controls');

if (!controls) throw new Error('Missing controls container');

const startButton = document.createElement('button');
startButton.type = 'button';
startButton.textContent = '石中藏形，等你唤醒';
controls.append(startButton);
