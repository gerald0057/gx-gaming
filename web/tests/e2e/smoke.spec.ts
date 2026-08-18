import { expect, test } from '@playwright/test';

test('renders the device center and mock mouse workspace', async ({ page }) => {
  await page.goto('./');

  await expect(page.getByText('GX-Gaming', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'YOUR GEAR. YOUR RULES.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gaming Mouse/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();
});

test('edits and saves the mock mouse configuration', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'GX Falcon' })).toBeVisible();

  await page.getByRole('slider', { name: 'CPI' }).fill('3200');
  await page.getByRole('button', { name: '500', exact: true }).click();

  await expect(page.getByText('UNSAVED', { exact: true })).toBeVisible();
  await expect(page.getByText('3,200', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /SAVE TO DEVICE/ }).click();

  await expect(page.getByText('SYNCED', { exact: true })).toBeVisible();
});
