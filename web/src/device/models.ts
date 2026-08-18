export type DeviceKind = 'mouse' | 'keyboard' | 'audio';

export type ConnectionState = 'connecting' | 'ready' | 'disconnected' | 'error';

export interface DeviceSummary {
  id: string;
  kind: DeviceKind;
  name: string;
  model: string;
  firmwareVersion: string;
  available: boolean;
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
