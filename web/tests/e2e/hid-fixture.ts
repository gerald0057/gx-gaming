import { expect, type Page } from '@playwright/test';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import {
  Command,
  decodeFrame,
  decodeRequest,
  encodeNotification,
  encodeResponse,
  encodeFrame,
  Flag,
} from '@gx-gaming/gx-protocol';

// Only the browser's native HID boundary is replaced. Discovery, binary requests,
// UID routing, RAM/Flash and the Vue UI all use the production code.
export async function usbFixture(page: Page, { direct = false, mice = 2 } = {}) {
  const productId = direct ? 0x1002 : 0x1000;
  const simulator = createGxSimulator();
  let channel: ReturnType<typeof simulator.openChannel> | undefined;
  let replies: number[][] = [];
  let opens = 0,
    choosers = 0;
  let choose = false;
  let mouseTargets = [1, 2].slice(0, mice);
  const commands = new Set<number>();
  await page.exposeFunction('receiverOpen', async () => {
    await channel?.close();
    channel = simulator.openChannel();
    channel.subscribe((report) => {
      const frame = decodeFrame(report.data);
      if (direct && frame.flags & Flag.NOTIFY) {
        frame.payload[0] = 0;
        replies.push(Array.from(encodeFrame(frame)));
      } else replies.push(Array.from(report.data));
    });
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
    if (!direct && request.command === Command.LIST_TARGETS) {
      const serials = ['GX83-DG-00000001', 'GX83-M1-00A4F21C', 'GX83-M2-009C71E2'];
      const targets = [0, ...mouseTargets].map((target) => ({
        target,
        kind: target === 0 ? 3 : 1,
        online: true,
        uid: new TextEncoder().encode(serials[target]),
      }));
      return [
        Array.from(
          encodeResponse(Command.LIST_TARGETS, frame.seq, targets.slice(request.args.startIndex)),
        ),
      ];
    }
    // The reference firmware exposes two mice behind a receiver. Address its first
    // mouse as target zero for the stand-alone USB fixture.
    if (direct) {
      if (request.target !== 0) throw new Error('Direct mouse received a routed request');
      frame.payload[0] = 1;
    }
    replies = [];
    await channel!.send({ type: 'output', id, data: encodeFrame(frame) });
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
      productName: pid === 0x1002 ? 'GX Mouse' : 'GX Receiver',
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
      async requestDevice({
        filters,
      }: {
        filters: Array<{
          vendorId?: number;
          productId?: number;
          usagePage?: number;
          usage?: number;
        }>;
      }) {
        if (
          !(await bridge.receiverChooser()) ||
          !filters.some(
            (f) =>
              (f.vendorId === undefined || f.vendorId === device.vendorId) &&
              (f.productId === undefined || f.productId === pid) &&
              (f.usagePage === undefined || f.usagePage === 0xff) &&
              (f.usage === undefined || f.usage === 1),
          )
        )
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
    setMouseTargets: (targets: (1 | 2)[]) => {
      mouseTargets = targets;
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

export async function connectFromChooser(page: Page, usb: Awaited<ReturnType<typeof usbFixture>>) {
  usb.choose();
  await page.getByRole('button', { name: '连接设备', exact: true }).first().click();
}

export async function connectedStudio(page: Page) {
  const usb = await usbFixture(page, { direct: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?device=gx-headset');
  await connectFromChooser(page, usb);
  await expect(page.locator('#model')).toHaveText('GX Mouse');
  await page.locator('#scene').press('Enter');
  await expect(page.getByLabel('灵敏度数值')).toBeVisible();
  return usb;
}
