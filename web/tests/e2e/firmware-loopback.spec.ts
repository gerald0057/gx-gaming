import { expect, test } from '@playwright/test';
import { exchangeNativeReport, openNativeFirmware } from '../../../tests/firmware/native-hid';

test('real C protocol3 prints browser SET, returns fixed GET, and reports unknown battery', async ({
  page,
}) => {
  const executable = process.env.GX_MOUSE_LOOPBACK_TOOL;
  test.skip(!executable, 'Requires the firmware native communication tool');
  const firmware = openNativeFirmware(executable!);
  try {
    await page.exposeFunction('cFirmwareExchange', async (id: number, bytes: number[]) => {
      if (id !== 0) throw new Error('Unexpected ReportID');
      return Array.from(await exchangeNativeReport(firmware.channel, Uint8Array.from(bytes)));
    });
    await page.addInitScript(() => {
      const bridge = window as unknown as {
        cFirmwareExchange(id: number, bytes: number[]): Promise<number[]>;
      };
      let authorized = false;
      const device = Object.assign(new EventTarget(), {
        opened: false,
        vendorId: 0xa700,
        productId: 0x1002,
        productName: 'GX Mouse USB Loopback',
        collections: [
          {
            usagePage: 0xff,
            usage: 1,
            inputReports: [{ reportId: 0 }],
            outputReports: [{ reportId: 0 }],
            featureReports: [],
            children: [],
          },
        ],
        async open() {
          this.opened = true;
        },
        async close() {
          this.opened = false;
        },
        async sendReport(id: number, data: Uint8Array) {
          const response = await bridge.cFirmwareExchange(id, Array.from(data));
          this.dispatchEvent(
            Object.assign(new Event('inputreport'), {
              reportId: 0,
              data: new DataView(Uint8Array.from(response).buffer),
            }),
          );
        },
      });
      const hid = Object.assign(new EventTarget(), {
        async getDevices() {
          return authorized ? [device] : [];
        },
        async requestDevice({
          filters,
        }: {
          filters: { vendorId?: number; productId?: number; usagePage?: number; usage?: number }[];
        }) {
          if (
            !filters.some(
              (filter) =>
                filter.vendorId === 0xa700 &&
                (filter.productId === undefined || filter.productId === 0x1002) &&
                (filter.usagePage === undefined || filter.usagePage === 0xff) &&
                (filter.usage === undefined || filter.usage === 1),
            )
          )
            return [];
          authorized = true;
          return [device];
        },
      });
      Object.defineProperty(navigator, 'hid', { value: hid, configurable: true });
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./?usb-loopback=1');
    await expect(page.locator('.loopback-banner')).toContainText('USB 通信联调');
    await page.getByRole('button', { name: '连接设备', exact: true }).click();
    await expect(page.getByRole('button', { name: '已连接 · 1' })).toBeVisible();
    await page.locator('#scene').press('Enter');
    await expect(page.getByText('设备已读取', { exact: true })).toBeVisible();
    await expect(page.getByLabel('写入方式')).toHaveCount(0);
    await expect(page.getByLabel('灵敏度数值')).toHaveCount(0);
    await page.getByRole('tab', { name: '灯光', exact: true }).click();
    await page.getByRole('button', { name: '呼吸', exact: true }).click();
    await page.getByLabel('亮度', { exact: true }).fill('80');
    await expect(page.getByText('命令已应答', { exact: true })).toBeVisible();
    await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('80');
    await page.getByRole('button', { name: '重新读取', exact: true }).click();
    await expect(page.getByLabel('亮度', { exact: true })).toHaveValue('75');
    expect(
      firmware.requests.some((frame) => frame[1] === 0x51 && frame[17] === 80 && frame[3] === 1),
    ).toBe(true);
    expect(firmware.requests.some((frame) => [0x10, 0x35, 0x54, 0x55].includes(frame[1]!))).toBe(
      false,
    );
    expect(firmware.stderr()).toContain('brightness=80');
    await page.getByRole('button', { name: /高级设置/ }).click();
    await page.getByRole('button', { name: /06 Device/ }).click();
    await expect(page.getByTestId('battery-status')).toContainText('电量未知');
    await expect(page.getByTestId('battery-status')).toContainText('充电状态未知');
    await page.screenshot({ path: '/tmp/gx-protocol3-c-desktop.png' });
  } finally {
    await firmware.close();
  }
});
