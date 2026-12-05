import {
  createDeviceManager,
  createDeviceSession,
  type DeviceSession,
} from '@gx-gaming/device-runtime';
import {
  createWebHidHost,
  type HidCollectionDescriptor,
  type HidDeviceDescriptor,
} from '@gx-gaming/hid/webhid';
import { Command, createGxClient, type GxClient } from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import { createSimulatedGxMice } from '@gx-gaming/gx-mouse/simulator';
import type { DeviceDefinition } from '@gx-gaming/device-contracts';
import type { MouseButtonId, MouseCapabilities, MouseConfiguration } from '@gx-gaming/mouse-model';
import { previewForUsbName, type ProductId } from '../features/orbit/devices';

export interface ConnectionSettings {
  vendorId: number;
  productId: number;
  usagePage: number;
  usage: number;
  controls: Record<MouseButtonId, number>;
}
export const defaultConnectionSettings = (): ConnectionSettings => structuredClone(sdkMousePreset);
export function validateConnectionSettings(value: unknown): ConnectionSettings {
  if (!value || typeof value !== 'object') throw new Error('Invalid connection settings');
  const settings = structuredClone(value) as ConnectionSettings;
  for (const key of ['vendorId', 'productId', 'usagePage', 'usage'] as const) {
    if (!Number.isInteger(settings[key]) || settings[key] < 0 || settings[key] > 65535)
      throw new Error(`Invalid ${key}`);
  }
  const controls = settings.controls;
  if (!controls || typeof controls !== 'object') throw new Error('Invalid control IDs');
  const keys = ['left', 'right', 'middle', 'back', 'forward'] as const;
  if (
    Object.keys(controls).length !== 5 ||
    keys.some(
      (key) => !Number.isInteger(controls[key]) || controls[key] < 0 || controls[key] > 65535,
    ) ||
    new Set(Object.values(controls)).size !== 5
  )
    throw new Error('Control IDs must be distinct integers');
  return settings;
}
function endpoint(
  collections: readonly HidCollectionDescriptor[],
  settings: ConnectionSettings,
): boolean {
  return collections.some(
    (collection) =>
      (collection.usagePage === settings.usagePage &&
        collection.usage === settings.usage &&
        collection.inputReportIds.includes(0) &&
        collection.outputReportIds.includes(0)) ||
      endpoint(collection.children, settings),
  );
}

/** The app owns connection factories; pages receive only device sessions and settings. */
type HidHost = ReturnType<typeof createWebHidHost>;
export function createAppDriver(
  options: {
    host?: Pick<HidHost, 'supported' | 'requestDevices' | 'open'> &
      Partial<Pick<HidHost, 'authorizedDevices' | 'onDevicesChanged'>>;
    demo?: boolean;
  } = {},
) {
  const host = options.host ?? createWebHidHost();
  const opening = new Map<string, Promise<string[]>>();
  const manuallyClosed = new Set<string>();
  let previews = new Map<string, ProductId>();
  let reportPresence: (items: ReadonlyMap<string, ProductId>, waiting: boolean) => void = () => {};
  function updatePreviews(
    devices: readonly HidDeviceDescriptor[],
    settings: ConnectionSettings,
    replace: boolean,
  ) {
    const next = replace ? new Map<string, ProductId>() : new Map(previews);
    for (const device of devices) {
      const product =
        device.vendorId === settings.vendorId && previewForUsbName(device.productName);
      if (product) next.set(device.id, product);
      else next.delete(device.id);
    }
    previews = next;
    publishPresence();
  }
  let stopDiscovery = () => {};
  const manager = createDeviceManager<MouseConfiguration, MouseCapabilities>();
  const links = new Map<string, { client: GxClient; uids: Set<string> }>();
  const clients = new Set<GxClient>();
  let disposed = false,
    initialized = false;
  const waitingForTargets = () => [...links.values()].some((link) => link.uids.size === 0);
  function publishPresence() {
    if (!disposed) reportPresence(previews, waitingForTargets());
  }
  const attach = async (
    key: string,
    client: GxClient,
    definitions: DeviceDefinition<MouseConfiguration, MouseCapabilities>[],
    source: 'demo' | 'hid',
  ) => {
    if (disposed) throw new Error('Device manager is closed');
    const previous = links.get(key);
    const uids = previous?.uids ?? new Set<string>();
    const added: string[] = [];
    const replaced: DeviceSession<MouseConfiguration, MouseCapabilities>[] = [];
    for (const definition of definitions) {
      const existing = manager.getSession(definition.device.uid);
      if (existing?.getSnapshot().connectionState === 'ready' && !uids.has(definition.device.uid))
        throw new Error('This UID is already connected through another link');
    }
    try {
      for (const definition of definitions) {
        if (disposed) throw new Error('Device manager is closed');
        const existing = manager.getSession(definition.device.uid);
        if (existing?.getSnapshot().connectionState === 'ready' && uids.has(definition.device.uid))
          continue;
        const recovered = existing?.getSnapshot();
        if (existing) {
          replaced.push(existing);
          await manager.remove(definition.device.uid);
        }
        definition.device.source = source;
        const session = createDeviceSession(definition);
        manager.add(session);
        added.push(session.uid);
        await session.connect();
        if (session.getSnapshot().connectionState !== 'ready')
          throw new Error('Device connection was interrupted');
        if (
          session.getSnapshot().configurationPersistence !== 'none' &&
          recovered &&
          (recovered.dirty || recovered.conflicted)
        ) {
          session.restoreDraft(recovered.configuration);
          if (recovered.writeMode !== 'preview' || session.getSnapshot().previewSupported)
            session.setWriteMode(recovered.writeMode);
        }
        uids.add(session.uid);
      }
      links.set(key, { client, uids });
      publishPresence();
      if (!previous) {
        client.onDisconnect(() => {
          if (links.get(key)?.client === client) links.delete(key);
          clients.delete(client);
          publishPresence();
        });
      }
      return definitions.map((definition) => definition.device.uid);
    } catch (error) {
      for (const uid of added) {
        await manager.remove(uid);
        uids.delete(uid);
      }
      for (const previous of replaced) if (!manager.getSession(previous.uid)) manager.add(previous);
      throw error;
    }
  };
  let demoOpening: Promise<void> | undefined;
  const openDemo = async () => {
    if (disposed) throw new Error('Device manager is closed');
    if (links.has('demo')) return;
    const demo = await createSimulatedGxMice();
    clients.add(demo.client);
    try {
      await attach('demo', demo.client, demo.definitions, 'demo');
    } catch (error) {
      clients.delete(demo.client);
      await demo.client.close();
      throw error;
    }
  };
  function loadDemo() {
    return (demoOpening ??= openDemo().finally(() => {
      demoOpening = undefined;
    }));
  }
  const matches = (device: HidDeviceDescriptor, settings: ConnectionSettings) =>
    device.vendorId === settings.vendorId &&
    device.productId === settings.productId &&
    endpoint(device.collections, settings);
  function connectDevice(device: HidDeviceDescriptor, settings: ConnectionSettings) {
    const pending = opening.get(device.id);
    if (pending) return pending;
    const connecting = (async () => {
      if (disposed) throw new Error('Device manager is closed');
      const existing = links.get(device.id);
      const client = existing?.client ?? createGxClient(await host.open(device.id));
      if (disposed) {
        await client.close();
        throw new Error('Device manager is closed');
      }
      clients.add(client);
      try {
        const definitions = await discoverGxMouseDefinitions(client, device, settings.controls);
        if (!definitions.length) {
          const info = await client.target(0).request(Command.GET_INFO, undefined);
          if (info.kind !== 3) throw new Error('No supported mouse target was found');
        }
        return await attach(device.id, client, definitions, 'hid');
      } catch (error) {
        if (!existing) {
          clients.delete(client);
          await client.close();
        }
        throw error;
      }
    })().finally(() => opening.delete(device.id));
    opening.set(device.id, connecting);
    return connecting;
  }
  return {
    manager,
    webHidSupported: host.supported,
    loadDemo,
    get waitingForTargets() {
      return waitingForTargets();
    },
    async initialize(
      getSettings = defaultConnectionSettings,
      onError: (message: string) => void = () => {},
      onPresence: (items: ReadonlyMap<string, ProductId>, waiting: boolean) => void = () => {},
    ) {
      if (initialized || disposed) return;
      initialized = true;
      reportPresence = onPresence;
      async function scan() {
        if (!host.supported || !host.authorizedDevices || disposed) return;
        try {
          const allowed = await host.authorizedDevices();
          if (disposed) return;
          const settings = getSettings();
          updatePreviews(allowed, settings, true);
          for (const id of manuallyClosed) {
            if (!allowed.some((device) => device.id === id)) manuallyClosed.delete(id);
          }
          for (const device of allowed) {
            if (
              disposed ||
              previews.has(device.id) ||
              links.has(device.id) ||
              manuallyClosed.has(device.id) ||
              !matches(device, settings)
            )
              continue;
            try {
              await connectDevice(device, settings);
            } catch (error) {
              if (!disposed) onError(error instanceof Error ? error.message : String(error));
            }
          }
        } catch (error) {
          if (!disposed) onError(error instanceof Error ? error.message : String(error));
        }
      }
      // HID events can arrive while attach is publishing presence, before the
      // previous opening promise has settled. Enumerate each event after the
      // earlier scan finishes so reconnect cannot reuse that stale opening.
      let scanTail = Promise.resolve();
      const requestScan = () => (scanTail = scanTail.then(scan));
      stopDiscovery = host.onDevicesChanged?.(requestScan) ?? (() => {});
      await requestScan();
      if (options.demo !== false && !disposed) await loadDemo();
    },
    async pair(value: ConnectionSettings, mode: 'configure' | 'preview' = 'configure') {
      if (disposed) throw new Error('Device manager is closed');
      const settings = validateConnectionSettings(value);
      if (!host.supported)
        throw new Error(
          'WebHID is unavailable. Open this page in a supported browser using HTTPS or localhost.',
        );
      const selected = await host.requestDevices(
        mode === 'preview'
          ? [{ vendorId: settings.vendorId }]
          : [
              {
                vendorId: settings.vendorId,
                productId: settings.productId,
                usagePage: settings.usagePage,
                usage: settings.usage,
              },
            ],
      );
      if (disposed) throw new Error('Device manager is closed');
      updatePreviews(selected, settings, false);
      const connected: string[] = [];
      for (const device of selected) {
        if (disposed) throw new Error('Device manager is closed');
        if (previews.has(device.id)) {
          connected.push(device.id);
          continue;
        }
        if (mode === 'preview') throw new Error('请选择 GX MK、GX Headset 或 GX Mic。');
        if (!matches(device, settings))
          throw new Error('Selected device does not expose the configured HID endpoint');
        manuallyClosed.delete(device.id);
        const uids = await connectDevice(device, settings);
        // A verified receiver is a successful selection even before a mouse comes online.
        connected.push(...(uids.length ? uids : [device.id]));
      }
      return connected;
    },
    async rediscover(settings: ConnectionSettings) {
      if (disposed || !host.authorizedDevices) return;
      for (const device of await host.authorizedDevices()) {
        if (matches(device, settings) && !manuallyClosed.has(device.id)) {
          await links.get(device.id)?.client.close();
          await connectDevice(device, settings);
        }
      }
    },
    async disconnect(uid: string) {
      await manager.remove(uid);
      for (const [key, link] of links) {
        const removed = link.uids.delete(uid);
        if (removed && !link.uids.size) {
          if (key !== 'demo') manuallyClosed.add(key);
          links.delete(key);
          clients.delete(link.client);
          await link.client.close();
        }
      }
    },
    async dispose() {
      disposed = true;
      stopDiscovery();
      await manager.dispose();
      await Promise.allSettled([...clients].map((client) => client.close()));
      clients.clear();
      links.clear();
    },
  };
}
export type AppDriver = ReturnType<typeof createAppDriver>;
