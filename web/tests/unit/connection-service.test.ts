import { describe, expect, it, vi } from 'vitest';
import { Command, decodeFrame, encodeResponse } from '@gx-gaming/gx-protocol';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import { createAppDriver, defaultConnectionSettings } from '../../src/app/driver';

describe('explicit configurable WebHID connection', () => {
  it('rescans a reconnect arriving before the previous discovery finishes publishing', async () => {
    const device = {
      id: 'receiver',
      vendorId: 0xa700,
      productId: 0x1002,
      productName: 'Receiver',
      collections: [
        {
          usagePage: 255,
          usage: 1,
          inputReportIds: [0],
          outputReportIds: [0],
          featureReportIds: [],
          children: [],
        },
      ],
    };
    let attached = true;
    let notify = () => {};
    let disconnect = () => {};
    let opens = 0;
    let raced = false;
    const errors: string[] = [];
    const driver = createAppDriver({
      demo: false,
      host: {
        supported: true,
        async requestDevices() {
          return [];
        },
        async authorizedDevices() {
          return attached ? [device] : [];
        },
        onDevicesChanged(fn) {
          notify = fn;
          return () => {};
        },
        async open() {
          opens++;
          const simulator = createGxSimulator();
          const channel = simulator.openChannel();
          const inputs = new Set<
            (report: { type: 'input'; id: number; data: Uint8Array }) => void
          >();
          channel.subscribe((report) => {
            for (const fn of inputs) fn({ ...report, type: 'input' });
          });
          const offs = new Set<() => void>();
          disconnect = () => {
            for (const fn of offs) fn();
          };
          return {
            ...channel,
            async send(report) {
              const frame = decodeFrame(report.data);
              if (frame.command === Command.LIST_TARGETS) {
                for (const fn of inputs)
                  fn({
                    type: 'input',
                    id: 0,
                    data: encodeResponse(Command.LIST_TARGETS, frame.seq, []),
                  });
              } else await channel.send(report);
            },
            subscribe(fn) {
              inputs.add(fn);
              return () => {
                inputs.delete(fn);
              };
            },
            onDisconnect(fn) {
              const callback = () => fn('unplugged');
              offs.add(callback);
              return () => {
                offs.delete(callback);
              };
            },
          };
        },
      },
    });
    try {
      await driver.initialize(
        undefined,
        (error) => errors.push(error),
        (_items, waiting) => {
          if (!waiting || raced) return;
          raced = true;
          // attach publishes before its opening promise settles. Mimic the browser's
          // next HID event at that exact boundary, without using a timing delay.
          queueMicrotask(() => {
            attached = false;
            disconnect();
            notify();
            attached = true;
            notify();
          });
        },
      );
      await vi.waitFor(() => expect(opens).toBe(2));
      await vi.waitFor(() => expect(driver.waitingForTargets).toBe(true));
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
  it('uses configured USB filters and adds routed devices without confusing catalog IDs and UIDs', async () => {
    const simulator = createGxSimulator();
    const settings = {
      ...defaultConnectionSettings(),
      vendorId: 0x1234,
      productId: 0x5678,
      usagePage: 0xff01,
      usage: 2,
    };
    let filters: unknown;
    const host = {
      supported: true,
      async requestDevices(value: unknown) {
        filters = value;
        return [
          {
            id: 'usb:1',
            vendorId: 0x1234,
            productId: 0x5678,
            productName: 'Custom Mouse',
            collections: [
              {
                usagePage: 0xff01,
                usage: 2,
                inputReportIds: [0],
                outputReportIds: [0],
                featureReportIds: [],
                children: [],
              },
            ],
          },
        ];
      },
      async open() {
        return simulator.openChannel();
      },
    };
    const driver = createAppDriver({ host, demo: false });
    try {
      await driver.initialize();
      expect(driver.manager.getSnapshots()).toHaveLength(0);
      await driver.pair(settings);
      expect(filters).toEqual([
        { vendorId: 0x1234, productId: 0x5678, usagePage: 0xff01, usage: 2 },
      ]);
      const snapshots = driver.manager.getSnapshots();
      expect(snapshots).toHaveLength(2);
      expect(
        snapshots.every((s) => s.connectionState === 'ready' && s.device.source === 'hid'),
      ).toBe(true);
      expect(snapshots[0]!.device.id).not.toBe(snapshots[0]!.device.uid);
      const draft = snapshots[0]!.configuration;
      draft.profiles[0]!.settings.reportRate = 500;
      await driver.manager.getSession(snapshots[0]!.device.uid)!.updateConfiguration(draft);
      expect(driver.manager.getSnapshots()[0]!.dirty).toBe(false);
    } finally {
      await driver.dispose();
    }
  });

  it('rejects duplicate controls before opening the device chooser', async () => {
    let requested = false;
    const driver = createAppDriver({
      host: {
        supported: true,
        async requestDevices() {
          requested = true;
          return [];
        },
        async open() {
          throw new Error('Must not open');
        },
      },
      demo: false,
    });
    try {
      const value = defaultConnectionSettings();
      value.controls.right = value.controls.left;
      await expect(driver.pair(value)).rejects.toThrow(/control/i);
      expect(requested).toBe(false);
    } finally {
      await driver.dispose();
    }
  });

  it('rejects a mismatched HID endpoint without creating a session', async () => {
    const driver = createAppDriver({
      host: {
        supported: true,
        async requestDevices() {
          return [
            {
              id: 'other',
              vendorId: 0xa700,
              productId: 0x1002,
              productName: 'Wrong endpoint',
              collections: [],
            },
          ];
        },
        async open() {
          throw new Error('Endpoint must be checked before open');
        },
      },
      demo: false,
    });
    try {
      await expect(driver.pair(defaultConnectionSettings())).rejects.toThrow(/endpoint/i);
      expect(driver.manager.getSnapshots()).toHaveLength(0);
    } finally {
      await driver.dispose();
    }
  });
  it('discards protocol3 local test input on re-pair without replaying it', async () => {
    const simulator = createGxSimulator();
    const host = {
      supported: true,
      async requestDevices() {
        return [
          {
            id: 'same-usb',
            vendorId: 0xa700,
            productId: 0x1002,
            productName: 'Reconnect',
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
          },
        ];
      },
      async open() {
        return simulator.openChannel();
      },
    };
    const driver = createAppDriver({ host, demo: false });
    try {
      const [uid] = await driver.pair(defaultConnectionSettings());
      const previous = driver.manager.getSession(uid!)!;

      const value = previous.getSnapshot().configuration;
      value.profiles[0]!.settings.reportRate = 500;
      await previous.updateConfiguration(value);
      simulator.powerCycle();
      await driver.pair(defaultConnectionSettings());
      const recovered = driver.manager.getSession(uid!)!;
      expect(recovered.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(1000);
      expect(recovered.getSnapshot().deviceConfiguration!.profiles[0]!.settings.reportRate).toBe(
        1000,
      );
      expect(recovered.getSnapshot().dirty).toBe(false);
      await expect(recovered.saveConfiguration()).rejects.toThrow(/storage/);
      expect(recovered.getSnapshot().deviceConfiguration!.profiles[0]!.settings.reportRate).toBe(
        1000,
      );
    } finally {
      await driver.dispose();
    }
  });
});
