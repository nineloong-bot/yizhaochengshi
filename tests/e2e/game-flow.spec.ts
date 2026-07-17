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
