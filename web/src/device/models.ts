export type DeviceKind = 'mouse' | 'keyboard' | 'wireless-mic' | 'headset';

export type ConnectionState = 'connecting' | 'ready' | 'disconnected' | 'error';

export interface DeviceSummary {
  id: string;
  kind: DeviceKind;
  name: string;
  model: string;
  firmwareVersion: string;
  available: boolean;
}

export interface DeviceCatalogItem {
  kind: DeviceKind;
  index: string;
  title: string;
  subtitle: string;
  capabilityLabel: string;
  status: 'available' | 'planned';
}

export interface MouseCapabilities {
  cpi: {
    min: number;
    max: number;
    step: number;
  };
  reportRates: readonly number[];
  profileCount: number;
  buttonCount: number;
}

export interface MouseConfiguration {
  cpi: number;
  reportRate: number;
  activeProfile: number;
}

export interface DeviceSnapshot {
  device: DeviceSummary;
  capabilities: MouseCapabilities;
  configuration: MouseConfiguration;
}

export interface MouseDeviceSession extends DeviceSnapshot {
  connectionState: ConnectionState;
  dirty: boolean;
  saving: boolean;
  errorMessage: string;
}
