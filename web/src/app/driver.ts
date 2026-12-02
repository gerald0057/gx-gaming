import {
  createDeviceManager,
  createDeviceSession,
  type DeviceSession,
} from '@gx-gaming/device-runtime';
import { createWebHidHost, type HidCollectionDescriptor } from '@gx-gaming/hid/webhid';
import { createGxClient, type GxClient } from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import { createSimulatedGxMice } from '@gx-gaming/gx-mouse/simulator';
import type { DeviceDefinition } from '@gx-gaming/device-contracts';
import type { MouseButtonId, MouseCapabilities, MouseConfiguration } from '@gx-gaming/mouse-model';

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
export function createAppDriver(
  options: {
    host?: Pick<ReturnType<typeof createWebHidHost>, 'supported' | 'requestDevices' | 'open'>;
    demo?: boolean;
  } = {},
) {
  const host = options.host ?? createWebHidHost();
  const manager = createDeviceManager<MouseConfiguration, MouseCapabilities>();
  const links = new Map<string, { client: GxClient; uids: Set<string> }>();
  const clients = new Set<GxClient>();
  let disposed = false,
    initialized = false;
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
        if (recovered && (recovered.dirty || recovered.conflicted)) {
          session.restoreDraft(recovered.configuration);
          if (recovered.writeMode !== 'preview' || session.getSnapshot().previewSupported)
            session.setWriteMode(recovered.writeMode);
        }
        uids.add(session.uid);
      }
      links.set(key, { client, uids });
      client.onDisconnect(() => {
        if (links.get(key)?.client === client) links.delete(key);
        clients.delete(client);
      });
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
  const loadDemo = async () => {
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
  return {
    manager,
    webHidSupported: host.supported,
    loadDemo,
    async initialize() {
      if (initialized || disposed) return;
      initialized = true;
      if (options.demo !== false) await loadDemo();
    },
    async pair(value: ConnectionSettings) {
      if (disposed) throw new Error('Device manager is closed');
      const settings = validateConnectionSettings(value);
      if (!host.supported)
        throw new Error(
          'WebHID is unavailable. Open this page in a supported browser using HTTPS or localhost.',
        );
      const selected = await host.requestDevices([
        {
          vendorId: settings.vendorId,
          productId: settings.productId,
          usagePage: settings.usagePage,
          usage: settings.usage,
        },
      ]);
      const uids: string[] = [];
      for (const device of selected) {
        if (disposed) throw new Error('Device manager is closed');
        if (
          device.vendorId !== settings.vendorId ||
          device.productId !== settings.productId ||
          !endpoint(device.collections, settings)
        )
          throw new Error('Selected device does not expose the configured HID endpoint');
        const existing = links.get(device.id);
        const client = existing?.client ?? createGxClient(await host.open(device.id));
        clients.add(client);
        try {
          const definitions = await discoverGxMouseDefinitions(client, device, settings.controls);
          if (!definitions.length) throw new Error('No supported mouse target was found');
          uids.push(...(await attach(device.id, client, definitions, 'hid')));
        } catch (error) {
          if (!existing) {
            clients.delete(client);
            await client.close();
          }
          throw error;
        }
      }
      return uids;
    },
    async disconnect(uid: string) {
      await manager.remove(uid);
      for (const [key, link] of links) {
        link.uids.delete(uid);
        if (!link.uids.size) {
          links.delete(key);
          clients.delete(link.client);
          await link.client.close();
        }
      }
    },
    async dispose() {
      disposed = true;
      await manager.dispose();
      await Promise.allSettled([...clients].map((client) => client.close()));
      clients.clear();
      links.clear();
    },
  };
}
export type AppDriver = ReturnType<typeof createAppDriver>;
