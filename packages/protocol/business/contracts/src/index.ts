import type { ReportChannel } from '@gx-gaming/hid';

/** Logical configuration operations. Wire encoding belongs to a supplied protocol implementation. */
export interface BusinessConfigurationPort<T> {
  read(): Promise<T>;
  apply(configuration: T): Promise<void>;
  commit(configuration: T): Promise<T>;
}

export type BusinessProtocolFactory<T> = (channel: ReportChannel) => BusinessConfigurationPort<T>;
