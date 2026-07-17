import { describe, expect, it, vi } from 'vitest';

import { AudioSystem, MUTE_STORAGE_KEY } from '../../src/audio/audio-system';

function audioHarness(options: { decodeRejects?: boolean } = {}) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  const starts: string[] = [];
  const source = () => ({
    buffer: undefined as { id: string } | undefined,
    connect: vi.fn(),
    start: vi.fn(function start(this: { buffer?: { id: string } }) {
      if (this.buffer) starts.push(this.buffer.id);
    }),
  });
  const context = {
    state: 'suspended',
    destination: {},
    resume: vi.fn(async () => { context.state = 'running'; }),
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
    vibrate,
  });
  return { audio, context, fetchAudio, starts, storage, vibrate, setNow: (value: number) => { now = value; } };
}

describe('AudioSystem', () => {
  it('unlocks and decodes samples on the first pointer action only', async () => {
    const { audio, context, fetchAudio } = audioHarness();

    await audio.unlock();
    await audio.unlock();

    expect(context.resume).toHaveBeenCalledOnce();
    expect(fetchAudio).toHaveBeenCalledTimes(4);
  });

  it('rotates impact samples and limits impacts to twelve per second', async () => {
    const { audio, setNow, starts } = audioHarness();
    await audio.unlock();

    for (let index = 0; index < 24; index += 1) {
      setNow(index * 50);
      audio.hit();
    }

    expect(starts).toHaveLength(12);
    expect(starts).toEqual(Array.from({ length: 12 }, (_, index) => String((index % 2) + 1)));
  });

  it('persists mute and honors the independent vibration toggle', async () => {
    const { audio, setNow, starts, storage, vibrate } = audioHarness();
    await audio.unlock();
    audio.setMuted(true);
    setNow(100);
    audio.hit();

    expect(storage.getItem(MUTE_STORAGE_KEY)).toBe('true');
    expect(starts).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();

    audio.setMuted(false);
    audio.setVibrationEnabled(false);
    setNow(200);
    audio.hit();
    expect(starts).toHaveLength(1);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('continues silently when sample decoding fails', async () => {
    const { audio } = audioHarness({ decodeRejects: true });

    await expect(audio.unlock()).resolves.toBeUndefined();
    expect(() => audio.hit()).not.toThrow();
    expect(() => audio.scrape()).not.toThrow();
  });
});
