import { afterEach, describe, expect, it, vi } from 'vitest';

import { AudioSystem, MUTE_STORAGE_KEY } from '../../src/audio/audio-system';

function audioHarness(options: { decodeRejects?: boolean; useNavigatorVibration?: boolean } = {}) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  const starts: string[] = [];
  const source = () => ({
    buffer: undefined as { id: string } | undefined,
    loop: false,
    connect: vi.fn(),
    stop: vi.fn(),
    start: vi.fn(function start(this: { buffer?: { id: string } }) {
      if (this.buffer) starts.push(this.buffer.id);
    }),
  });
  const context = {
    state: 'suspended',
    destination: {},
    resume: vi.fn(async () => { context.state = 'running'; }),
    suspend: vi.fn(async () => { context.state = 'suspended'; }),
    decodeAudioData: options.decodeRejects
      ? vi.fn().mockRejectedValue(new Error('bad audio'))
      : vi.fn(async (data: ArrayBuffer) => ({ id: String(new Uint8Array(data)[0]) })),
    createBufferSource: vi.fn(source),
  };
  let now = 0;
  const vibrate = vi.fn();
  const fetchAudio = vi.fn(async (url: string) => ({
    ok: true,
    arrayBuffer: async () => Uint8Array.of(url.includes('hit-1') ? 1 : url.includes('hit-2') ? 2 : 3).buffer,
  }));
  const audio = new AudioSystem({
    createContext: () => context,
    fetch: fetchAudio,
    now: () => now,
    storage,
    vibrate: options.useNavigatorVibration ? undefined : vibrate,
  });
  return { audio, context, fetchAudio, starts, storage, vibrate, setNow: (value: number) => { now = value; } };
}

describe('AudioSystem', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('unlocks and decodes samples on the first pointer action only', async () => {
    const { audio, context, fetchAudio } = audioHarness();

    await audio.unlock();
    await audio.unlock();

    expect(context.resume).toHaveBeenCalledOnce();
    expect(fetchAudio).toHaveBeenCalledTimes(4);
  });

  it('suspends in the background and resumes without reloading samples', async () => {
    const { audio, context, fetchAudio } = audioHarness();
    await audio.unlock();

    await audio.setPaused(true);
    await audio.setPaused(false);

    expect(context.suspend).toHaveBeenCalledOnce();
    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(fetchAudio).toHaveBeenCalledTimes(4);
  });

  it('rotates impact samples and limits impacts to twelve per second', async () => {
    const { audio, setNow, starts } = audioHarness();
    await audio.unlock();

    for (let index = 0; index < 24; index += 1) {
      setNow(index * 50);
      audio.hit();
    }

    const impacts = starts.filter((id) => id === '1' || id === '2');
    expect(impacts).toHaveLength(12);
    expect(impacts).toEqual(Array.from({ length: 12 }, (_, index) => String((index % 2) + 1)));
  });

  it('persists mute and honors the independent vibration toggle', async () => {
    const { audio, setNow, starts, storage, vibrate } = audioHarness();
    await audio.unlock();
    audio.setMuted(true);
    setNow(100);
    audio.hit();

    expect(storage.getItem(MUTE_STORAGE_KEY)).toBe('true');
    expect(starts.filter((id) => id === '1' || id === '2')).toHaveLength(0);
    expect(vibrate).toHaveBeenCalledOnce();

    audio.setMuted(false);
    audio.setVibrationEnabled(false);
    setNow(200);
    audio.hit();
    expect(starts.filter((id) => id === '1' || id === '2')).toHaveLength(1);
    expect(vibrate).toHaveBeenCalledOnce();
  });

  it('exposes restored preferences for initial UI synchronization', () => {
    const values = new Map([
      [MUTE_STORAGE_KEY, 'true'],
      ['yizaocengshi.vibration-enabled.v1', 'false'],
    ]);
    const audio = new AudioSystem({
      storage: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
      },
    });

    expect(audio.isMuted).toBe(true);
    expect(audio.isVibrationEnabled).toBe(false);
  });

  it('continues silently when sample decoding fails', async () => {
    const { audio } = audioHarness({ decodeRejects: true });

    await expect(audio.unlock()).resolves.toBeUndefined();
    expect(() => audio.hit()).not.toThrow();
    expect(() => audio.scrape()).not.toThrow();
  });

  it('constructs when private storage rejects preference reads', () => {
    const storage = {
      getItem: vi.fn(() => { throw new DOMException('denied', 'SecurityError'); }),
      setItem: vi.fn(),
    };

    expect(() => new AudioSystem({ storage })).not.toThrow();
  });

  it('vibrates for eight milliseconds when navigator vibration is supported and enabled', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    const { audio } = audioHarness({ useNavigatorVibration: true });
    await audio.unlock();

    audio.hit();

    expect(vibrate).toHaveBeenCalledOnce();
    expect(vibrate).toHaveBeenCalledWith(8);
  });

  it('starts one looping workshop ambience after unlock and restarts it after unmuting', async () => {
    const { audio, context, starts } = audioHarness();
    await audio.unlock();

    expect(starts.filter((id) => id === '3')).toHaveLength(1);
    expect(context.createBufferSource).toHaveBeenCalled();
    const ambience = context.createBufferSource.mock.results[0]?.value;
    expect(ambience.loop).toBe(true);

    audio.setMuted(true);
    audio.setMuted(false);
    expect(starts.filter((id) => id === '3')).toHaveLength(2);
  });

  it('throttles scrape playback to eight times per second', async () => {
    const { audio, setNow, starts } = audioHarness();
    await audio.unlock();
    for (let index = 0; index < 20; index += 1) {
      setNow(index * 50);
      audio.scrape();
    }
    expect(starts.filter((id) => id === '3')).toHaveLength(1 + 7);
  });
});
