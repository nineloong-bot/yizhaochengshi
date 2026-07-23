export type GamePhase =
  | 'intro' | 'tutorial' | 'roughing' | 'shaping'
  | 'detailing' | 'polishing' | 'finishing' | 'result';

export interface GameSnapshot {
  phase: GamePhase;
  phaseProgress: number;
  sectionProgress: [number, number, number];
  score: number;
  paused: boolean;
  intermission: GamePhase | null;
}

export type GameEvent =
  | { type: 'START' }
  | { type: 'SET_PROGRESS'; value: number }
  | { type: 'SET_SECTION_PROGRESS'; section: number; value: number }
  | { type: 'COMPLETE_PHASE' }
  | { type: 'ADVANCE_INTERMISSION' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'RESET' };

const next: Record<GamePhase, GamePhase> = {
  intro: 'tutorial', tutorial: 'roughing', roughing: 'shaping',
  shaping: 'detailing', detailing: 'polishing', polishing: 'finishing',
  finishing: 'result', result: 'result',
};

export const createInitialSnapshot = (): GameSnapshot => ({
  phase: 'intro', phaseProgress: 0, sectionProgress: [0, 0, 0], score: 0, paused: false, intermission: null,
});

export function transition(state: GameSnapshot, event: GameEvent): GameSnapshot {
  if (event.type === 'RESET') return createInitialSnapshot();
  if (event.type === 'PAUSE') return { ...state, paused: true };
  if (event.type === 'RESUME') return { ...state, paused: false };
  if (state.paused) return state;
  if (event.type === 'START' && state.phase === 'intro') return { ...state, phase: 'tutorial', intermission: null };
  if (event.type === 'SET_PROGRESS') {
    return { ...state, phaseProgress: Math.min(1, Math.max(0, event.value)) };
  }
  if (event.type === 'SET_SECTION_PROGRESS') {
    const sp = [...state.sectionProgress] as [number, number, number];
    sp[event.section] = Math.min(1, Math.max(0, event.value));
    return { ...state, sectionProgress: sp, phaseProgress: (sp[0] + sp[1] + sp[2]) / 3 };
  }
  if (event.type === 'COMPLETE_PHASE') {
    return { ...state, phaseProgress: 1, sectionProgress: [1, 1, 1], intermission: state.phase };
  }
  if (event.type === 'ADVANCE_INTERMISSION') {
    if (!state.intermission) return state;
    return { ...state, phase: next[state.phase], phaseProgress: 0, sectionProgress: [0, 0, 0], intermission: null };
  }
  return state;
}
