import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { cloneMouseConfiguration, createDefaultConfiguration } from './mouse-configuration';
import type { MouseConfiguration, MouseDeviceSession } from './models';
import type { DeviceTransport } from '../transport/device-transport';

export interface DeviceRegistry {
  sessions: Ref<MouseDeviceSession[]>;
  connectedCount: ComputedRef<number>;
  initialize: () => Promise<void>;
  updateMouseConfiguration: (deviceId: string, configuration: MouseConfiguration) => Promise<void>;
  saveMouseConfiguration: (deviceId: string) => Promise<void>;
}

const createConnectingSession = (transport: DeviceTransport): MouseDeviceSession => ({
  device: { ...transport.descriptor },
  capabilities: {
    cpi: { min: 100, max: 100, step: 100, maxStages: 1, independentAxes: false },
    reportRates: [],
    profileCount: 0,
    buttonIds: [],
    rgbZoneCount: 0,
    lightingEffects: [],
    sensor: {
      liftOffDistances: [],
      motionSync: false,
      angleSnapping: false,
      rippleControl: false,
      debounce: { min: 0, max: 0, step: 1 },
    },
    macros: {
      maxCount: 0,
      maxActionsPerMacro: 0,
      totalStorageBytes: 0,
      repeatModes: [],
    },
    onboardStorageBytes: 0,
  },
  configuration: createDefaultConfiguration([], 1, 125),
  connectionState: 'connecting',
  dirty: false,
  saving: false,
  errorMessage: '',
});

export const createDeviceRegistry = (transports: DeviceTransport[]): DeviceRegistry => {
  const sessions = ref<MouseDeviceSession[]>(transports.map(createConnectingSession));
  const transportsById = new Map(
    transports.map((transport) => [transport.descriptor.id, transport]),
  );

  const findSession = (deviceId: string): MouseDeviceSession => {
    const session = sessions.value.find(({ device }) => device.id === deviceId);
    if (!session) {
      throw new Error(`Unknown device session: ${deviceId}`);
    }
    return session;
  };

  const initialize = async (): Promise<void> => {
    await Promise.all(
      transports.map(async (transport) => {
        const session = findSession(transport.descriptor.id);
        session.connectionState = 'connecting';
        session.errorMessage = '';

        try {
          const snapshot = await transport.connect();
          session.device = { ...snapshot.device };
          session.capabilities = {
            ...snapshot.capabilities,
            cpi: { ...snapshot.capabilities.cpi },
            reportRates: [...snapshot.capabilities.reportRates],
            buttonIds: [...snapshot.capabilities.buttonIds],
            lightingEffects: [...snapshot.capabilities.lightingEffects],
            sensor: {
              ...snapshot.capabilities.sensor,
              liftOffDistances: [...snapshot.capabilities.sensor.liftOffDistances],
              debounce: { ...snapshot.capabilities.sensor.debounce },
            },
            macros: {
              ...snapshot.capabilities.macros,
              repeatModes: [...snapshot.capabilities.macros.repeatModes],
            },
          };
          session.configuration = cloneMouseConfiguration(snapshot.configuration);
          session.connectionState = 'ready';
        } catch (error) {
          session.connectionState = 'error';
          session.errorMessage = error instanceof Error ? error.message : 'Unable to connect.';
        }
      }),
    );
  };

  const updateMouseConfiguration = async (
    deviceId: string,
    configuration: MouseConfiguration,
  ): Promise<void> => {
    const session = findSession(deviceId);
    const transport = transportsById.get(deviceId);
    if (!transport) {
      throw new Error(`Missing transport for device: ${deviceId}`);
    }

    session.configuration = cloneMouseConfiguration(configuration);
    session.dirty = true;
    await transport.applyMouseConfiguration(configuration);
  };

  const saveMouseConfiguration = async (deviceId: string): Promise<void> => {
    const session = findSession(deviceId);
    const transport = transportsById.get(deviceId);
    if (!transport || !session.dirty) {
      return;
    }

    session.saving = true;
    try {
      session.configuration = cloneMouseConfiguration(
        await transport.commitMouseConfiguration(session.configuration),
      );
      session.dirty = false;
    } finally {
      session.saving = false;
    }
  };

  return {
    sessions,
    connectedCount: computed(
      () => sessions.value.filter(({ connectionState }) => connectionState === 'ready').length,
    ),
    initialize,
    updateMouseConfiguration,
    saveMouseConfiguration,
  };
};
