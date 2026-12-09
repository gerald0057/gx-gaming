import { expect, test, type Page } from '@playwright/test';
import { connectedStudio } from './hid-fixture';
const orbit = (page: Page) => page.locator('#scene');

test('browses the orbit and upcoming products without exposing offline configuration', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Old bookmarked links must not synthesize devices or enable offline settings.
  await page.goto('./?demo=1&device=gx-mouse&view=studio');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByLabel('灵敏度数值')).toHaveCount(0);
  await expect(page.getByLabel('写入方式')).toHaveCount(0);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'YOUR GEAR. YOUR RULES.' })).toBeVisible();
  await page.getByRole('button', { name: 'Show GX MK' }).click();
  await orbit(page).press('Enter');
  await expect(page.locator('#studio-name')).toHaveText('GX MK');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: 'Show GX Headset' }).click();
  await orbit(page).press('Enter');
  await expect(page.getByRole('heading', { name: '折角悬架' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await page.goForward();
  await expect(page.locator('#studio-name')).toHaveText('GX Headset');
  await page.goto('./prototypes/orbit/?device=gx-mk&view=studio');
  await expect(page.locator('#studio-name')).toHaveText('GX MK');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '连接设备', exact: true })).toHaveCount(0);
});

test('connected lighting, assignments, profiles and device modules remain reachable', async ({
  page,
}) => {
  test.slow(); // This flow visits all six panels and performs three configuration writes.
  await connectedStudio(page);
  await page.getByRole('tab', { name: '灯光' }).click();
  await page.getByRole('button', { name: '呼吸', exact: true }).click();
  await page.getByLabel('亮度', { exact: true }).fill('40');
  await expect(page.getByText('40%', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: '按键', exact: true }).click();
  await page.getByLabel('鼠标按键').selectOption('back');
  await page.getByLabel('绑定动作').selectOption('forward');
  await page.getByRole('button', { name: /高级设置/ }).click();
  await page.getByRole('button', { name: /02 Buttons/ }).click();
  await page.getByRole('button', { name: 'Back side', exact: true }).click();
  await expect(page.locator('#button-action')).toHaveValue('forward');
  await page.getByRole('button', { name: /03 Macros/ }).click();
  await expect(page.getByText('Quick Command', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /04 RGB/ }).click();
  await expect(page.locator('#lighting-brightness')).toHaveValue('40');
  await page.getByRole('button', { name: /05 Profiles/ }).click();
  await expect(page.getByLabel('Profile 1 name')).toBeVisible();
  await page.getByRole('button', { name: /06 Device/ }).click();
  await expect(page.getByText('475838332d4d312d3030413446323143', { exact: true })).toBeVisible();
});

test('uses the existing write modes, reset/read controls and old device deep links', async ({
  page,
}) => {
  await connectedStudio(page);
  await page.getByRole('button', { name: /高级设置/ }).click();
  await page.getByRole('button', { name: '500 Hz', exact: true }).click();
  await expect(page.getByRole('button', { name: '500 Hz', exact: true })).toHaveClass(/is-active/);
  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
  // A deep link locates an instance. It cannot grant authority to reopen it.
  await page.goto('./#/devices/mouse/gx-475838332d4d312d3030413446323143/device');
  await expect(
    page.getByRole('spinbutton', { name: 'Sleep timeout (seconds)', exact: true }),
  ).toHaveCount(0);
  const reconnect = page.getByRole('button', { name: '连接设备', exact: true }).last();
  await reconnect.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^GX Mouse/ })
    .click();
  const sleep = page.getByRole('spinbutton', { name: 'Sleep timeout (seconds)', exact: true });
  await expect(sleep).toHaveValue('300');
  await page.getByRole('checkbox', { name: 'Sleep timeout (seconds) never' }).check();
  await expect(sleep).toBeDisabled();
  await expect(page.getByRole('button', { name: 'RELOAD DEVICE', exact: true })).toBeVisible();
});

test('production UI fits desktop and touch widths with no missing assets or script errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await connectedStudio(page);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await expect(page).toHaveTitle('GX Gaming · 设备中心');
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-render') === 'webgl',
  );
  await page.screenshot({ path: test.info().outputPath('orbit-desktop.png') });
  await orbit(page).press('Enter');
  await page.getByRole('tab', { name: '灯光' }).click();
  await page.getByRole('button', { name: '呼吸', exact: true }).click();
  await page.getByLabel('亮度', { exact: true }).fill('40');
  await expect(page.getByText('40%', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('studio-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('亮度', { exact: true }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('studio-mobile.png') });
  expect(errors).toEqual([]);
});

test('arrows, drag and fallback posters remain interactive on the formal route', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...args: unknown[]
    ) {
      if (kind === 'webgl2') return null;
      return Reflect.apply(get, this, [kind, ...args]);
    } as typeof get;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(orbit(page)).toHaveAttribute('data-render', 'poster');
  await expect(page.locator('.studio-surface')).toBeVisible();
  const shadows = page.locator('.ground-shadows');
  await expect(shadows).toHaveJSProperty('width', 390);
  await page.getByRole('button', { name: 'Next device' }).click();
  await expect(page.locator('#model')).toHaveText('GX MK');
  await orbit(page).press('ArrowLeft');
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.mouse.move(80, 430);
  await page.mouse.down();
  await page.mouse.move(196, 430, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#model')).toHaveText('GX MK');
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(shadows).toHaveJSProperty('width', 768);
  await expect(shadows).toHaveJSProperty('height', 900);
  await orbit(page).press('Enter');
  await expect(page.locator('#studio-name')).toHaveText('GX MK');
  await expect(page.locator('.studio-surface')).toBeHidden();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('[data-projection="1"] .poster-lamps')).toHaveCSS(
    'mask-image',
    /gx-mk-lights.png/,
  );
});
