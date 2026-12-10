import { expect, test } from '@playwright/test';
import { connectFromChooser, usbFixture } from './hid-fixture';

test('the ready mouse has a steady floor marker and its model and sliders open the same device', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const usb = await usbFixture(page, { direct: true });
  await page.goto('./?device=gx-mouse');
  const scene = page.locator('#scene');
  const marker = page.locator('.configuration-marker');
  const glyph = marker.locator('.config-glyph');
  await expect(marker).toBeHidden();
  await connectFromChooser(page, usb);
  await expect(scene).toHaveAccessibleName(/配置 GX Mouse/);
  await expect(scene).toHaveAttribute('data-render', 'webgl');
  await expect(glyph).toBeVisible();
  await expect
    .poll(() =>
      marker.evaluate(
        (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
      ),
    )
    .toBe(0);
  const floor = (await marker.boundingBox())!;
  await page.screenshot({ path: test.info().outputPath('connected-desktop.png') });
  const body = { x: floor.x + floor.width * 0.5, y: floor.y + floor.height * 0.26 };
  await page.mouse.move(body.x, body.y);
  await expect(scene).toHaveAttribute('data-hovered', 'gx-mouse');
  await expect
    .poll(() =>
      glyph
        .locator('circle')
        .first()
        .evaluate((el) => getComputedStyle(el).transform),
    )
    .not.toBe('none');
  expect(await marker.boundingBox()).toEqual(floor);
  await page.mouse.click(body.x, body.y);
  await expect(page.getByLabel('当前固定CPI')).toBeVisible();
  const instance = new URL(page.url()).searchParams.get('instance');
  expect(instance).toBeTruthy();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(glyph).toBeVisible();
  await glyph.click();
  await expect(page.getByLabel('当前固定CPI')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('instance')).toBe(instance);
  await expect(marker).toBeHidden();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(glyph).toBeVisible();
  const icon = (await glyph.boundingBox())!;
  const x = icon.x + icon.width / 2,
    y = icon.y + icon.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(marker).toHaveAttribute('data-pressed', '');
  await page.mouse.move(x + 160, y, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('#model')).toHaveText('GX MK');
  await expect(glyph).toBeHidden();
  await expect(marker).toBeVisible();
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await usb.unplug();
  await expect(marker).toBeHidden();
});

test.describe('touch with reduced motion and image fallback', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  test('keeps a static indicator when RGB is off and accepts a single tap', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined }),
    );
    const usb = await usbFixture(page, { direct: true });
    await page.goto('./?device=gx-mouse');
    const scene = page.locator('#scene');
    const marker = page.locator('.configuration-marker');
    const glyph = marker.locator('.config-glyph');
    await connectFromChooser(page, usb);
    await expect(glyph).toBeVisible();
    await expect(scene).toHaveAttribute('data-render', 'poster');
    expect((await glyph.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await glyph.tap();
    await page.getByRole('tab', { name: '灯光' }).click();
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(scene.locator('[data-projection="0"] .poster-lamps')).toHaveCSS(
      '--light-level',
      '0',
    );
    await expect(glyph).toBeVisible();
    expect(await marker.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await page.screenshot({ path: test.info().outputPath('connected-mobile.png') });
    await page.getByRole('button', { name: 'Show GX MK' }).tap();
    await expect(glyph).toBeHidden();
    // The background model sits over its own ground projection.
    const rear = (await marker.boundingBox())!;
    await page.touchscreen.tap(rear.x + rear.width * 0.5, rear.y + rear.height * 0.22);
    await expect(page.locator('#model')).toHaveText('GX Mouse');
    await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
    await scene.press('Enter');
    await expect(page.getByRole('tab', { name: '灯光' })).toHaveAttribute('aria-selected', 'true');
  });
});
