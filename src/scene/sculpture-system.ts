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
  setLicensedReveal?(reveal: number, polish: number, finish: number): void;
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

    const roughProgress = phase === 'roughing' ? amount : (
      ['shaping', 'detailing', 'polishing', 'finishing', 'result'].includes(phase) ? 1 : 0
    );
    const hiddenCount = phase === 'roughing'
      ? Math.floor(roughProgress * ROUGH_GROUPS.length)
      : Math.ceil(roughProgress * ROUGH_GROUPS.length);
    ROUGH_GROUPS.forEach((name, index) => this.adapter.setVisible(name, index >= hiddenCount));

    const shapingProgress = phase === 'shaping' ? amount : (
      ['detailing', 'polishing', 'finishing', 'result'].includes(phase) ? 1 : 0
    );
    revealSequence(this.adapter, ['lion_head', 'lion_chest', 'lion_paws'], shapingProgress);

    const detailingProgress = phase === 'detailing' ? amount : (
      ['polishing', 'finishing', 'result'].includes(phase) ? 1 : 0
    );
    revealSequence(this.adapter, ['lion_mane', 'lion_face'], detailingProgress);

    const reveal = phase === 'roughing' ? amount * 0.25
      : phase === 'shaping' ? 0.25 + amount * 0.25
        : phase === 'detailing' ? 0.5 + amount * 0.5
          : ['polishing', 'finishing', 'result'].includes(phase) ? 1 : 0;
    const polish = phase === 'polishing' ? amount
      : ['finishing', 'result'].includes(phase) ? 1 : 0;
    const finish = phase === 'finishing' ? amount : phase === 'result' ? 1 : 0;
    this.polish = polish;
    this.adapter.setLicensedReveal?.(reveal, polish, finish);

    // Region proxies stay as raycast guides. Their material reveal is cumulative,
    // while final polish is applied only to the licensed scan above.
  }

  reset(): void {
    this.polish = 0;
    this.adapter.reset();
  }
}
