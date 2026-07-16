import { describe, expect, it } from 'vitest';

import { clearProgress, loadProgress, saveProgress } from '../../src/core/persistence';

const KEY = 'yizaocengshi.progress.v1';

function createStorage() {
  const values = new Map<string, string>();
  return {
    values,
    adapter: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
  };
}

describe('persistence', () => {
  it('round-trips a valid snapshot and resumes it unpaused', () => {
    const { adapter } = createStorage();
    const snapshot = { phase: 'shaping' as const, phaseProgress: 0.4, score: 25, paused: true };

    saveProgress(snapshot, adapter);

    expect(loadProgress(adapter)).toEqual({ ...snapshot, paused: false });
  });

  it('rejects malformed JSON and invalid snapshots', () => {
    const { values, adapter } = createStorage();
    values.set(KEY, '{bad');
    expect(loadProgress(adapter)).toBeNull();

    values.set(KEY, JSON.stringify({ phase: 'unknown', phaseProgress: 0.4, score: 25 }));
    expect(loadProgress(adapter)).toBeNull();

    values.set(KEY, JSON.stringify({ phase: 'shaping', phaseProgress: '0.4', score: 25 }));
    expect(loadProgress(adapter)).toBeNull();

    values.set(KEY, JSON.stringify({ phase: 'shaping', phaseProgress: 0.4, score: '25' }));
    expect(loadProgress(adapter)).toBeNull();
  });

  it('clears saved progress', () => {
    const { values, adapter } = createStorage();
    values.set(KEY, '{}');

    clearProgress(adapter);

    expect(values.has(KEY)).toBe(false);
  });

  it('continues safely when storage operations fail', () => {
    const failure = new Error('storage unavailable');
    const adapter = {
      getItem: (_key: string): string | null => { throw failure; },
      setItem: (_key: string, _value: string): void => { throw failure; },
      removeItem: (_key: string): void => { throw failure; },
    };
    const snapshot = { phase: 'roughing' as const, phaseProgress: 0.2, score: 10, paused: false };

    expect(() => saveProgress(snapshot, adapter)).not.toThrow();
    expect(loadProgress(adapter)).toBeNull();
    expect(() => clearProgress(adapter)).not.toThrow();
  });
});
