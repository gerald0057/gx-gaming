import type { DeviceSnapshot, DeviceSummary, MouseConfiguration } from '../device/models';

export interface DeviceTransport {
  readonly descriptor: DeviceSummary;
  connect(): Promise<DeviceSnapshot>;
  applyMouseConfiguration(configuration: MouseConfiguration): Promise<void>;
  commitMouseConfiguration(configuration: MouseConfiguration): Promise<MouseConfiguration>;
  disconnect(): Promise<void>;
}
