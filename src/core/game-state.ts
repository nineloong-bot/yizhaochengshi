export type GamePhase =
  | 'intro' | 'tutorial' | 'roughing' | 'shaping'
  | 'detailing' | 'polishing' | 'finishing' | 'result';

export interface GameSnapshot {
  phase: GamePhase;
  phaseProgress: number;
  score: number;
  paused: boolean;
}

export type GameEvent =
  | { type: 'START' }
  | { type: 'SET_PROGRESS'; value: number }
  | { type: 'COMPLETE_PHASE' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'RESET' };

const next: Record<GamePhase, GamePhase> = {
  intro: 'tutorial', tutorial: 'roughing', roughing: 'shaping',
  shaping: 'detailing', detailing: 'polishing', polishing: 'finishing',
  finishing: 'result', result: 'result',
};

export const createInitialSnapshot = (): GameSnapshot => ({
  phase: 'intro', phaseProgress: 0, score: 0, paused: false,
});

export function transition(state: GameSnapshot, event: GameEvent): GameSnapshot {
  if (event.type === 'RESET') return createInitialSnapshot();
  if (event.type === 'PAUSE') return { ...state, paused: true };
  if (event.type === 'RESUME') return { ...state, paused: false };
  if (state.paused) return state;
  if (event.type === 'START' && state.phase === 'intro') return { ...state, phase: 'tutorial' };
  if (event.type === 'SET_PROGRESS') {
    return { ...state, phaseProgress: Math.min(1, Math.max(0, event.value)) };
  }
  if (event.type === 'COMPLETE_PHASE') {
    return { ...state, phase: next[state.phase], phaseProgress: 0 };
  }
  return state;
}
