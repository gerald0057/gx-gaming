import { expect, test, type Page } from '@playwright/test';
const orbit = (page: Page) => page.locator('#scene');
const instance = (page: Page) => page.getByLabel('当前设备', { exact: true });

test('protocol3 uses fixed presets, command receipt and no save controls at mobile width', async ({
  page,
}) => {
  await demoStudio(page);
  await expect(page.getByRole('note')).toContainText('仅打印');
  await expect(page.getByLabel('写入方式')).toHaveCount(0);
  await expect(page.getByLabel('灵敏度数值')).toHaveCount(0);
  await page.getByRole('button', { name: '1,800', exact: true }).click();
  await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /高级设置/ }).click();
  await expect(page.getByRole('button', { name: '＋ STAGE', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Write behavior' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'RELOAD DEVICE', exact: true }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '/tmp/gx-protocol3-mobile.png' });
});

async function demoStudio(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?demo=1');
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
  await orbit(page).press('Enter');
  await expect(instance(page)).not.toHaveValue('local');
}
async function advanced(page: Page) {
  await demoStudio(page);
  await page.getByRole('button', { name: /高级设置/ }).click();
}

test('formal homepage and prototype render the approved manual orbit, local settings and audio previews', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'YOUR GEAR. YOUR RULES.' })).toBeVisible();
  await expect(page.getByRole('button', { name: '连接设备' })).toBeVisible();
  await page.getByRole('button', { name: 'Show GX MK' }).click();
  await expect(page.locator('#model')).toHaveText('GX MK');
  await orbit(page).press('Enter');
  await expect(page.getByText('浏览器本地预览')).toBeVisible();
  await page.getByRole('tab', { name: '灯光' }).click();
  await page.getByRole('slider', { name: '亮度' }).fill('40');
  await expect(page.getByText('40%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await page.getByRole('button', { name: 'Show GX Mic' }).click();
  await orbit(page).press('Enter');
  await expect(page.getByRole('heading', { name: '背夹夹口' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.goto('./prototypes/orbit/?device=gx-mk&view=studio');
  await page.getByRole('tab', { name: '灯光' }).click();
  await expect(page.getByRole('slider', { name: '亮度' })).toHaveValue('40');
});

test('detects demo devices from another seat, keeps manual switching and browser history', async ({
  page,
}) => {
  await page.goto('./?device=gx-mic');
  await expect(page.locator('#model')).toHaveText('GX Mic');
  await page.getByRole('button', { name: '连接设备' }).click();
  await page.getByRole('button', { name: '体验演示设备' }).click();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await page.getByRole('button', { name: 'Show GX Headset' }).click();
  await expect(page.locator('#model')).toHaveText('GX Headset');
  await expect(page).toHaveURL(/device=gx-headset/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await orbit(page).press('Enter');
  await expect(page.locator('#studio-name')).toHaveText('GX Headset');
  await page.goBack();
  await expect(page.locator('.orbit')).toHaveAttribute('data-view', 'orbit');
  await page.goForward();
  await expect(page.getByRole('heading', { name: '折角悬架' })).toBeVisible();
});

test('keeps drafts and hardware capabilities isolated by mouse UID', async ({ page }) => {
  await demoStudio(page);
  const first = await instance(page).inputValue();
  const other = await instance(page)
    .getByRole('option', { name: /Vector/ })
    .getAttribute('value');
  await page.getByRole('button', { name: '3,200', exact: true }).click();
  await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
  await instance(page).selectOption(other!);
  await expect(page.getByLabel('当前固定CPI')).toContainText('800');
  await page.getByRole('button', { name: /高级设置/ }).click();
  await expect(page.getByRole('button', { name: '2000 Hz', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toHaveCount(0);
  await instance(page).selectOption(first);
  await expect(page.getByLabel('当前固定CPI')).toContainText('3,200');
  await page.getByRole('button', { name: /高级设置/ }).click();
  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toBeVisible();
});

test('connected lighting, assignments, profiles and device modules remain reachable', async ({
  page,
}) => {
  test.slow(); // This flow visits all six panels and performs three configuration writes.
  await demoStudio(page);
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
  await expect(page.getByText('Test', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /04 RGB/ }).click();
  await expect(page.locator('#lighting-brightness')).toHaveValue('40');
  await page.getByRole('button', { name: /05 Profiles/ }).click();
  await expect(page.getByLabel('Profile 1 name')).toBeVisible();
  await page.getByRole('button', { name: /06 Device/ }).click();
  await expect(page.getByText('475838332d4d312d3030413446323143', { exact: true })).toBeVisible();
});

test('RAM configuration reload, unknown battery and old device deep links', async ({ page }) => {
  await advanced(page);
  await page.getByRole('button', { name: '500 Hz', exact: true }).click();
  await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '500 Hz', exact: true })).toHaveClass(/is-active/);
  const id = await instance(page).inputValue();
  await page.goto('./?demo=1#/devices/mouse/' + id + '/device');
  await expect(page.getByTestId('battery-status')).toContainText('电量未知');
  await expect(page.getByTestId('battery-status')).toContainText('充电状态未知');
  await expect(
    page.getByRole('spinbutton', { name: 'Sleep timeout (seconds)', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'RELOAD DEVICE', exact: true })).toBeVisible();
});

test('pairing keeps explicit USB settings and the model layout preset', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '连接设备' }).click();
  const details = page.getByText('连接参数与按键布局');
  await details.click();
  await expect(page.getByLabel('Vendor ID (hex)')).toHaveValue('A700');
  await page.getByLabel('Vendor ID (hex)').fill('1234');
  await page.getByLabel('Product ID (hex)').fill('5678');
  await page.getByLabel('Usage page (hex)').fill('FF01');
  await page.getByLabel('Usage (hex)').fill('0002');
  await page.getByLabel('Button layout preset').selectOption('legacy');
  await expect(page.getByLabel('Back control', { exact: true })).toHaveValue('5');
  await page.getByRole('button', { name: '保存连接参数' }).click();
  await page.getByRole('button', { name: '连接设备' }).click();
  await details.click();
  await expect(page.getByLabel('Vendor ID (hex)')).toHaveValue('1234');
  await expect(page.getByLabel('Button layout preset')).toHaveValue('legacy');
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
  await page.goto('./?demo=1&device=gx-mic');
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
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
  await orbit(page).press('Enter');
  await page.getByRole('tab', { name: '灯光' }).click();
  await expect(page.locator('[data-projection="1"] .poster-lamps')).toHaveClass(/pulsing/);
  await expect(page.locator('[data-projection="1"] .poster-lamps')).toHaveCSS(
    'mask-image',
    /gx-mk-lights.png/,
  );
});
