import { expect, test, type Locator } from '@playwright/test';

// Sample the foreground mouse's ground projection without including the three
// smaller devices behind it. Use alpha, independent of GPU lighting or fonts.
function mouseShadow(layer: Locator) {
  return layer.evaluate((canvas: HTMLCanvasElement) => {
    const w = canvas.width,
      h = canvas.height;
    const x = Math.floor(w * 0.42),
      y = Math.floor(h * 0.45);
    const sw = Math.floor(w * 0.49),
      sh = Math.floor(h * 0.42);
    const pixels = canvas.getContext('2d')!.getImageData(x, y, sw, sh).data;
    let mass = 0,
      cx = 0,
      cy = 0,
      moment = 0,
      peak = 0;
    for (let j = 0; j < sh; j += 6)
      for (let i = 0; i < sw; i += 6) {
        const a = pixels[(j * sw + i) * 4 + 3]!;
        mass += a;
        cx += i * a;
        cy += j * a;
        moment += (i * i + j * j) * a;
        peak = Math.max(peak, a);
      }
    cx /= mass || 1;
    cy /= mass || 1;
    return {
      x: x + cx,
      y: y + cy,
      spread: Math.sqrt(moment / (mass || 1) - cx * cx - cy * cy),
      peak,
    };
  });
}

test('the formal orbit keeps the mouse shadow on the floor during lift and clears it in the studio', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  const scene = page.locator('#scene');
  const ground = page.locator('.studio-surface');
  const shadows = page.locator('.ground-shadows');
  await expect(ground).toBeVisible();
  await expect(page.getByRole('group', { name: '背景对照' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '连接设备', exact: true })).toBeVisible();
  await expect(scene).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
  await expect.poll(async () => (await mouseShadow(shadows)).peak).toBeGreaterThan(150);
  const rest = await mouseShadow(shadows);
  await page.mouse.move(968, 505);
  await expect(scene).toHaveAttribute('data-hovered', 'gx-mouse');
  await expect.poll(async () => (await mouseShadow(shadows)).peak).toBeLessThan(rest.peak * 0.68);
  const lifted = await mouseShadow(shadows);
  expect(lifted.spread).toBeGreaterThan(rest.spread * 1.05);
  expect(Math.hypot(lifted.x - rest.x, lifted.y - rest.y)).toBeLessThan(rest.spread * 0.25);
  await scene.press('Enter');
  await expect(ground).toBeHidden();
  await expect.poll(async () => (await mouseShadow(shadows)).peak).toBe(0);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(ground).toBeVisible();
  await expect.poll(async () => (await mouseShadow(shadows)).peak).toBe(rest.peak);
});

// Inspect the composited pixels. DOM geometry alone stays correct when the GPU
// draws square patches along an otherwise one-pixel curve.
for (const [width, height] of [
  [1920, 1000],
  [2560, 1364],
] as const) {
  test(`the visible floor tracks stay thin at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./?device=gx-mic');
    await expect(page.locator('#model')).toHaveText('GX Mic');
    await expect(page.locator('#scene')).toHaveAttribute('data-render', 'webgl', {
      timeout: 30_000,
    });
    const clip = {
      x: Math.round(width * 0.265),
      y: Math.round(height * 0.75),
      width: Math.round(width * 0.34),
      height: Math.round(height * 0.11),
    };
    const floor = page.locator('.floor');
    const withTracks = await page.screenshot({ clip, scale: 'css' });
    await floor.evaluate((el) => {
      el.style.visibility = 'hidden';
    });
    const withoutTracks = await page.screenshot({ clip, scale: 'css' });
    await floor.evaluate((el) => {
      el.style.removeProperty('visibility');
    });
    const stats = await page.evaluate(
      async ([on, off]) => {
        const read = async (src: string) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + src;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, img.width, img.height);
        };
        const [a, b] = await Promise.all([read(on), read(off)]);
        let visible = 0,
          widest = 0;
        for (let x = 0; x < a.width; x++) {
          let last = -10,
            start = 0;
          for (let y = 0; y < a.height; y++) {
            const p = (y * a.width + x) * 4;
            if (Math.abs(a.data[p + 1]! - b.data[p + 1]!) < 7) continue;
            if (y - last > 2) start = y;
            widest = Math.max(widest, y - start + 1);
            last = y;
          }
          if (last >= 0) visible++;
        }
        return { coverage: visible / a.width, widest };
      },
      [withTracks.toString('base64'), withoutTracks.toString('base64')] as const,
    );
    expect(stats.coverage).toBeGreaterThan(0.85);
    expect(stats.widest).toBeLessThanOrEqual(5);
  });
}
