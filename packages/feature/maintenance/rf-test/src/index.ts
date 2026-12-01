import type { MaintenanceProtocol } from '@gx-gaming/maintenance-protocol';

/** Parameters and statistics are supplied by the selected device's private RF command set. */
export interface RfTestService<TParameters, TStatistics> {
  start(parameters: TParameters): Promise<void>;
  readStatistics(): Promise<TStatistics>;
  stop(): Promise<void>;
}
export type RfTestServiceFactory<TParameters, TStatistics> = (
  protocol: MaintenanceProtocol,
) => RfTestService<TParameters, TStatistics>;
