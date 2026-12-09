import type { ReportChannel } from '@gx-gaming/hid';

/** Logical configuration operations. Wire encoding belongs to a supplied protocol implementation. */
export interface BusinessConfigurationPort<T> {
  read(source?: 'ram' | 'flash'): Promise<T>;
  apply(configuration: T, options?: { preview?: boolean; base?: T }): Promise<void>;
  commit(configuration: T): Promise<T>;
  reset?(options?: { preview?: boolean; base?: T; scope?: string }): Promise<T>;
}

export type BusinessProtocolFactory<T> = (channel: ReportChannel) => BusinessConfigurationPort<T>;

export class ConfigurationConflictError extends Error {
  constructor() {
    super('Device configuration changed. Reload the device or explicitly save this draft.');
    this.name = 'ConfigurationConflictError';
  }
}
