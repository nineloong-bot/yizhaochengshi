import type { GamePhase } from '../core/game-state';

export const LION_REGIONS = [
  'lion_head',
  'lion_chest',
  'lion_paws',
  'lion_mane',
  'lion_face',
] as const;

export const ROUGH_GROUPS = Array.from(
  { length: 12 },
  (_, index) => `rough_${String(index + 1).padStart(2, '0')}`,
);

export type LionRegion = (typeof LION_REGIONS)[number];

export interface SculptureAdapter {
  setVisible(name: string, visible: boolean): void;
  setMaterialMix(name: LionRegion, mix: number): void;
  reset(): void;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function revealSequence(
  adapter: SculptureAdapter,
  regions: readonly LionRegion[],
  progress: number,
): void {
  const scaled = clamp01(progress) * regions.length;
  regions.forEach((region, index) => adapter.setMaterialMix(region, clamp01(scaled - index)));
}

export class SculptureSystem {
  polish = 0;

  constructor(private readonly adapter: SculptureAdapter) {}

  revealRegion(region: LionRegion, amount: number): void {
    this.adapter.setMaterialMix(region, clamp01(amount));
  }

  setPolish(amount: number): void {
    this.polish = clamp01(amount);
    LION_REGIONS.forEach((region) => this.adapter.setMaterialMix(region, this.polish));
  }

  setPhase(phase: GamePhase, progress = 0): void {
    const amount = clamp01(progress);

    if (phase === 'roughing') {
      const hiddenCount = Math.floor(amount * ROUGH_GROUPS.length);
      // Rough pieces are hidden as the player breaks them away.
      ROUGH_GROUPS.forEach((name, index) => this.adapter.setVisible(name, index >= hiddenCount));
      return;
    }

    if (phase === 'shaping') revealSequence(this.adapter, ['lion_head', 'lion_chest', 'lion_paws'], amount);
    if (phase === 'detailing') revealSequence(this.adapter, ['lion_mane', 'lion_face'], amount);
    if (phase === 'polishing') this.setPolish(amount);
    if (phase === 'finishing' || phase === 'result') {
      LION_REGIONS.forEach((region) => this.revealRegion(region, 1));
      this.setPolish(1);
    }
  }

  reset(): void {
    this.polish = 0;
    this.adapter.reset();
  }
}
