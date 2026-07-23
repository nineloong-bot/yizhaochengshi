import { expect, test } from '@playwright/test';

test('visitor can start and reach the carving HUD', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '开始雕刻' }).click();
  await expect(page.getByText('试凿一下')).toBeVisible();
  await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '0');
});

test('real canvas pointer input completes a coverage phase and changes the carving view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '开始雕刻' }).click();
  await expect(page.getByText('试凿一下')).toBeVisible();

  const scene = page.locator('#scene');
  const box = await scene.boundingBox();
  expect(box).not.toBeNull();
  const bounds = box!;
  let hitPoint: { x: number; y: number } | undefined;
  for (let row = 1; row < 9 && !hitPoint; row += 1) {
    for (let column = 1; column < 9 && !hitPoint; column += 1) {
      const point = {
        x: bounds.x + bounds.width * (column / 9),
        y: bounds.y + bounds.height * (row / 9),
      };
      await page.mouse.click(point.x, point.y);
      const progress = Number(await page.locator('#progress').getAttribute('aria-valuenow'));
      if (progress > 0) hitPoint = point;
    }
  }
  expect(hitPoint).toBeDefined();

  // Avoid classifying the coverage stroke as a double-tap after hit discovery.
  await page.waitForTimeout(350);
  await page.mouse.move(hitPoint!.x, hitPoint!.y);
  await page.mouse.down();
  for (let row = 0; row <= 8; row += 1) {
    for (let column = 0; column <= 8; column += 1) {
      const direction = row % 2 === 0 ? column : 8 - column;
      await page.mouse.move(
        hitPoint!.x + 60 + (direction - 4) * 20,
        hitPoint!.y + (row - 4) * 20,
      );
    }
  }
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: '试凿完成' })).toBeVisible();
  await page.getByRole('button', { name: '开始剥荒' }).click();
  await expect(page.getByText('剥荒', { exact: true })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yizaocengshi.progress.v1') ?? 'null'));
  expect(saved).toMatchObject({ phase: 'roughing' });
  expect(saved.score).toBeGreaterThan(0);

  const beforeAngle = await scene.screenshot();
  await page.getByRole('button', { name: /换个角度/ }).click();
  await page.waitForTimeout(100);
  const afterAngle = await scene.screenshot();
  expect(afterAngle.equals(beforeAngle)).toBe(false);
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
