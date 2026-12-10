import type { DeviceKind, DeviceSummary } from '@gx-gaming/device-contracts';
import { DETAIL_BREATH_MS, HOVER_BREATH_MS } from './lighting.js';

export type ProductId = 'gx-mouse' | 'gx-mk' | 'gx-headset' | 'gx-mic';
export interface ModelLight {
  mode: string;
  color: string;
  brightness: number;
  periodMs?: number;
}
export interface Product {
  id: ProductId;
  kind: DeviceKind;
  name: string;
  models: string[];
  type: string;
  upcoming?: boolean;
  defaultLight?: ModelLight;
}
const defaultGearLight: ModelLight = {
  mode: 'breathing',
  color: '#64e6c5',
  brightness: 0.8,
  periodMs: DETAIL_BREATH_MS,
};

export const devices: Product[] = [
  {
    id: 'gx-mouse',
    kind: 'mouse',
    name: 'GX Mouse',
    models: ['GX-M1', 'GX-M2W'],
    type: '电竞鼠标',
    defaultLight: defaultGearLight,
  },
  {
    id: 'gx-mk',
    kind: 'keyboard',
    name: 'GX MK',
    models: [],
    type: '三模机械键盘',
    defaultLight: defaultGearLight,
  },
  {
    id: 'gx-headset',
    kind: 'headset',
    name: 'GX Headset',
    models: [],
    type: '电竞耳机 · 敬请期待',
    upcoming: true,
  },
  {
    id: 'gx-mic',
    kind: 'wireless-mic',
    name: 'GX Mic',
    models: [],
    type: '无线麦克风 · 敬请期待',
    upcoming: true,
    defaultLight: { mode: 'breathing', color: '#64e6c5', brightness: 1, periodMs: HOVER_BREATH_MS },
  },
];

function matchesModel(product: Product, value: string) {
  const name = value.trim().toLowerCase();
  return [product.name, product.id, ...product.models].some((id) => id.toLowerCase() === name);
}

// Model aliases come from the driver. Several physical UIDs can share one render.
export function productForDevice(device: DeviceSummary) {
  return devices.find(
    (product) =>
      product.kind === device.kind &&
      (matchesModel(product, device.model) || matchesModel(product, device.sku)),
  );
}

// These models have no configuration session. Their exact USB product name
// identifies their showroom model without opening the HID interface.
export function previewForUsbName(name: string) {
  return devices.find((product) => product.kind !== 'mouse' && matchesModel(product, name))?.id;
}
