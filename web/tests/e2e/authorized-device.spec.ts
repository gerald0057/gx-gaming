import { expect, test, type Page } from '@playwright/test';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import {
  Command,
  decodeFrame,
  decodeRequest,
  encodeNotification,
  encodeResponse,
} from '@gx-gaming/gx-protocol';

// Only the browser's native HID boundary is replaced. Discovery, binary requests,
// UID routing, RAM/Flash and the Vue UI all use the production code.
async function receiver(page: Page, { productId = 0x1002, initiallyEmpty = false } = {}) {
  const simulator = createGxSimulator();
  let channel: ReturnType<typeof simulator.openChannel> | undefined;
  let replies: number[][] = [];
  let opens = 0,
    choosers = 0;
  let empty = initiallyEmpty,
    choose = false;
  const commands = new Set<number>();
  await page.exposeFunction('receiverOpen', async () => {
    await channel?.close();
    channel = simulator.openChannel();
    channel.subscribe((report) => replies.push(Array.from(report.data)));
    opens++;
  });
  await page.exposeFunction('receiverChooser', () => {
    choosers++;
    const accepted = choose;
    choose = false;
    return accepted;
  });
  await page.exposeFunction('receiverExchange', async (id: number, bytes: number[]) => {
    const frame = decodeFrame(Uint8Array.from(bytes));
    const request = decodeRequest(frame);
    commands.add(request.command);
    if (empty && request.command === Command.LIST_TARGETS) {
      const self = {
        target: 0,
        kind: 3,
        online: true,
        uid: new TextEncoder().encode('GX83-DG-00000001'),
      };
      return [
        Array.from(
          encodeResponse(
            Command.LIST_TARGETS,
            frame.seq,
            request.args.startIndex === 0 ? [self] : [],
          ),
        ),
      ];
    }
    replies = [];
    await channel!.send({ type: 'output', id, data: Uint8Array.from(bytes) });
    return replies;
  });
  await page.addInitScript((pid) => {
    const bridge = window as unknown as {
      receiverOpen(): Promise<void>;
      receiverExchange(id: number, bytes: number[]): Promise<number[][]>;
      receiverChooser(): Promise<boolean>;
    };
    const hid = new EventTarget();
    const device = Object.assign(new EventTarget(), {
      opened: false,
      vendorId: 0xa700,
      productId: pid,
      productName: 'GX Receiver',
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
        await bridge.receiverOpen();
        this.opened = true;
      },
      async close() {
        this.opened = false;
      },
      async sendReport(id: number, data: Uint8Array) {
        for (const bytes of await bridge.receiverExchange(id, Array.from(data))) {
          this.dispatchEvent(
            Object.assign(new Event('inputreport'), {
              reportId: 0,
              data: new DataView(Uint8Array.from(bytes).buffer),
            }),
          );
        }
      },
    });
    const unrelated = {
      ...device,
      vendorId: 0xffff,
      async open() {
        throw new Error('Unrelated device opened');
      },
    };
    Object.assign(hid, {
      async getDevices() {
        return sessionStorage.getItem('attached') ? [unrelated, device] : [unrelated];
      },
      async requestDevice({ filters }: { filters: Array<{ productId: number }> }) {
        if (!(await bridge.receiverChooser()) || !filters.some((f) => f.productId === pid))
          return [];
        sessionStorage.setItem('attached', '1');
        return [device];
      },
    });
    Object.defineProperty(navigator, 'hid', { value: hid, configurable: true });
    document.addEventListener('test-plug', () => {
      sessionStorage.setItem('attached', '1');
      hid.dispatchEvent(Object.assign(new Event('connect'), { device }));
    });
    document.addEventListener('test-unplug', () => {
      sessionStorage.removeItem('attached');
      hid.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
    });
    document.addEventListener('test-targets', (event) => {
      const data = new DataView(Uint8Array.from((event as CustomEvent<number[]>).detail).buffer);
      device.dispatchEvent(Object.assign(new Event('inputreport'), { reportId: 0, data }));
    });
  }, productId);
  return {
    choose: () => {
      choose = true;
    },
    enableMice: () => {
      empty = false;
    },
    commands,
    opens: () => opens,
    choosers: () => choosers,
    plug: () => page.evaluate(() => document.dispatchEvent(new Event('test-plug'))),
    unplug: () => page.evaluate(() => document.dispatchEvent(new Event('test-unplug'))),
    targetsChanged: () =>
      page.evaluate(
        (bytes) => document.dispatchEvent(new CustomEvent('test-targets', { detail: bytes })),
        Array.from(
          encodeNotification({ command: Command.TARGETS_CHANGED, target: 0, data: undefined }),
        ),
      ),
  };
}

test('keeps the verified A700:1000 receiver visible without a mouse and rediscovers later targets', async ({
  page,
}) => {
  const usb = await receiver(page, { productId: 0x1000, initiallyEmpty: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-mic');
  await page.getByRole('button', { name: '连接设备' }).click();
  await page.getByText('连接参数与按键布局').click();
  await page.getByLabel('Product ID (hex)').fill('1000');
  usb.choose();
  await page.getByRole('button', { name: '连接鼠标或接收器' }).click();
  const waiting = page.getByRole('button', { name: '接收器已连接 · 等待鼠标' });
  await expect(waiting).toBeVisible();
  await expect(page.locator('#model')).toHaveText('GX Mic');
  await waiting.click();
  await page.getByRole('button', { name: '连接鼠标或接收器' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '关闭连接设置' }).click();
  await page.reload();
  await expect(waiting).toBeVisible();
  expect(usb.choosers()).toBe(2);
  expect(usb.commands).toEqual(
    new Set([Command.GET_PROTOCOL_VERSION, Command.GET_INFO, Command.LIST_TARGETS]),
  );
  await usb.unplug();
  await expect(page.getByRole('button', { name: '连接设备', exact: true })).toBeVisible();
  await usb.plug();
  await expect(waiting).toBeVisible();
  usb.enableMice();
  await usb.targetsChanged();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
});

test('authorized receiver rotates on recognition and reconnect, never steals manual navigation on refresh', async ({
  page,
}) => {
  const usb = await receiver(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-headset');
  const title = page.locator('#model');
  await expect(title).toHaveText('GX Headset');
  await usb.plug();
  await usb.plug();
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
  await expect(title).toHaveText('GX Mouse');
  expect(usb.opens()).toBe(1);
  await page.getByRole('button', { name: 'Show GX MK' }).click();
  await usb.plug();
  await expect(title).toHaveText('GX MK');
  expect(usb.opens()).toBe(1);
  await page.reload(); // already authorized at startup
  await expect(title).toHaveText('GX Mouse');
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
  await page.locator('#scene').press('Enter');
  const instance = page.getByLabel('当前设备', { exact: true });
  const second = await instance.getByRole('option').last().getAttribute('value');
  await instance.selectOption(second!);
  await page.getByLabel('写入方式').selectOption('preview');
  await page.getByRole('button', { name: '3,200', exact: true }).click();
  await expect(page.getByText('待保存', { exact: true })).toBeVisible();
  await usb.unplug();
  await expect(page.getByText('等待此设备连接', { exact: false }).last()).toBeVisible();
  await expect(page.getByLabel('灵敏度数值')).toHaveCount(0);
  await usb.plug();
  await expect(page.getByLabel('灵敏度数值')).toHaveValue('3200');
  await expect(instance).toHaveValue(second!);
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: 'Show GX Mic' }).click();
  await expect(title).toHaveText('GX Mic');
  await usb.targetsChanged();
  await expect(title).toHaveText('GX Mouse');
  await expect(page.getByRole('button', { name: '设备连接 · 2' })).toBeVisible();
  expect(usb.choosers()).toBe(0);
});

test('pairs a USB-named GX MK for local preview and recognizes it again at startup', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const keyboard = {
      vendorId: 0xa700,
      productId: 0x2001,
      productName: 'GX MK',
      collections: [],
      open() {
        throw new Error('A local keyboard preview must not open an HID channel');
      },
    };
    const hid = Object.assign(new EventTarget(), {
      async getDevices() {
        return sessionStorage.getItem('keyboard') ? [keyboard] : [];
      },
      async requestDevice({ filters }: { filters: { vendorId: number; productId?: number }[] }) {
        const match = filters.some(
          (f) =>
            f.vendorId === keyboard.vendorId &&
            (f.productId === undefined || f.productId === keyboard.productId),
        );
        if (!match) return [];
        sessionStorage.setItem('keyboard', '1');
        return [keyboard];
      },
    });
    Object.defineProperty(navigator, 'hid', { value: hid });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-mic');
  await page.getByRole('button', { name: '连接设备' }).click();
  await page.getByRole('button', { name: '识别键盘或音频设备' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#model')).toHaveText('GX MK');
  await page.locator('#scene').press('Enter');
  await expect(page.getByText('USB 已识别 · GX MK')).toBeVisible();
  await expect(page.getByText('浏览器本地预览')).toBeVisible();
  await page.getByRole('tab', { name: '灯光' }).click();
  await page.getByRole('slider', { name: '亮度' }).fill('45');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: 'Show GX Mouse' }).click();
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.reload();
  await expect(page.locator('#model')).toHaveText('GX MK');
});
