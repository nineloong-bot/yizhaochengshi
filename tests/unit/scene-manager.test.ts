import { describe, expect, it, vi } from 'vitest';

import { AssetLoadError, loadAssetWithRetry } from '../../src/scene/scene-manager';

describe('scene asset loading', () => {
  it('automatically retries once before succeeding', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce('loaded');

    await expect(loadAssetWithRetry('/model.glb', operation)).resolves.toBe('loaded');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('throws a typed error after the retry fails', async () => {
    const cause = new Error('offline');
    const operation = vi.fn().mockRejectedValue(cause);

    await expect(loadAssetWithRetry('/model.glb', operation)).rejects.toEqual(
      expect.objectContaining<Partial<AssetLoadError>>({
        name: 'AssetLoadError',
        url: '/model.glb',
        attempts: 2,
        cause,
      }),
    );
  });
});
