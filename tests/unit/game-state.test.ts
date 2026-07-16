import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, transition } from '../../src/core/game-state';

describe('game state', () => {
  it('moves through the five guided carving phases in order', () => {
    let state = createInitialSnapshot();
    state = transition(state, { type: 'START' });
    expect(state.phase).toBe('tutorial');
    for (const phase of ['roughing', 'shaping', 'detailing', 'polishing', 'finishing', 'result'] as const) {
      state = transition(state, { type: 'COMPLETE_PHASE' });
      expect(state.phase).toBe(phase);
    }
  });

  it('ignores phase completion while paused', () => {
    const state = transition(transition(createInitialSnapshot(), { type: 'START' }), { type: 'PAUSE' });
    expect(transition(state, { type: 'COMPLETE_PHASE' }).phase).toBe('tutorial');
  });
});
