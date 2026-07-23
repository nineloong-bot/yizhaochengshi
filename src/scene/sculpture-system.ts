import type { GamePhase } from '../core/game-state';

export const LION_REGIONS = [
  'lion_head',
  'lion_chest',
  'lion_paws',
  'lion_mane',
  'lion_face',
] as const;

export type LionRegion = (typeof LION_REGIONS)[number];

export interface SculptureAdapter {
  applyLayerState(state: SculptureLayerState): void;
  reset(): void;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export interface SculptureLayerState {
  blankRetention: [number, number, number];
  embryoVisibility: [number, number, number];
  coarseReveal: [number, number, number];
  fineReveal: [number, number, number];
  coarseBlockiness: number;
  coarseRevealMode: 'y' | 'distance';
  polish: number;
  finish: number;
  guideSections: [boolean, boolean, boolean];
}

const ZERO_SECTIONS = (): [number, number, number] => [0, 0, 0];
const FULL_SECTIONS = (): [number, number, number] => [1, 1, 1];

export function layerStateForPhase(
  phase: GamePhase,
  progress = 0,
  sectionProgress: [number, number, number] = [0, 0, 0],
): SculptureLayerState {
  const sections = sectionProgress.map(clamp01) as [number, number, number];
  const incomplete = sections.map((value) => value < 1) as [boolean, boolean, boolean];
  const inverse = sections.map((value) => 1 - value) as [number, number, number];

  if (phase === 'intro' || phase === 'tutorial') {
    return {
      blankRetention: FULL_SECTIONS(),
      embryoVisibility: FULL_SECTIONS(),
      coarseReveal: ZERO_SECTIONS(),
      fineReveal: ZERO_SECTIONS(),
      coarseBlockiness: 1,
      coarseRevealMode: 'y',
      polish: 0,
      finish: 0,
      guideSections: phase === 'tutorial' ? [true, false, false] : [false, false, false],
    };
  }
  if (phase === 'roughing') {
    return {
      blankRetention: inverse,
      embryoVisibility: FULL_SECTIONS(),
      coarseReveal: ZERO_SECTIONS(),
      fineReveal: ZERO_SECTIONS(),
      coarseBlockiness: 1,
      coarseRevealMode: 'distance',
      polish: 0,
      finish: 0,
      guideSections: incomplete,
    };
  }
  if (phase === 'shaping') {
    return {
      blankRetention: ZERO_SECTIONS(),
      embryoVisibility: inverse,
      coarseReveal: FULL_SECTIONS(),
      fineReveal: ZERO_SECTIONS(),
      coarseBlockiness: 1,
      coarseRevealMode: 'y',
      polish: 0,
      finish: 0,
      guideSections: incomplete,
    };
  }
  if (phase === 'detailing') {
    return {
      blankRetention: ZERO_SECTIONS(),
      embryoVisibility: ZERO_SECTIONS(),
      coarseReveal: inverse,
      fineReveal: sections,
      coarseBlockiness: 1,
      coarseRevealMode: 'y',
      polish: 0,
      finish: 0,
      guideSections: incomplete,
    };
  }

  const fineVisible = ['polishing', 'finishing', 'result'].includes(phase)
    ? FULL_SECTIONS()
    : ZERO_SECTIONS();
  return {
    blankRetention: ZERO_SECTIONS(),
    embryoVisibility: ZERO_SECTIONS(),
    coarseReveal: ZERO_SECTIONS(),
    fineReveal: fineVisible,
    coarseBlockiness: 1,
    coarseRevealMode: 'y',
    polish: phase === 'polishing' ? clamp01(progress) : ['finishing', 'result'].includes(phase) ? 1 : 0,
    finish: phase === 'finishing' ? clamp01(progress) : phase === 'result' ? 1 : 0,
    guideSections: [false, false, false],
  };
}

export class SculptureSystem {
  polish = 0;

  constructor(private readonly adapter: SculptureAdapter) {}

  setPhase(phase: GamePhase, progress = 0, sectionProgress: [number, number, number] = [0, 0, 0]): void {
    const state = layerStateForPhase(phase, progress, sectionProgress);
    this.polish = state.polish;
    this.adapter.applyLayerState(state);
  }

  reset(): void {
    this.polish = 0;
    this.adapter.reset();
  }
}
