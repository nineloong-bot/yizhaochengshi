export interface PointerSample {
  id: number;
  x: number;
  y: number;
}

export type GestureEvent =
  | { type: 'idle' }
  | { type: 'carve-start'; id: number; x: number; y: number }
  | { type: 'carve-move'; id: number; x: number; y: number }
  | { type: 'carve-end'; id: number }
  | { type: 'rotate-start'; id: number; x: number; y: number }
  | { type: 'rotate'; deltaX: number; deltaY: number }
  | { type: 'camera-start' }
  | { type: 'pinch'; scale: number; centerX: number; centerY: number }
  | { type: 'pan'; deltaX: number; deltaY: number }
  | { type: 'double-tap'; x: number; y: number };

const IDLE: GestureEvent = { type: 'idle' };
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 24;
const PINCH_DISTANCE_THRESHOLD = 4;

type GestureMode = 'idle' | 'carve' | 'rotate' | 'camera' | 'suppressed';

interface TrackedPointer extends PointerSample {
  downAt: number;
  downX: number;
  downY: number;
}

interface TapRecord {
  time: number;
  x: number;
  y: number;
}

interface CameraSnapshot {
  centerX: number;
  centerY: number;
  distance: number;
}

function cameraSnapshot(pointers: readonly PointerSample[]): CameraSnapshot {
  const [first, second] = pointers;
  return {
    centerX: (first.x + second.x) / 2,
    centerY: (first.y + second.y) / 2,
    distance: Math.hypot(second.x - first.x, second.y - first.y),
  };
}

export type InteractionMode = 'carve' | 'rotate';

export class GestureInterpreter {
  private readonly pointers = new Map<number, TrackedPointer>();
  private mode: GestureMode = 'idle';
  private interactionMode: InteractionMode = 'carve';
  private previousCamera?: CameraSnapshot;
  private readonly pendingCameraPointers = new Set<number>();
  private lastTap?: TapRecord;

  setInteractionMode(mode: InteractionMode): void {
    this.interactionMode = mode;
  }

  down(id: number, x: number, y: number, time = performance.now()): GestureEvent {
    if (this.pointers.has(id)) return IDLE;

    if (this.pointers.size === 0) {
      this.mode = 'idle';
      const lastTap = this.lastTap;
      this.pointers.set(id, { id, x, y, downAt: time, downX: x, downY: y });
      if (lastTap
        && time - lastTap.time <= DOUBLE_TAP_MS
        && Math.hypot(x - lastTap.x, y - lastTap.y) <= DOUBLE_TAP_DISTANCE) {
        this.lastTap = undefined;
        this.mode = 'suppressed';
        return { type: 'double-tap', x, y };
      }
      const shouldCarve = this.interactionMode === 'carve';
      this.mode = shouldCarve ? 'carve' : 'rotate';
      return shouldCarve
        ? { type: 'carve-start', id, x, y }
        : { type: 'rotate-start', id, x, y };
    }

    this.pointers.set(id, { id, x, y, downAt: time, downX: x, downY: y });
    if (this.pointers.size === 2) {
      this.mode = 'camera';
      this.previousCamera = cameraSnapshot([...this.pointers.values()]);
      this.pendingCameraPointers.clear();
      return { type: 'camera-start' };
    }
    return IDLE;
  }

  move(pointers: readonly PointerSample[]): GestureEvent {
    const repeatedCameraPointer = pointers.some(({ id }) => this.pendingCameraPointers.has(id));
    pointers.forEach((pointer) => {
      const tracked = this.pointers.get(pointer.id);
      if (tracked) Object.assign(tracked, pointer);
    });

    if (this.mode === 'camera' && this.pointers.size >= 2) {
      const cameraPointers = [...this.pointers.values()].slice(0, 2);
      const cameraIds = new Set(cameraPointers.map(({ id }) => id));
      pointers.forEach(({ id }) => {
        if (cameraIds.has(id)) this.pendingCameraPointers.add(id);
      });
      if (this.pendingCameraPointers.size < 2 && !repeatedCameraPointer) return IDLE;

      const current = cameraSnapshot(cameraPointers);
      const previous = this.previousCamera ?? current;
      const scale = previous.distance > 0 ? current.distance / previous.distance : 1;
      const deltaX = current.centerX - previous.centerX;
      const deltaY = current.centerY - previous.centerY;
      this.previousCamera = current;
      this.pendingCameraPointers.clear();
      if (Math.abs(current.distance - previous.distance) >= PINCH_DISTANCE_THRESHOLD) {
        return {
          type: 'pinch',
          scale,
          centerX: current.centerX,
          centerY: current.centerY,
        };
      }
      return { type: 'pan', deltaX, deltaY };
    }

    if (this.pointers.size !== 1) return IDLE;
    const [pointer] = this.pointers.values();
    const supplied = pointers.find(({ id }) => id === pointer.id);
    if (!supplied) return IDLE;
    const previousX = pointer.x;
    const previousY = pointer.y;
    // Object.assign above made current and previous equal, so recover the delta from
    // the last emitted position stored separately on the tracked pointer.
    const lastX = Number((pointer as TrackedPointer & { lastX?: number }).lastX ?? pointer.downX);
    const lastY = Number((pointer as TrackedPointer & { lastY?: number }).lastY ?? pointer.downY);
    (pointer as TrackedPointer & { lastX?: number }).lastX = previousX;
    (pointer as TrackedPointer & { lastY?: number }).lastY = previousY;
    if (this.mode === 'carve') return { type: 'carve-move', id: pointer.id, x: pointer.x, y: pointer.y };
    if (this.mode === 'rotate') return { type: 'rotate', deltaX: pointer.x - lastX, deltaY: pointer.y - lastY };
    return IDLE;
  }

  up(id: number, time = performance.now()): GestureEvent {
    return this.finishPointer(id, time, true);
  }

  private finishPointer(id: number, time: number, recordTap: boolean): GestureEvent {
    const pointer = this.pointers.get(id);
    if (!pointer) return IDLE;
    const wasCarving = this.mode === 'carve' && this.pointers.size === 1;
    if (recordTap
      && this.pointers.size === 1
      && (this.mode === 'carve' || this.mode === 'rotate')
      && time - pointer.downAt <= DOUBLE_TAP_MS) {
      this.lastTap = { time, x: pointer.x, y: pointer.y };
    }
    this.pointers.delete(id);
    this.previousCamera = undefined;
    this.pendingCameraPointers.clear();
    if (this.pointers.size === 0) this.mode = 'idle';
    else if (this.pointers.size < 2) this.mode = 'suppressed';
    if (wasCarving) return { type: 'carve-end', id };
    return IDLE;
  }

  handlePointerDown(event: PointerEvent): GestureEvent {
    const target = event.currentTarget;
    if (target instanceof Element && 'setPointerCapture' in target) {
      (target as Element & { setPointerCapture(id: number): void }).setPointerCapture(event.pointerId);
    }
    return this.down(event.pointerId, event.clientX, event.clientY, event.timeStamp);
  }

  handlePointerMove(event: PointerEvent): GestureEvent {
    return this.move([{ id: event.pointerId, x: event.clientX, y: event.clientY }]);
  }

  handlePointerUp(event: PointerEvent): GestureEvent {
    const result = this.up(event.pointerId, event.timeStamp);
    const target = event.currentTarget;
    if (target instanceof Element && 'releasePointerCapture' in target) {
      (target as Element & { releasePointerCapture(id: number): void }).releasePointerCapture(event.pointerId);
    }
    return result;
  }

  handlePointerCancel(event: PointerEvent): GestureEvent {
    return this.finishPointer(event.pointerId, event.timeStamp, false);
  }

  handleLostPointerCapture(event: PointerEvent): GestureEvent {
    return this.finishPointer(event.pointerId, event.timeStamp, false);
  }
}
