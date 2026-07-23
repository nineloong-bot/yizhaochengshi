import { describe, expect, it } from 'vitest';

import { GestureInterpreter } from '../../src/input/gesture-interpreter';

describe('GestureInterpreter', () => {
  it('cancels carving as soon as a second pointer appears', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('carve');

    expect(gestures.down(1, 100, 100).type).toBe('carve-start');
    expect(gestures.down(2, 200, 100).type).toBe('camera-start');
    expect(gestures.move([
      { id: 1, x: 90, y: 100 },
      { id: 2, x: 210, y: 100 },
    ]).type).toBe('pinch');
  });

  it('does not resume the interrupted carve while either camera pointer remains', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('carve');

    gestures.down(1, 100, 100);
    gestures.down(2, 200, 100);
    expect(gestures.up(2).type).toBe('idle');
    expect(gestures.move([{ id: 1, x: 110, y: 100 }]).type).toBe('idle');

    gestures.up(1);
    expect(gestures.down(3, 120, 100).type).toBe('carve-start');
  });

  it('rotates only in rotate mode', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    expect(gestures.down(1, 10, 10).type).toBe('rotate-start');
    expect(gestures.move([{ id: 1, x: 20, y: 15 }])).toMatchObject({
      type: 'rotate',
      deltaX: 10,
      deltaY: 5,
    });
  });

  it('carves only in carve mode', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('carve');

    expect(gestures.down(1, 10, 10).type).toBe('carve-start');
  });

  it('emits pan when two pointers translate without changing their distance', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    gestures.down(1, 100, 100);
    gestures.down(2, 200, 100);

    expect(gestures.move([
      { id: 1, x: 110, y: 115 },
      { id: 2, x: 210, y: 115 },
    ])).toMatchObject({ type: 'pan', deltaX: 10, deltaY: 15 });
  });

  it('coalesces sequential pointer moves into a two-finger pan', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    gestures.down(1, 100, 100);
    gestures.down(2, 200, 100);

    expect(gestures.handlePointerMove({
      pointerId: 1,
      clientX: 110,
      clientY: 115,
    } as PointerEvent).type).toBe('idle');
    expect(gestures.handlePointerMove({
      pointerId: 2,
      clientX: 210,
      clientY: 115,
    } as PointerEvent)).toMatchObject({ type: 'pan', deltaX: 10, deltaY: 15 });
  });

  it('still recognizes a true pinch from sequential pointer moves', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    gestures.down(1, 100, 100);
    gestures.down(2, 200, 100);
    expect(gestures.move([{ id: 1, x: 90, y: 100 }]).type).toBe('idle');
    expect(gestures.move([{ id: 2, x: 210, y: 100 }])).toMatchObject({
      type: 'pinch',
      scale: 1.2,
    });
  });

  it('cleans up a cancelled pointer so a new gesture can start', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('carve');

    gestures.down(1, 100, 100);
    expect(gestures.handlePointerCancel({
      pointerId: 1,
      timeStamp: 1_100,
    } as PointerEvent).type).toBe('carve-end');

    gestures.setInteractionMode('rotate');
    expect(gestures.down(2, 10, 10).type).toBe('rotate-start');
  });

  it('cleans up pointers after capture is lost', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    gestures.down(1, 100, 100);
    gestures.down(2, 200, 100);
    gestures.handleLostPointerCapture({ pointerId: 2, timeStamp: 1_100 } as PointerEvent);
    gestures.handleLostPointerCapture({ pointerId: 1, timeStamp: 1_101 } as PointerEvent);

    expect(gestures.down(3, 20, 20).type).toBe('rotate-start');
  });

  it('recognizes a nearby second tap inside the double-tap window', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('rotate');

    gestures.down(1, 50, 50, 1_000);
    gestures.up(1, 1_020);
    expect(gestures.down(2, 54, 53, 1_180).type).toBe('double-tap');
  });

  it('defaults to carve mode', () => {
    const gestures = new GestureInterpreter();
    expect(gestures.down(1, 100, 100).type).toBe('carve-start');
  });

  it('switches mode mid-session', () => {
    const gestures = new GestureInterpreter();
    gestures.setInteractionMode('carve');
    gestures.down(1, 100, 100, 1_000);
    gestures.up(1, 1_020);

    gestures.setInteractionMode('rotate');
    expect(gestures.down(2, 100, 100, 2_000).type).toBe('rotate-start');
  });
});
