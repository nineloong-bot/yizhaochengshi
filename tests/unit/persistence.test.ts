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
    const snapshot = { phase: 'shaping' as const, phaseProgress: 0.4, sectionProgress: [0.4, 0.4, 0.4] as [number, number, number], score: 25, paused: true, intermission: null };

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
    const snapshot = { phase: 'roughing' as const, phaseProgress: 0.2, sectionProgress: [0.2, 0.2, 0.2] as [number, number, number], score: 10, paused: false, intermission: null };

    expect(() => saveProgress(snapshot, adapter)).not.toThrow();
    expect(loadProgress(adapter)).toBeNull();
    expect(() => clearProgress(adapter)).not.toThrow();
  });

  it('continues safely when the global localStorage API is unavailable', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Reflect.deleteProperty(globalThis, 'localStorage');

    try {
      const snapshot = { phase: 'roughing' as const, phaseProgress: 0.2, sectionProgress: [0.2, 0.2, 0.2] as [number, number, number], score: 10, paused: false, intermission: null };
      expect(() => saveProgress(snapshot)).not.toThrow();
      expect(loadProgress()).toBeNull();
      expect(() => clearProgress()).not.toThrow();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      }
    }
  });

  it('continues safely when reading the global localStorage API throws', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('localStorage blocked'); },
    });

    try {
      const snapshot = { phase: 'roughing' as const, phaseProgress: 0.2, sectionProgress: [0.2, 0.2, 0.2] as [number, number, number], score: 10, paused: false, intermission: null };
      expect(() => saveProgress(snapshot)).not.toThrow();
      expect(loadProgress()).toBeNull();
      expect(() => clearProgress()).not.toThrow();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'localStorage');
      }
    }
  });

  it('rejects non-finite and out-of-range numeric state', () => {
    const { values, adapter } = createStorage();
    const invalidSnapshots = [
      '{"phase":"shaping","phaseProgress":1e400,"score":25}',
      '{"phase":"shaping","phaseProgress":-0.1,"score":25}',
      '{"phase":"shaping","phaseProgress":1.1,"score":25}',
      '{"phase":"shaping","phaseProgress":0.4,"score":1e400}',
    ];

    for (const raw of invalidSnapshots) {
      values.set(KEY, raw);
      expect(loadProgress(adapter)).toBeNull();
    }
  });
});
