import type { DeviceSnapshot, MouseConfiguration } from '../device/models';

export interface DeviceTransport {
  connect(): Promise<DeviceSnapshot>;
  applyMouseConfiguration(configuration: MouseConfiguration): Promise<void>;
  commitMouseConfiguration(configuration: MouseConfiguration): Promise<MouseConfiguration>;
  disconnect(): Promise<void>;
}
