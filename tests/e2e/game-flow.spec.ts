import { expect, test } from '@playwright/test';

test('visitor can start and reach the carving HUD', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '开始雕刻' }).click();
  await expect(page.getByText('试凿一下')).toBeVisible();
  await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '0');
});

test('WebGL fallback keeps the cultural introduction reachable', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /曲阳有艺/ })).toBeVisible();
  await expect(page.getByText('曲阳石雕已有两千多年历史。')).toBeVisible();
});

test('result card remains exactly 9:16 on a short screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.addInitScript(() => {
    localStorage.setItem('yizaocengshi.progress.v1', JSON.stringify({
      phase: 'result', phaseProgress: 0, score: 92, paused: false,
    }));
  });
  await page.goto('/');

  const box = await page.locator('.result-card').boundingBox();
  expect(box).not.toBeNull();
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(9 / 16, 2);
});
