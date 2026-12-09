import { describe, expect, it, vi } from 'vitest';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import { createAppDriver, type ConnectionPresence } from '../../src/app/driver';
import { Command, decodeFrame, decodeResponse, encodeResponse } from '@gx-gaming/gx-protocol';
import type { ReportChannel } from '@gx-gaming/hid';
import type { HidDeviceDescriptor } from '@gx-gaming/hid/webhid';

const receiver: HidDeviceDescriptor = {
  id: 'usb:1',
  vendorId: 0xa700,
  productId: 0x1000,
  productName: 'GX Receiver',
  collections: [
    {
      usagePage: 0xff,
      usage: 1,
      inputReportIds: [0],
      outputReportIds: [0],
      featureReportIds: [],
      children: [],
    },
  ],
};
const keyboard = {
  ...receiver,
  id: 'usb:2',
  productId: 0x2001,
  productName: 'GX MK',
  collections: [],
};
const foreign = { ...receiver, id: 'other', vendorId: 0xffff };
const wrongEndpoint = {
  ...receiver,
  id: 'wrong',
  productId: 0x1002,
  productName: 'GX Mouse',
  collections: [],
};
const unknown = { ...keyboard, id: 'unknown', productName: 'Unknown' };

function setup(authorized: HidDeviceDescriptor[] = [], picked: HidDeviceDescriptor[] = []) {
  const simulator = createGxSimulator();
  const open = vi.fn(async () => simulator.openChannel());
  const requestDevices = vi.fn(async () => picked);
  const driver = createAppDriver({
    host: { supported: true, authorizedDevices: async () => authorized, requestDevices, open },
  });
  let presence!: ConnectionPresence;
  return {
    driver,
    requestDevices,
    open,
    simulator,
    initialize: () => driver.initialize((value) => (presence = value)),
    presence: () => presence,
  };
}

// Intercept firmware replies at the HID boundary so a failed GET_STATE still leaves the
// transport physically healthy. Only the driver's failure cleanup should release the link.
function singleMouseSources(initial: HidDeviceDescriptor[], failStateOnce = false) {
  let devices = initial;
  let rescan!: () => void;
  const closed = vi.fn<(id: string) => void>();
  const open = vi.fn(async (id: string): Promise<ReportChannel> => {
    const link = createGxSimulator().openChannel();
    return {
      ...link,
      subscribe: (listener) =>
        link.subscribe((report) => {
          const frame = decodeFrame(report.data);
          let data = report.data;
          if (frame.command === Command.LIST_TARGETS) {
            const targets = decodeResponse(Command.LIST_TARGETS, frame.payload);
            data = encodeResponse(
              Command.LIST_TARGETS,
              frame.seq,
              targets.filter((t) => t.target !== 2),
            );
          }
          if (frame.command === Command.GET_STATE && failStateOnce) {
            failStateOnce = false;
            data = encodeResponse(
              Command.GET_STATE,
              frame.seq,
              decodeResponse(Command.GET_STATE, frame.payload),
              6,
            );
          }
          listener({ ...report, data });
        }),
      async close() {
        await link.close();
        closed(id);
      },
    };
  });
  const driver = createAppDriver({
    host: {
      supported: true,
      open,
      requestDevices: async () => [],
      authorizedDevices: async () => devices,
      onDevicesChanged(listener) {
        rescan = listener;
        return () => {};
      },
    },
  });
  return {
    driver,
    closed,
    open,
    async scan(newDevices: HidDeviceDescriptor[]) {
      devices = newDevices;
      await rescan();
    },
  };
}

describe('supported device selection', () => {
  it('lists known sources without opening them and ignores foreign devices, wrong endpoints and unknown products', async () => {
    const t = setup([foreign, receiver, wrongEndpoint, keyboard, unknown]);
    try {
      await t.initialize();
      expect(t.presence().sources.map((s) => s.id)).toEqual([receiver.id, keyboard.id]);
      expect(t.presence().recognized.size).toBe(0);
      expect(t.open).not.toHaveBeenCalled();
      await expect(t.driver.connectSource(keyboard.id)).resolves.toMatchObject({
        kind: 'selected',
        product: 'gx-mk',
      });
      expect(t.presence().recognized.get(keyboard.id)).toBe('gx-mk');
      expect(t.open).not.toHaveBeenCalled();
      expect(t.driver.manager.getSnapshots()).toHaveLength(0);
    } finally {
      await t.driver.dispose();
    }
  });

  it('asks which supported source to use when one system selection returns several interfaces', async () => {
    const t = setup([], [receiver, keyboard, foreign]);
    try {
      await t.initialize();
      await expect(t.driver.pair()).resolves.toEqual({ kind: 'sources' });
      expect(t.presence().sources.map((s) => s.id)).toEqual([receiver.id, keyboard.id]);
      expect(t.open).not.toHaveBeenCalled();
      expect(t.driver.manager.getSnapshots()).toHaveLength(0);
      await t.driver.connectSource(keyboard.id);
      expect(t.presence().recognized.get(keyboard.id)).toBe('gx-mk');
    } finally {
      await t.driver.dispose();
    }
  });

  it('cancels the native chooser without any session or I/O', async () => {
    const t = setup();
    try {
      await t.initialize();
      await expect(t.driver.pair()).resolves.toEqual({ kind: 'cancelled' });
      expect(t.requestDevices).toHaveBeenCalledTimes(1);
      expect(t.open).not.toHaveBeenCalled();
      expect(t.driver.manager.getSnapshots()).toHaveLength(0);
    } finally {
      await t.driver.dispose();
    }
  });

  it.each([foreign, wrongEndpoint, unknown])(
    'refuses unsupported native selection $id before opening',
    async (device) => {
      const t = setup([], [device]);
      try {
        await t.initialize();
        await expect(t.driver.pair()).rejects.toThrow();
        expect(t.open).not.toHaveBeenCalled();
        expect(t.driver.manager.getSnapshots()).toHaveLength(0);
      } finally {
        await t.driver.dispose();
      }
    },
  );

  it('releases a single-mouse connection after failed initial read, then allows an explicit retry', async () => {
    const t = singleMouseSources([receiver], true);
    try {
      await t.driver.initialize();
      await expect(t.driver.connectSource(receiver.id)).rejects.toThrow();
      expect(t.closed).toHaveBeenCalledWith(receiver.id);
      expect(t.driver.manager.getSnapshots()).toHaveLength(0);
      await t.scan([]);
      await t.scan([receiver]);
      expect(t.open).toHaveBeenCalledTimes(1);
      await expect(t.driver.connectSource(receiver.id)).resolves.toMatchObject({
        kind: 'selected',
      });
      expect(t.open).toHaveBeenCalledTimes(2);
      expect(t.driver.manager.getSnapshots().map((s) => s.connectionState)).toEqual(['ready']);
    } finally {
      await t.driver.dispose();
    }
  });

  it('releases a second source reporting the same UID and keeps the original ready session', async () => {
    const other = { ...receiver, id: 'usb:same-mouse-via-other-link' };
    const t = singleMouseSources([receiver, other]);
    try {
      await t.driver.initialize();
      await t.driver.connectSource(receiver.id);
      const original = t.driver.manager.getSnapshots()[0]!;
      const session = t.driver.manager.getSession(original.device.uid)!;
      await expect(t.driver.connectSource(other.id)).rejects.toThrow();
      expect(t.closed).toHaveBeenCalledWith(other.id);
      expect(t.closed).not.toHaveBeenCalledWith(receiver.id);
      expect(t.driver.manager.getSession(original.device.uid)).toBe(session);
      await session.refreshConfiguration();
      expect(session.getSnapshot().connectionState).toBe('ready');
      await t.scan([receiver]);
      await t.scan([receiver, other]);
      expect(t.open).toHaveBeenCalledTimes(2);
    } finally {
      await t.driver.dispose();
    }
  });
  it('reopens a previously selected source after a rapid unplug and replug', async () => {
    const t = singleMouseSources([receiver]);
    try {
      await t.driver.initialize();
      await t.driver.connectSource(receiver.id);
      const [original] = t.driver.manager.getSnapshots();
      const channel = await t.open.mock.results[0]!.value;
      await channel.close();
      const unplugged = t.scan([]);
      const replugged = t.scan([receiver]);
      await Promise.all([unplugged, replugged]);
      expect(t.open).toHaveBeenCalledTimes(2);
      expect(t.driver.manager.getSnapshots()).toMatchObject([
        { device: { uid: original!.device.uid }, connectionState: 'ready' },
      ]);
    } finally {
      await t.driver.dispose();
    }
  });
  it('opens only the chosen mouse and discards local command input on rediscovery', async () => {
    const t = setup([], [receiver]);
    try {
      await t.initialize();
      await expect(t.driver.pair()).resolves.toEqual({ kind: 'targets' });
      const [first, second] = t.presence().targetChoices;
      expect(first!.id).not.toBe(second!.id);
      expect(t.driver.manager.getSnapshots()).toHaveLength(0);
      await t.driver.selectTarget(receiver.id, first!.id);
      expect(t.driver.manager.getSnapshots().map((s) => s.device.uid)).toEqual([first!.id]);
      const previous = t.driver.manager.getSession(first!.id)!;
      const draft = previous.getSnapshot().configuration;
      draft.profiles[0]!.settings.lighting.brightness = 80;
      await previous.updateConfiguration(draft);
      expect(previous.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        80,
      );
      await t.driver.connectSource(receiver.id);
      await t.driver.selectTarget(receiver.id, second!.id);
      expect(t.driver.manager.getSession(second!.id)!.getSnapshot().dirty).toBe(false);
      await t.driver.rediscover();
      const recovered = t.driver.manager.getSession(first!.id)!;
      expect(recovered).not.toBe(previous);
      expect(recovered.getSnapshot().dirty).toBe(false);
      expect(recovered.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        75,
      );
      expect(recovered.getSnapshot().commandAcknowledged).toBe(false);
    } finally {
      await t.driver.dispose();
    }
  });
});
