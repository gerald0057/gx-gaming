import { expect, test } from '@playwright/test';

test('renders the device center and mock mouse workspace', async ({ page }) => {
  await page.goto('./');

  await expect(page.getByText('GX-Gaming', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'YOUR GEAR. YOUR RULES.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gaming Mouse/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Wireless Mic/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gaming Headset/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /GX Falcon/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /GX Vector/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();
});

test('keeps edits isolated when switching between two mice', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();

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
  await page.goto('./');
  await page.getByRole('button', { name: /Wireless Mic/ }).click();

  await expect(page.getByRole('heading', { name: 'Wireless Mic' })).toBeVisible();
  await expect(page).toHaveURL(/#\/devices\/wireless-mic$/);
  await expect(page.getByText('ROADMAP / INTERFACE RESERVED')).toBeVisible();
});

test('edits and saves the mock mouse configuration', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();

  await page.getByRole('slider', { name: 'CPI' }).fill('3200');
  await page.getByRole('button', { name: '500 Hz', exact: true }).click();

  await expect(page.getByText('UNSAVED', { exact: true }).last()).toBeVisible();
  await expect(page.locator('output').filter({ hasText: '3,200' })).toBeVisible();

  await page.getByRole('button', { name: /SAVE ALL TO DEVICE/ }).click();

  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
});

test('uses device capabilities to expose high polling rates', async ({ page }) => {
  await page.goto('./');

  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /GX Vector/ }).click();
  await expect(page.getByRole('button', { name: '2000 Hz', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toHaveCount(0);
});

test('navigates the complete public mouse modules', async ({ page }) => {
  await page.goto('./');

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
  await expect(page.getByText('GX83-M1-00A4F21C', { exact: true })).toBeVisible();
});
