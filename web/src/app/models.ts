import type { DeviceKind, DeviceSessionSnapshot } from '@gx-gaming/device-contracts';
import type { MouseCapabilities, MouseConfiguration } from '@gx-gaming/mouse-model';

export interface DeviceCatalogItem {
  kind: DeviceKind;
  index: string;
  title: string;
  subtitle: string;
  capabilityLabel: string;
  status: 'available' | 'planned';
}
export type MouseModule = 'performance' | 'buttons' | 'macros' | 'lighting' | 'profiles' | 'device';
export type MouseDeviceSession = DeviceSessionSnapshot<MouseConfiguration, MouseCapabilities>;
