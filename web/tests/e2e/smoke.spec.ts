import { expect, test } from '@playwright/test';

test('renders the device center and mock mouse workspace', async ({ page }) => {
  await page.goto('./?demo=1');

  await expect(page.getByRole('link', { name: 'GXGaming home' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'YOUR GEAR. YOUR RULES.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gaming Mouse/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Wireless Mic/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gaming Headset/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /GX Falcon/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /GX Vector/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();
});

test('keeps edits isolated when switching between two mice', async ({ page }) => {
  await page.goto('./?demo=1');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Write behavior' }).selectOption('preview');
  await page.getByRole('slider', { name: 'CPI' }).fill('3200');
  await page.getByRole('button', { name: /GX Vector/ }).click();

  await expect(page.getByRole('heading', { name: 'GX Vector' })).toBeVisible();
  await expect(page.locator('output').filter({ hasText: '800' })).toBeVisible();
  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /GX Falcon/ }).click();
  await expect(page.locator('output').filter({ hasText: '3,200' })).toBeVisible();
  await expect(page.getByText('UNSAVED', { exact: true }).last()).toBeVisible();
});

test('opens future device categories without leaving the app shell', async ({ page }) => {
  await page.goto('./?demo=1');
  await page.getByRole('button', { name: /Wireless Mic/ }).click();

  await expect(page.getByRole('heading', { name: 'Wireless Mic' })).toBeVisible();
  await expect(page).toHaveURL(/#\/devices\/wireless-mic$/);
  await expect(page.getByText('ROADMAP / INTERFACE RESERVED')).toBeVisible();
});

test('edits and saves the mock mouse configuration', async ({ page }) => {
  await page.goto('./?demo=1');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Write behavior' }).selectOption('preview');
  await page.getByRole('slider', { name: 'CPI' }).fill('3200');
  await page.getByRole('button', { name: '500 Hz', exact: true }).click();

  await expect(page.getByText('UNSAVED', { exact: true }).last()).toBeVisible();
  await expect(page.locator('output').filter({ hasText: '3,200' })).toBeVisible();

  await page.getByRole('button', { name: /SAVE ALL TO DEVICE/ }).click();

  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
});

test('uses device capabilities to expose high polling rates', async ({ page }) => {
  await page.goto('./?demo=1');

  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /GX Vector/ }).click();
  await expect(page.getByRole('button', { name: '2000 Hz', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toHaveCount(0);
});

test('navigates the complete public mouse modules', async ({ page }) => {
  await page.goto('./?demo=1');

  await page.getByRole('button', { name: /Buttons/ }).click();
  await expect(page).toHaveURL(/\/buttons$/);
  await expect(page.getByRole('button', { name: 'Back side', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Macros/ }).click();
  await expect(page.getByText('Quick Command', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /^04 RGB/ }).click();
  await expect(page.getByRole('heading', { name: 'One-zone lighting' })).toBeVisible();

  await page.getByRole('button', { name: /Profiles/ }).click();
  await expect(page.getByLabel('Profile 1 name')).toBeVisible();

  await page
    .getByRole('button', { name: /Device/ })
    .last()
    .click();
  await expect(page.getByText('475838332d4d312d3030413446323143', { exact: true })).toBeVisible();
});

test('starts with physical pairing and allows changing the complete connection settings', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.getByText('NO CONNECTED DEVICE', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /PAIR DEVICE/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Vendor ID (hex)' })).toHaveValue('A700');
  await page.getByRole('textbox', { name: 'Vendor ID (hex)' }).fill('1234');
  await page.getByRole('textbox', { name: 'Product ID (hex)' }).fill('5678');
  await page.getByRole('textbox', { name: 'Usage page (hex)' }).fill('FF01');
  await page.getByRole('textbox', { name: 'Usage (hex)' }).fill('0002');
  await page.getByRole('combobox', { name: 'Button layout preset' }).selectOption('legacy');
  await expect(page.getByRole('spinbutton', { name: 'Back control', exact: true })).toHaveValue(
    '5',
  );
  await page.getByRole('button', { name: 'Save settings', exact: true }).click();
  await page.getByRole('button', { name: /PAIR DEVICE/ }).click();
  await expect(page.getByRole('textbox', { name: 'Vendor ID (hex)' })).toHaveValue('1234');
  await expect(page.getByRole('spinbutton', { name: 'Back control', exact: true })).toHaveValue(
    '5',
  );
  await expect(page.getByRole('combobox', { name: 'Button layout preset' })).toHaveValue('legacy');
});

test('saves edits immediately by default and exposes SDK never-timeout power controls', async ({
  page,
}) => {
  await page.goto('./?demo=1');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();
  await page.getByRole('button', { name: '500 Hz', exact: true }).click();
  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '500 Hz', exact: true })).toHaveClass(/is-active/);
  await page.getByRole('button', { name: /^06 Device/ }).click();
  await expect(
    page.getByRole('spinbutton', { name: 'Sleep timeout (seconds)', exact: true }),
  ).toHaveValue('300');
  await page.getByRole('checkbox', { name: 'Sleep timeout (seconds) never', exact: true }).check();
  await expect(
    page.getByRole('spinbutton', { name: 'Sleep timeout (seconds)', exact: true }),
  ).toBeDisabled();
  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
});

test('renders desktop and mobile controls without overflow or runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('./?demo=1');
  await expect(page).toHaveTitle(/GX/);
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'RELOAD DEVICE', exact: true })).toBeVisible();
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  await page.screenshot({ path: '/tmp/gx-driver-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileRate = page.getByRole('button', { name: '500 Hz', exact: true });
  await mobileRate.click();
  await expect(mobileRate).toHaveClass(/is-active/);
  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
  await page.locator('.report-rate-grid').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '/tmp/gx-driver-mobile.png' });
  await page.getByRole('button', { name: /PAIR DEVICE/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: '/tmp/gx-driver-connection.png' });
  expect(errors).toEqual([]);
});
