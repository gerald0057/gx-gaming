import { devices, type ProductId } from './devices';

export interface OrbitRoute {
  product: ProductId;
  studio: boolean;
  instance: string;
}
export function readOrbitRoute(url: URL): OrbitRoute {
  const legacy = url.hash.match(/^#\/devices\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/);
  const legacyProduct = legacy && devices.find((device) => device.kind === legacy[1]);
  if (legacyProduct)
    return {
      product: legacyProduct.id,
      studio: true,
      instance: legacy[2] ?? '',
    };
  const product =
    devices.find((device) => device.id === url.searchParams.get('device'))?.id ?? 'gx-mouse';
  const studio = url.searchParams.get('view') === 'studio';
  return {
    product,
    studio,
    instance: url.searchParams.get('instance') ?? '',
  };
}
export function writeOrbitRoute(route: OrbitRoute, push = false) {
  const url = new URL(location.href);
  if (url.hash.startsWith('#/devices/')) url.hash = '';
  url.searchParams.set('device', route.product);
  url.searchParams.delete('module');
  for (const [key, value] of [
    ['view', route.studio ? 'studio' : ''],
    ['instance', route.instance],
  ] as const) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (push) history.pushState({ ...history.state, gxFromOrbit: true }, '', url);
  else history.replaceState(history.state, '', url);
}
