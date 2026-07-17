import { describe, expect, it } from 'vitest';

import { GestureInterpreter } from '../../src/input/gesture-interpreter';

describe('GestureInterpreter', () => {
  it('cancels carving as soon as a second pointer appears', () => {
    const gestures = new GestureInterpreter();

    expect(gestures.down(1, 100, 100, true).type).toBe('carve-start');
    expect(gestures.down(2, 200, 100, true).type).toBe('camera-start');
    expect(gestures.move([
      { id: 1, x: 90, y: 100 },
      { id: 2, x: 210, y: 100 },
    ]).type).toBe('pinch');
  });

  it('does not resume the interrupted carve while either camera pointer remains', () => {
    const gestures = new GestureInterpreter();

    gestures.down(1, 100, 100, true);
    gestures.down(2, 200, 100, true);
    expect(gestures.up(2).type).toBe('idle');
    expect(gestures.move([{ id: 1, x: 110, y: 100 }]).type).toBe('idle');

    gestures.up(1);
    expect(gestures.down(3, 120, 100, true).type).toBe('carve-start');
  });

  it('rotates only when a single pointer starts outside the sculpture', () => {
    const gestures = new GestureInterpreter();

    expect(gestures.down(1, 10, 10, false).type).toBe('rotate-start');
    expect(gestures.move([{ id: 1, x: 20, y: 15 }])).toMatchObject({
      type: 'rotate',
      deltaX: 10,
      deltaY: 5,
    });
  });

  it('emits pan when two pointers translate without changing their distance', () => {
    const gestures = new GestureInterpreter();

    gestures.down(1, 100, 100, false);
    gestures.down(2, 200, 100, false);

    expect(gestures.move([
      { id: 1, x: 110, y: 115 },
      { id: 2, x: 210, y: 115 },
    ])).toMatchObject({ type: 'pan', deltaX: 10, deltaY: 15 });
  });

  it('recognizes a nearby second tap inside the double-tap window', () => {
    const gestures = new GestureInterpreter();

    gestures.down(1, 50, 50, false, 1_000);
    gestures.up(1, 1_020);
    expect(gestures.down(2, 54, 53, false, 1_180).type).toBe('double-tap');
  });
});
