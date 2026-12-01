import type { ReportChannel } from '@gx-gaming/hid';

/** Logical routing fields; widths, wire encoding and command allocations are not frozen. */
export interface MaintenanceRequest {
  domain: number;
  command: number;
  payload: Uint8Array;
}
export interface MaintenanceProtocol {
  request(message: MaintenanceRequest): Promise<Uint8Array>;
  close(): Promise<void>;
}
export type MaintenanceProtocolFactory = (channel: ReportChannel) => MaintenanceProtocol;
