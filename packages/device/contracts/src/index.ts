import type { ConfigurationService } from '@gx-gaming/configuration';

export type DeviceKind = 'mouse' | 'keyboard' | 'wireless-mic' | 'headset';

export type ConnectionState = 'connecting' | 'ready' | 'disconnected' | 'error';
export type ConnectionMode = 'wired' | 'wireless-2.4g' | 'bluetooth';

export interface DeviceSummary {
  id: string;
  uid: string;
  serialNumber: string;
  kind: DeviceKind;
  name: string;
  model: string;
  sku: string;
  firmwareVersion: string;
  hardwareVersion: string;
  bootloaderVersion: string;
  protocolVersion: string;
  schemaVersion: number;
  usbVid: number;
  usbPid: number;
  connectionMode: ConnectionMode;
  available: boolean;
  source?: 'demo' | 'hid';
}

export interface BatteryStatus {
  percent: number | null;
  charge: 'unknown' | 'discharging' | 'charging' | 'full';
}
export interface DeviceStatus {
  battery?: BatteryStatus;
}

export type ConfigurationWriteMode = 'immediate' | 'preview';

export type DeviceMode = 'normal' | 'preparing' | 'ota' | 'rf-test' | 'recovering';
export interface DeviceSnapshot<TConfiguration, TCapabilities> {
  device: DeviceSummary;
  capabilities: TCapabilities;
  configuration: TConfiguration;
}
export interface DeviceSessionSnapshot<TConfiguration, TCapabilities> extends DeviceSnapshot<
  TConfiguration,
  TCapabilities
> {
  deviceConfiguration: TConfiguration | null;
  configurationPersistence?: 'flash' | 'none';
  commandAcknowledged?: boolean;
  status?: DeviceStatus;
  connectionState: ConnectionState;
  mode: DeviceMode;
  dirty: boolean;
  saving: boolean;
  errorMessage: string;
  revision: number;
  writeMode: ConfigurationWriteMode;
  previewSupported: boolean;
  conflicted: boolean;
}
export interface DeviceDefinition<TConfiguration, TCapabilities> {
  device: DeviceSummary;
  capabilities: TCapabilities;
  configuration: ConfigurationService<TConfiguration>;
  /** Model-owned equality; configurations must support structuredClone. */
  isConfigurationEqual(left: TConfiguration, right: TConfiguration): boolean;
  createDefaultConfiguration(): TConfiguration;
  /** Opt in to replacing unsent idempotent updates; false creates a FIFO barrier. */
  canCoalesceUpdate?(previous: TConfiguration, next: TConfiguration): boolean;
  previewSupported?: boolean;
  configurationPersistence?: 'flash' | 'none';
  readStatus?(): Promise<DeviceStatus>;
  onStatusChanged?(listener: (status: DeviceStatus) => void): () => void;
  onConfigurationChanged?(listener: () => void): () => void;
  onDisconnect?(listener: (error: Error) => void): () => void;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}
