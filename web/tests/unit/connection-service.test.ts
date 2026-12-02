import { describe, expect, it } from 'vitest';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import { createAppDriver, defaultConnectionSettings } from '../../src/app/driver';

describe('explicit configurable WebHID connection', () => {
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
  it('restores a disconnected UID draft on re-pair without replaying it to the device', async () => {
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
      previous.setWriteMode('preview');
      const value = previous.getSnapshot().configuration;
      value.profiles[0]!.settings.reportRate = 500;
      await previous.updateConfiguration(value);
      simulator.powerCycle();
      await driver.pair(defaultConnectionSettings());
      const recovered = driver.manager.getSession(uid!)!;
      expect(recovered.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(500);
      expect(recovered.getSnapshot().deviceConfiguration!.profiles[0]!.settings.reportRate).toBe(
        1000,
      );
      expect(recovered.getSnapshot().dirty).toBe(true);
      await recovered.saveConfiguration();
      expect(recovered.getSnapshot().deviceConfiguration!.profiles[0]!.settings.reportRate).toBe(
        500,
      );
    } finally {
      await driver.dispose();
    }
  });
});
