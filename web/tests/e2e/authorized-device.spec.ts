import { expect, test } from '@playwright/test';
import { Command } from '@gx-gaming/gx-protocol';
import { connectFromChooser, usbFixture } from './hid-fixture';

test('only opens an authorized device after the user picks it', async ({ page }) => {
  const usb = await usbFixture(page, { direct: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-mic');
  // Cancel the system chooser, then plug an already authorized device.
  const connect = page.getByRole('button', { name: '连接设备', exact: true });
  await connect.click();
  await expect(connect).toBeEnabled();
  expect(usb.choosers()).toBe(1);
  expect(usb.opens()).toBe(0);
  await usb.plug();
  await connect.click();
  const dialog = page.getByRole('dialog');
  const mouse = dialog.getByRole('button', { name: /^GX Mouse/ });
  await expect(mouse).toBeVisible();
  await expect(dialog.getByText(/vendor|product id|usage|VID|PID|按键布局|演示/i)).toHaveCount(0);
  await expect(dialog.locator('input, select')).toHaveCount(0);
  await expect(page.locator('#model')).toHaveText('GX Mic');
  expect(usb.opens()).toBe(0);
  await mouse.click();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Show GX MK' }).click();
  await usb.plug();
  await expect(page.locator('#model')).toHaveText('GX MK');
  expect(usb.opens()).toBe(1);
  expect(usb.choosers()).toBe(1);
});

test('a receiver without a mouse waits without writes and discovers its single mouse later', async ({
  page,
}) => {
  const usb = await usbFixture(page, { mice: 0 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-mic');
  await connectFromChooser(page, usb);
  await expect(page.getByText(/等待鼠标/).first()).toBeVisible();
  await expect(page.locator('.configuration-marker')).toBeHidden();
  await expect(page.locator('#model')).toHaveText('GX Mic');
  expect(usb.commands).toEqual(
    new Set([Command.GET_PROTOCOL_VERSION, Command.GET_INFO, Command.LIST_TARGETS]),
  );
  usb.setMouseTargets([1]);
  await page.getByRole('button', { name: '重新发现鼠标' }).click();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.locator('#scene').press('Enter');
  await expect(page.getByLabel('当前固定CPI')).toBeVisible();
  usb.setMouseTargets([]);
  await page.getByRole('button', { name: '重新发现鼠标' }).click();
  await expect(page.getByLabel('当前固定CPI')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /接收器已连接，等待鼠标/ })).toBeVisible();
  await expect(page.getByText(/protocol connection closed/i)).toHaveCount(0);
  expect(usb.choosers()).toBe(1);
});

test('several receiver mice require a target choice and keep UID configuration isolated', async ({
  page,
}) => {
  test.slow();
  const usb = await usbFixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-headset');
  await connectFromChooser(page, usb);
  const dialog = page.getByRole('dialog');
  const mice = dialog.getByRole('button', { name: /^GX Mouse/ });
  await expect(mice).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('receiver-targets.png') });
  expect(new Set(await mice.allTextContents()).size).toBe(2);
  await expect(page.locator('#model')).toHaveText('GX Headset');
  expect(usb.commands.has(Command.GET_STATE)).toBe(false);
  await expect(page.locator('.configuration-marker')).toBeHidden();
  await mice.first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.locator('#scene').press('Enter');
  const cpi = page.getByLabel('当前固定CPI');
  await page.getByRole('button', { name: '3,200', exact: true }).click();
  await expect(cpi).toHaveText('3,200 DPI');
  await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: /已连接/ })
    .first()
    .click();
  await dialog.getByRole('button', { name: /GX 接收器/ }).click();
  await mice.nth(1).click();
  await expect(dialog).toHaveCount(0);
  const instance = page.getByLabel('当前设备', { exact: true });
  const first = await instance.getByRole('option').first().getAttribute('value');
  const second = await instance.inputValue();
  expect(first).not.toBe(second);
  await expect(cpi).toHaveText('800 DPI');
  await instance.selectOption(first!);
  await expect(cpi).toHaveText('3,200 DPI');
  await expect(page.getByRole('button', { name: '保存到设备' })).toHaveCount(0);
  await instance.selectOption(second);
  await page.getByRole('button', { name: /高级设置/ }).click();
  await expect(page.getByRole('button', { name: '2000 Hz', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '8000 Hz', exact: true })).toHaveCount(0);
});

test('requires approval for a different UID replacing the selected receiver mouse', async ({
  page,
}) => {
  const usb = await usbFixture(page, { mice: 1 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-mic');
  await connectFromChooser(page, usb);
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.locator('#scene').press('Enter');
  await expect(page.getByLabel('当前固定CPI')).toBeVisible();
  usb.setMouseTargets([2]);
  await page.getByRole('button', { name: '重新发现鼠标' }).click();
  const replacement = page.getByRole('dialog').getByRole('button', { name: /^GX Mouse/ });
  await expect(replacement).toHaveCount(1);
  await expect(page.getByLabel('当前固定CPI')).toHaveCount(0);
  await replacement.click();
  await expect(page.getByLabel('当前固定CPI')).toHaveText('800 DPI');
});
