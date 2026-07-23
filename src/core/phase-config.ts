import type { LionRegion } from '../scene/sculpture-system';
import type { GamePhase } from './game-state';

export type CarvingGamePhase = Exclude<GamePhase, 'intro' | 'result'>;

export interface CarvingPhaseConfig {
  regions: LionRegion[];
  sectionMode: 'single' | 'three';
  threshold: number;
  toolLabel: string;
  toolKind: 'chisel' | 'stone';
  audio: 'hit' | 'scrape';
}

const ALL_REGIONS: LionRegion[] = ['lion_head', 'lion_mane', 'lion_chest', 'lion_face', 'lion_paws'];

export const CARVING_PHASE_CONFIG: Record<CarvingGamePhase, CarvingPhaseConfig> = {
  tutorial: {
    regions: ['lion_head', 'lion_mane'], sectionMode: 'single', threshold: 0.25,
    toolLabel: '锤子·粗錾', toolKind: 'chisel', audio: 'hit',
  },
  roughing: {
    regions: [...ALL_REGIONS], sectionMode: 'three', threshold: 0.7,
    toolLabel: '锤子·粗錾', toolKind: 'chisel', audio: 'hit',
  },
  shaping: {
    regions: [...ALL_REGIONS], sectionMode: 'three', threshold: 0.7,
    toolLabel: '锤子·平錾', toolKind: 'chisel', audio: 'hit',
  },
  detailing: {
    regions: [...ALL_REGIONS], sectionMode: 'three', threshold: 0.7,
    toolLabel: '锤子·细錾', toolKind: 'chisel', audio: 'hit',
  },
  polishing: {
    regions: ['lion_face'], sectionMode: 'single', threshold: 0.7,
    toolLabel: '磨石', toolKind: 'stone', audio: 'scrape',
  },
  finishing: {
    regions: ['lion_head'], sectionMode: 'single', threshold: 0.7,
    toolLabel: '磨石·打亮', toolKind: 'stone', audio: 'scrape',
  },
};

export function phaseConfig(phase: GamePhase): CarvingPhaseConfig | undefined {
  if (phase === 'intro' || phase === 'result') return undefined;
  return CARVING_PHASE_CONFIG[phase];
}
