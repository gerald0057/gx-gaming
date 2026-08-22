import { cloneMouseConfiguration, createDefaultConfiguration } from '../device/mouse-configuration';
import type {
  DeviceSnapshot,
  MouseButtonId,
  MouseCapabilities,
  MouseConfiguration,
} from '../device/models';
import type { DeviceTransport } from './device-transport';

const fiveButtonLayout: readonly MouseButtonId[] = ['left', 'right', 'middle', 'back', 'forward'];

const referenceCapabilities: MouseCapabilities = {
  cpi: {
    min: 100,
    max: 32_000,
    step: 50,
    maxStages: 5,
    independentAxes: true,
  },
  reportRates: [125, 250, 500, 1000, 2000, 4000, 8000],
  profileCount: 5,
  buttonIds: fiveButtonLayout,
  rgbZoneCount: 1,
  lightingEffects: ['off', 'static', 'breathing', 'spectrum', 'reactive'],
  sensor: {
    liftOffDistances: [1, 2, 3],
    motionSync: true,
    angleSnapping: true,
    rippleControl: true,
    debounce: { min: 0, max: 20, step: 1 },
  },
  macros: {
    maxCount: 16,
    maxActionsPerMacro: 64,
    totalStorageBytes: 8192,
    repeatModes: ['once', 'count', 'while-pressed', 'toggle'],
  },
  onboardStorageBytes: 32_768,
};

const compactCapabilities: MouseCapabilities = {
  ...referenceCapabilities,
  cpi: {
    min: 100,
    max: 26_000,
    step: 100,
    maxStages: 4,
    independentAxes: false,
  },
  reportRates: [125, 500, 1000, 2000],
  profileCount: 3,
  lightingEffects: ['off', 'static', 'breathing'],
  sensor: {
    liftOffDistances: [1, 2],
    motionSync: true,
    angleSnapping: false,
    rippleControl: false,
    debounce: { min: 2, max: 12, step: 1 },
  },
  macros: {
    maxCount: 8,
    maxActionsPerMacro: 32,
    totalStorageBytes: 4096,
    repeatModes: ['once', 'count', 'while-pressed'],
  },
  onboardStorageBytes: 16_384,
};

const falconConfiguration = createDefaultConfiguration(
  fiveButtonLayout,
  referenceCapabilities.profileCount,
);
falconConfiguration.macros = [
  {
    id: 'macro-quick-command',
    name: 'Quick Command',
    repeatMode: 'once',
    repeatCount: 1,
    actions: [
      { id: 'action-1', type: 'key-down', value: 'KeyR' },
      { id: 'action-2', type: 'delay', value: 40 },
      { id: 'action-3', type: 'key-up', value: 'KeyR' },
    ],
  },
];

const vectorConfiguration = createDefaultConfiguration(
  fiveButtonLayout,
  compactCapabilities.profileCount,
  2000,
);
vectorConfiguration.activeProfileId = 'profile-2';
vectorConfiguration.profiles[1]!.settings.cpiStages =
  vectorConfiguration.profiles[1]!.settings.cpiStages.slice(0, 4);
vectorConfiguration.profiles[1]!.settings.activeCpiStage = 2;

const initialSnapshots: readonly DeviceSnapshot[] = [
  {
    device: {
      id: 'gx-m1-falcon',
      uid: 'GX83-M1-00A4F21C',
      serialNumber: 'M1A42608137',
      kind: 'mouse',
      name: 'GX Falcon',
      model: 'GX-M1',
      sku: 'GX-M1-BK-8K',
      firmwareVersion: '0.3.0-mock',
      hardwareVersion: 'A2',
      bootloaderVersion: '1.1.0',
      protocolVersion: '1.0',
      schemaVersion: 2,
      usbVid: 0x32c9,
      usbPid: 0x1001,
      connectionMode: 'wired',
      available: true,
    },
    capabilities: referenceCapabilities,
    configuration: falconConfiguration,
  },
  {
    device: {
      id: 'gx-m2-vector',
      uid: 'GX83-M2-009C71E2',
      serialNumber: 'M2W42603102',
      kind: 'mouse',
      name: 'GX Vector',
      model: 'GX-M2W',
      sku: 'GX-M2W-WH-2K',
      firmwareVersion: '0.2.1-mock',
      hardwareVersion: 'B1',
      bootloaderVersion: '1.0.4',
      protocolVersion: '1.0',
      schemaVersion: 2,
      usbVid: 0x32c9,
      usbPid: 0x1002,
      connectionMode: 'wireless-2.4g',
      available: true,
    },
    capabilities: compactCapabilities,
    configuration: vectorConfiguration,
  },
];

const cloneCapabilities = (capabilities: MouseCapabilities): MouseCapabilities => ({
  ...capabilities,
  cpi: { ...capabilities.cpi },
  reportRates: [...capabilities.reportRates],
  buttonIds: [...capabilities.buttonIds],
  lightingEffects: [...capabilities.lightingEffects],
  sensor: {
    ...capabilities.sensor,
    liftOffDistances: [...capabilities.sensor.liftOffDistances],
    debounce: { ...capabilities.sensor.debounce },
  },
  macros: {
    ...capabilities.macros,
    repeatModes: [...capabilities.macros.repeatModes],
  },
});

const cloneSnapshot = (snapshot: DeviceSnapshot): DeviceSnapshot => ({
  device: { ...snapshot.device },
  capabilities: cloneCapabilities(snapshot.capabilities),
  configuration: cloneMouseConfiguration(snapshot.configuration),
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
    await delay(60);
    this.snapshot.configuration = cloneMouseConfiguration(configuration);
  }

  async commitMouseConfiguration(configuration: MouseConfiguration): Promise<MouseConfiguration> {
    this.assertConnected();
    await delay(220);
    this.snapshot.configuration = cloneMouseConfiguration(configuration);
    return cloneMouseConfiguration(this.snapshot.configuration);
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
