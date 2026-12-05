import { createConfigurationService } from '@gx-gaming/configuration';
import {
  cloneMouseConfiguration,
  createDefaultConfiguration,
  equalMouseConfigurations,
  validateMouseConfiguration,
  type MouseButtonId,
  type MouseCapabilities,
  type MouseConfiguration,
} from '@gx-gaming/mouse-model';
import type { DeviceDefinition, DeviceSnapshot } from '@gx-gaming/device-contracts';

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

const falconConfiguration = createDefaultConfiguration(referenceCapabilities);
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

const vectorConfiguration = createDefaultConfiguration(compactCapabilities, 2000);
vectorConfiguration.activeProfileId = 'profile-2';
vectorConfiguration.profiles[1]!.settings.cpiStages =
  vectorConfiguration.profiles[1]!.settings.cpiStages.slice(0, 4);
vectorConfiguration.profiles[1]!.settings.activeCpiStage = 2;

const initialSnapshots: readonly DeviceSnapshot<MouseConfiguration, MouseCapabilities>[] = [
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

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function createReferenceMouse(
  snapshot: DeviceSnapshot<MouseConfiguration, MouseCapabilities>,
): DeviceDefinition<MouseConfiguration, MouseCapabilities> {
  const capabilities = structuredClone(snapshot.capabilities);
  const device = { ...snapshot.device };
  let persisted = cloneMouseConfiguration(snapshot.configuration);
  let temporary = cloneMouseConfiguration(persisted);
  let connected = false;
  let generation = 0;
  const assertConnected = (epoch = generation) => {
    if (!connected || epoch !== generation) throw new Error('Reference device is not connected');
  };
  const configuration = createConfigurationService(
    {
      async read(source) {
        assertConnected();
        return cloneMouseConfiguration(source === 'flash' ? persisted : temporary);
      },
      async apply(value: MouseConfiguration, options) {
        assertConnected();
        const epoch = generation;
        await delay(60);
        assertConnected(epoch);
        temporary = cloneMouseConfiguration(value);
        if (!options?.preview) persisted = cloneMouseConfiguration(value);
      },
      async commit(value: MouseConfiguration) {
        assertConnected();
        const epoch = generation;
        await delay(220);
        assertConnected(epoch);
        persisted = cloneMouseConfiguration(value);
        temporary = cloneMouseConfiguration(persisted);
        return cloneMouseConfiguration(persisted);
      },
    },
    (value: unknown): asserts value is MouseConfiguration =>
      validateMouseConfiguration(value, capabilities),
  );
  return {
    device,
    capabilities,
    configuration,
    isConfigurationEqual: equalMouseConfigurations,
    createDefaultConfiguration: () => createDefaultConfiguration(capabilities),
    async connect() {
      const epoch = ++generation;
      await delay(180);
      if (epoch !== generation) throw new Error('Connection superseded');
      temporary = cloneMouseConfiguration(persisted);
      connected = true;
    },
    async disconnect() {
      ++generation;
      connected = false;
      temporary = cloneMouseConfiguration(persisted);
    },
  };
}

/** Virtual reference devices: these identities are fixtures, not a production HID allowlist. */
export const createReferenceMouseDefinitions = () => initialSnapshots.map(createReferenceMouse);
