import type { MaintenanceProtocol } from '@gx-gaming/maintenance-protocol';

export interface OtaProgress {
  stage: 'entering' | 'transferring' | 'verifying' | 'reconnecting';
  transferredBytes: number;
  totalBytes: number;
}
/** The firmware-specific implementation must define ENTER_OTA, image validation and responses. */
export interface OtaService {
  upgrade(image: Uint8Array, progress?: (value: OtaProgress) => void): Promise<void>;
}
export type OtaServiceFactory = (protocol: MaintenanceProtocol) => OtaService;
