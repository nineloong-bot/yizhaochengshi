export const MUTE_STORAGE_KEY = 'yizaocengshi.audio-muted.v1';
export const VIBRATION_STORAGE_KEY = 'yizaocengshi.vibration-enabled.v1';

const BASE = import.meta.env.BASE_URL;
const SAMPLE_URLS = {
  hit1: BASE + 'audio/stone-hit-1.ogg',
  hit2: BASE + 'audio/stone-hit-2.ogg',
  scrape: BASE + 'audio/stone-scrape.ogg',
  workshop: BASE + 'audio/workshop.ogg',
} as const;

type SampleName = keyof typeof SAMPLE_URLS;

interface AudioSourceLike {
  buffer: AudioBuffer | unknown | null;
  loop?: boolean;
  connect(destination: unknown): void;
  start(when?: number): void;
  stop?(when?: number): void;
}

interface AudioContextLike {
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend?(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer | unknown>;
  createBufferSource(): AudioSourceLike;
}

interface AudioResponseLike {
  readonly ok: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface AudioSystemDependencies {
  createContext?: () => AudioContextLike;
  fetch?: (url: string) => Promise<AudioResponseLike>;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  vibrate?: (duration: number) => boolean | void;
}

function createBrowserContext(): AudioContextLike {
  const Constructor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) throw new Error('Web Audio is unavailable');
  return new Constructor();
}

function availableStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function readPreference(
  storage: Pick<Storage, 'getItem'> | undefined,
  key: string,
): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export class AudioSystem {
  private readonly dependencies: Required<Pick<AudioSystemDependencies, 'now'>> & AudioSystemDependencies;
  private readonly buffers = new Map<SampleName, AudioBuffer | unknown>();
  private context?: AudioContextLike;
  private unlockPromise?: Promise<void>;
  private hitIndex = 0;
  private lastHitAt = Number.NEGATIVE_INFINITY;
  private lastScrapeAt = Number.NEGATIVE_INFINITY;
  private workshopSource?: AudioSourceLike;
  private muted: boolean;
  private vibrationEnabled: boolean;

  constructor(dependencies: AudioSystemDependencies = {}) {
    const storage = dependencies.storage ?? availableStorage();
    this.dependencies = { ...dependencies, storage, now: dependencies.now ?? (() => performance.now()) };
    this.muted = readPreference(storage, MUTE_STORAGE_KEY) === 'true';
    this.vibrationEnabled = readPreference(storage, VIBRATION_STORAGE_KEY) !== 'false';
  }

  unlock(): Promise<void> {
    if (this.unlockPromise) return this.unlockPromise;
    this.unlockPromise = this.initialize().catch(() => undefined);
    return this.unlockPromise;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isVibrationEnabled(): boolean {
    return this.vibrationEnabled;
  }

  hit(): void {
    const now = this.dependencies.now();
    if (now - this.lastHitAt < 1000 / 12) return;
    this.lastHitAt = now;

    if (!this.muted) {
      const sample: SampleName = this.hitIndex % 2 === 0 ? 'hit1' : 'hit2';
      this.hitIndex += 1;
      this.play(sample);
    }
    if (this.vibrationEnabled) this.vibrate(8);
  }

  scrape(): void {
    const now = this.dependencies.now();
    if (now - this.lastScrapeAt < 1000 / 8) return;
    this.lastScrapeAt = now;
    if (!this.muted) this.play('scrape');
  }

  async setPaused(paused: boolean): Promise<void> {
    if (!this.context) return;
    try {
      if (paused) await this.context.suspend?.();
      else if (this.context.state === 'suspended') await this.context.resume();
    } catch {
      // Mobile browsers may reject lifecycle audio operations; gameplay remains usable.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.persist(MUTE_STORAGE_KEY, String(muted));
    if (muted) this.stopWorkshop();
    else this.startWorkshop();
  }

  setVibrationEnabled(enabled: boolean): void {
    this.vibrationEnabled = enabled;
    this.persist(VIBRATION_STORAGE_KEY, String(enabled));
  }

  private async initialize(): Promise<void> {
    this.context = (this.dependencies.createContext ?? createBrowserContext)();
    if (this.context.state === 'suspended') await this.context.resume();
    const fetchAudio = this.dependencies.fetch ?? ((url: string) => fetch(url));
    await Promise.all((Object.entries(SAMPLE_URLS) as Array<[SampleName, string]>).map(async ([name, url]) => {
      try {
        const response = await fetchAudio(url);
        if (!response.ok) return;
        const buffer = await this.context?.decodeAudioData(await response.arrayBuffer());
        if (buffer) this.buffers.set(name, buffer);
      } catch {
        // Audio feedback is optional; a failed sample must never block carving.
      }
    }));
    this.startWorkshop();
  }

  private play(name: SampleName): void {
    const buffer = this.buffers.get(name);
    if (!buffer || !this.context) return;
    try {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.context.destination);
      source.start();
    } catch {
      // Playback can be rejected after backgrounding; carving continues silently.
    }
  }

  private startWorkshop(): void {
    if (this.muted || this.workshopSource || !this.context) return;
    const buffer = this.buffers.get('workshop');
    if (!buffer) return;
    try {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(this.context.destination);
      source.start();
      this.workshopSource = source;
    } catch {
      this.workshopSource = undefined;
    }
  }

  private stopWorkshop(): void {
    try { this.workshopSource?.stop?.(); } catch { /* already stopped */ }
    this.workshopSource = undefined;
  }

  private vibrate(duration: number): void {
    try {
      const vibrate = this.dependencies.vibrate
        ?? (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
          ? navigator.vibrate.bind(navigator)
          : undefined);
      vibrate?.(duration);
    } catch {
      // Vibration is best-effort and unavailable on some embedded browsers.
    }
  }

  private persist(key: string, value: string): void {
    try {
      this.dependencies.storage?.setItem(key, value);
    } catch {
      // Preference persistence is best-effort in private browsing modes.
    }
  }
}
