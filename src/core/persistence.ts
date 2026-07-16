import type { GameSnapshot } from './game-state';

const KEY = 'yizaocengshi.progress.v1';
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const phases = new Set([
  'intro',
  'tutorial',
  'roughing',
  'shaping',
  'detailing',
  'polishing',
  'finishing',
  'result',
]);

export function saveProgress(value: GameSnapshot, storage?: StorageLike): void {
  try {
    (storage ?? localStorage).setItem(KEY, JSON.stringify(value));
  } catch {
    // The game remains playable when browser storage is unavailable.
  }
}

export function loadProgress(storage?: StorageLike): GameSnapshot | null {
  try {
    const raw = (storage ?? localStorage).getItem(KEY);
    if (!raw) return null;

    const value = JSON.parse(raw) as GameSnapshot;
    if (
      !phases.has(value.phase)
      || !Number.isFinite(value.phaseProgress)
      || value.phaseProgress < 0
      || value.phaseProgress > 1
      || !Number.isFinite(value.score)
    ) {
      return null;
    }

    return { ...value, paused: false };
  } catch {
    return null;
  }
}

export function clearProgress(storage?: StorageLike): void {
  try {
    (storage ?? localStorage).removeItem(KEY);
  } catch {
    // Clearing progress is best-effort when browser storage is unavailable.
  }
}
