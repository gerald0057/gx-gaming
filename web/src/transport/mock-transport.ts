import type { DeviceSnapshot, MouseConfiguration } from '../device/models';
import type { DeviceTransport } from './device-transport';

const initialSnapshots: readonly DeviceSnapshot[] = [
  {
    device: {
      id: 'gx-m1-falcon',
      kind: 'mouse',
      name: 'GX Falcon',
      model: 'GX-M1',
      firmwareVersion: '0.1.0-mock',
      available: true,
    },
    capabilities: {
      cpi: {
        min: 100,
        max: 26_000,
        step: 100,
      },
      reportRates: [125, 250, 500, 1000],
      profileCount: 4,
      buttonCount: 6,
    },
    configuration: {
      cpi: 1600,
      reportRate: 1000,
      activeProfile: 1,
    },
  },
  {
    device: {
      id: 'gx-m2-vector',
      kind: 'mouse',
      name: 'GX Vector',
      model: 'GX-M2W',
      firmwareVersion: '0.2.1-mock',
      available: true,
    },
    capabilities: {
      cpi: {
        min: 100,
        max: 32_000,
        step: 100,
      },
      reportRates: [125, 500, 1000, 2000],
      profileCount: 5,
      buttonCount: 8,
    },
    configuration: {
      cpi: 800,
      reportRate: 2000,
      activeProfile: 2,
    },
  },
];

const cloneConfiguration = (configuration: MouseConfiguration): MouseConfiguration => ({
  cpi: configuration.cpi,
  reportRate: configuration.reportRate,
  activeProfile: configuration.activeProfile,
});

const cloneSnapshot = (snapshot: DeviceSnapshot): DeviceSnapshot => ({
  device: { ...snapshot.device },
  capabilities: {
    cpi: { ...snapshot.capabilities.cpi },
    reportRates: [...snapshot.capabilities.reportRates],
    profileCount: snapshot.capabilities.profileCount,
    buttonCount: snapshot.capabilities.buttonCount,
  },
  configuration: cloneConfiguration(snapshot.configuration),
});

const delay = (duration: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, duration));

export class MockTransport implements DeviceTransport {
  private connected = false;
  private snapshot: DeviceSnapshot;

  constructor(snapshot: DeviceSnapshot = initialSnapshots[0]!) {
    this.snapshot = cloneSnapshot(snapshot);
  }

  get descriptor() {
    return { ...this.snapshot.device };
  }

  async connect(): Promise<DeviceSnapshot> {
    await delay(180);
    this.connected = true;
    return cloneSnapshot(this.snapshot);
  }

  async applyMouseConfiguration(configuration: MouseConfiguration): Promise<void> {
    this.assertConnected();
    await delay(80);
    this.snapshot.configuration = cloneConfiguration(configuration);
  }

  async commitMouseConfiguration(configuration: MouseConfiguration): Promise<MouseConfiguration> {
    this.assertConnected();
    await delay(220);
    this.snapshot.configuration = cloneConfiguration(configuration);
    return cloneConfiguration(this.snapshot.configuration);
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  private assertConnected(): void {
    if (!this.connected) {
      throw new Error('Mock device is not connected.');
    }
  }
}

export const createMockTransports = (): DeviceTransport[] =>
  initialSnapshots.map((snapshot) => new MockTransport(snapshot));
