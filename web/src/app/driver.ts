import { createDeviceManager, createDeviceSession } from '@gx-gaming/device-runtime';
import {
  createWebHidHost,
  type HidCollectionDescriptor,
  type HidDeviceDescriptor,
} from '@gx-gaming/hid/webhid';
import { Command, createGxClient, type GxClient } from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import type { DeviceDefinition } from '@gx-gaming/device-contracts';
import type { MouseCapabilities, MouseConfiguration } from '@gx-gaming/mouse-model';
import { devices, previewForUsbName, type ProductId } from '../features/orbit/devices';
import { shortUid } from './device-label';

export interface DeviceChoice {
  id: string;
  name: string;
  detail?: string;
}
export interface ConnectionPresence {
  sources: DeviceChoice[];
  recognized: ReadonlyMap<string, ProductId>;
  waiting: boolean;
  targetChoices: DeviceChoice[];
  targetSource: string;
}
export type ConnectionResult =
  | { kind: 'selected'; product: ProductId; instance: string }
  | { kind: 'sources' | 'targets' | 'waiting' | 'cancelled' };
type HidHost = ReturnType<typeof createWebHidHost>;
type MouseDefinition = DeviceDefinition<MouseConfiguration, MouseCapabilities>;
type Link = { client: GxClient; definitions: MouseDefinition[]; attached: Set<string> };
const receiverProductId = 0x1000;

function endpoint(collections: readonly HidCollectionDescriptor[]): boolean {
  return collections.some(
    (c) =>
      (c.usagePage === sdkMousePreset.usagePage &&
        c.usage === sdkMousePreset.usage &&
        c.inputReportIds.includes(0) &&
        c.outputReportIds.includes(0)) ||
      endpoint(c.children),
  );
}
function identify(device: HidDeviceDescriptor): ProductId | 'receiver' | undefined {
  if (device.vendorId !== sdkMousePreset.vendorId) return;
  if (device.productId === sdkMousePreset.productId || device.productId === receiverProductId) {
    if (endpoint(device.collections))
      return device.productId === receiverProductId ? 'receiver' : 'gx-mouse';
    return;
  }
  return previewForUsbName(device.productName);
}
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createAppDriver(
  options: {
    host?: Pick<HidHost, 'supported' | 'requestDevices' | 'open'> &
      Partial<Pick<HidHost, 'authorizedDevices' | 'onDevicesChanged'>>;
  } = {},
) {
  const host = options.host ?? createWebHidHost();
  const manager = createDeviceManager<MouseConfiguration, MouseCapabilities>();
  const sources = new Map<string, HidDeviceDescriptor>();
  const recognized = new Map<string, ProductId>();
  const links = new Map<string, Link>();
  const opening = new Map<string, Promise<Link>>();
  const attaching = new Map<string, { link: Link; task: Promise<ConnectionResult> }>();
  // The physical source is ephemeral. Only a verified target UID can recover a draft or a session.
  const selected = new Map<string, Set<string>>();
  const waiting = new Set<string>();
  let targetSource = '';
  let initialized = false;
  let disposed = false;
  let stopDiscovery = () => {};
  let onPresence: (presence: ConnectionPresence) => void = () => {};
  let onError: (message: string) => void = () => {};

  function publish() {
    if (disposed) return;
    const choices: DeviceChoice[] = [...sources.values()].map((device) => {
      const model = identify(device);
      const name = model === 'receiver' ? 'GX 接收器' : devices.find((d) => d.id === model)!.name;
      return { id: device.id, name, detail: device.productName === name ? '' : device.productName };
    });
    const labels = new Map<string, number>();
    for (const row of choices) {
      const key = row.name + '\n' + row.detail;
      const index = (labels.get(key) ?? 0) + 1;
      labels.set(key, index);
      if (index > 1) row.detail = [row.detail, `设备 ${index}`].filter(Boolean).join(' · ');
    }
    const definitions = links.get(targetSource)?.definitions ?? [];
    const targetUids = definitions.map(({ device }) => device.uid);
    onPresence({
      sources: choices,
      recognized: new Map(recognized),
      waiting: [...waiting].some((id) => links.has(id)),
      targetSource: definitions.length ? targetSource : '',
      targetChoices: definitions.map(({ device }, i) => ({
        id: device.uid,
        name: 'GX Mouse',
        detail: `鼠标 ${i + 1} · ${shortUid(device.uid, targetUids)}`,
      })),
    });
  }
  async function releaseUnused(id: string, link = links.get(id)) {
    if (targetSource === id || waiting.has(id) || link?.attached.size) return;
    if (!selected.get(id)?.size) selected.delete(id);
    if (link && links.get(id) === link) await link.client.close();
  }
  function dismissTargets() {
    const id = targetSource;
    if (!id) return;
    targetSource = '';
    // Keep the receiver if the user previously connected one of its mice.
    if (!selected.get(id)?.size)
      void releaseUnused(id).catch((error) => {
        if (!disposed) onError(errorMessage(error));
      });
    publish();
  }

  async function attach(id: string, link: Link, definition: MouseDefinition) {
    const uid = definition.device.uid;
    const pending = attaching.get(uid);
    if (pending) {
      if (pending.link !== link) throw new Error('这台鼠标正在通过其他连接使用。');
      return pending.task;
    }
    const task = openSession(id, link, definition).finally(() => attaching.delete(uid));
    attaching.set(uid, { link, task });
    return task;
  }
  async function openSession(
    id: string,
    link: Link,
    definition: MouseDefinition,
  ): Promise<ConnectionResult> {
    const { device } = definition;
    const previous = manager.getSession(device.uid);
    const recovered = previous?.getSnapshot();
    if (recovered?.connectionState === 'ready') {
      if (!link.attached.has(device.uid)) throw new Error('这台鼠标已通过其他连接使用。');
    } else {
      if (previous) await manager.remove(device.uid);
      definition.device.source = 'hid';
      const session = createDeviceSession(definition);
      try {
        manager.add(session);
        await session.connect().catch((cause) => {
          throw new Error('无法读取鼠标配置，请重新连接后再试。', { cause });
        });
        if (disposed || links.get(id) !== link || session.getSnapshot().connectionState !== 'ready')
          throw new Error('设备连接已中断，请重新选择。');
        if (
          session.getSnapshot().configurationPersistence !== 'none' &&
          recovered &&
          (recovered.dirty || recovered.conflicted)
        ) {
          session.restoreDraft(recovered.configuration);
          if (recovered.writeMode !== 'preview' || session.getSnapshot().previewSupported)
            session.setWriteMode(recovered.writeMode);
        }
      } catch (error) {
        if (manager.getSession(device.uid) === session) await manager.remove(device.uid);
        if (!disposed && previous && !manager.getSession(device.uid)) manager.add(previous);
        throw error;
      }
    }
    link.attached.add(device.uid);
    selected.get(id)?.add(device.uid);
    waiting.delete(id);
    if (targetSource === id) targetSource = '';
    publish();
    return { kind: 'selected', product: 'gx-mouse', instance: device.id };
  }
  async function resume(id: string) {
    const remembered = selected.get(id);
    const device = sources.get(id);
    if (!remembered || !device || disposed) return;
    const link = await discover(device);
    if (disposed || selected.get(id) !== remembered || links.get(id) !== link) return;
    const firstMouse = waiting.has(id) && remembered.size === 0;
    for (const definition of link.definitions)
      if (remembered.has(definition.device.uid) || (firstMouse && link.definitions.length === 1))
        await attach(id, link, definition);
    if (link.definitions.length) {
      waiting.delete(id);
      // If all previously selected UIDs vanished, let the user choose the replacement,
      // even when there is just one candidate.
      if ((firstMouse && link.definitions.length > 1) || (remembered.size && !link.attached.size))
        targetSource = id;
    } else {
      if (targetSource === id) targetSource = '';
      waiting.add(id);
    }
    publish();
  }
  function discover(device: HidDeviceDescriptor): Promise<Link> {
    const id = device.id;
    const active = links.get(id);
    if (active) return Promise.resolve(active);
    const pending = opening.get(id);
    if (pending) return pending;
    const operation = (async () => {
      const channel = await host.open(id).catch((cause) => {
        throw new Error('无法打开这台设备。请检查连接，并关闭其他正在使用它的驱动页面。', {
          cause,
        });
      });
      const client = createGxClient(channel);
      let disconnected = false;
      try {
        if (disposed) throw new Error('连接已关闭。');
        client.onDisconnect(() => {
          disconnected = true;
          if (links.get(id)?.client !== client) return;
          links.delete(id);
          publish();
        });
        const definitions = await discoverGxMouseDefinitions(
          client,
          device,
          sdkMousePreset.controls,
        ).catch((cause) => {
          throw new Error('无法识别这台设备。请确认设备已连接并支持 GX 网驱。', { cause });
        });
        if (
          !definitions.length &&
          (await client.target(0).request(Command.GET_INFO, undefined)).kind !== 3
        )
          throw new Error('未找到支持的鼠标或接收器。');
        if (disposed || disconnected) throw new Error('设备连接已中断，请重新选择。');
        const link = { client, definitions, attached: new Set<string>() };
        links.set(id, link);
        return link;
      } catch (error) {
        await client.close();
        throw error;
      }
    })().finally(() => opening.delete(id));
    opening.set(id, operation);
    return operation;
  }
  let connectionQueue = Promise.resolve();
  function queueConnection(work: () => Promise<void>) {
    const next = connectionQueue.then(work);
    connectionQueue = next.catch(() => {});
    return next;
  }
  async function connectSource(id: string): Promise<ConnectionResult> {
    const device = sources.get(id);
    const product = device && identify(device);
    if (!device || !product || disposed) throw new Error('设备已不可用，请重新选择。');
    if (targetSource !== id) dismissTargets();
    if (product !== 'receiver' && product !== 'gx-mouse') {
      recognized.set(id, product);
      publish();
      return { kind: 'selected', product, instance: '' };
    }
    const link = await discover(device);
    const remembered = selected.get(id) ?? new Set<string>();
    selected.set(id, remembered);
    if (!link.definitions.length) {
      waiting.add(id);
      publish();
      return { kind: 'waiting' };
    }
    const only = link.definitions.length === 1 ? link.definitions[0] : undefined;
    if (only && (!remembered.size || remembered.has(only.device.uid))) {
      try {
        return await attach(id, link, only);
      } catch (error) {
        await releaseUnused(id, link);
        throw error;
      }
    }
    targetSource = id;
    publish();
    return { kind: 'targets' };
  }

  return {
    manager,
    webHidSupported: host.supported,
    dismissTargets,
    connectSource,
    async selectTarget(id: string, uid: string) {
      const link = links.get(id);
      const target = link?.definitions.find((d) => d.device.uid === uid);
      if (targetSource !== id || !link || !target)
        throw new Error('鼠标已不在线，请重新选择设备。');
      return attach(id, link, target);
    },
    async initialize(
      presence: (presence: ConnectionPresence) => void = () => {},
      error: (message: string) => void = () => {},
    ) {
      if (initialized || disposed) return;
      initialized = true;
      onPresence = presence;
      onError = error;
      async function scan() {
        if (!host.supported || !host.authorizedDevices || disposed) return;
        try {
          const all = await host.authorizedDevices();
          if (disposed) return;
          sources.clear();
          for (const device of all) if (identify(device)) sources.set(device.id, device);
          for (const id of recognized.keys()) if (!sources.has(id)) recognized.delete(id);
          if (!sources.has(targetSource)) targetSource = '';
          publish();
          for (const id of selected.keys()) if (!links.has(id)) await resume(id);
        } catch (cause) {
          if (!disposed) onError(errorMessage(cause));
        }
      }
      const requestScan = () => queueConnection(scan);
      stopDiscovery = host.onDevicesChanged?.(requestScan) ?? (() => {});
      await requestScan();
    },
    rediscover() {
      return queueConnection(async () => {
        for (const id of selected.keys()) {
          if (!sources.has(id) || disposed) continue;
          await opening.get(id);
          const link = links.get(id);
          await Promise.all(
            [...attaching.values()]
              .filter((item) => item.link === link)
              .map((item) => item.task.catch(() => {})),
          );
          await link?.client.close();
          await resume(id);
        }
      });
    },
    async pair(): Promise<ConnectionResult> {
      if (disposed || !host.supported) throw new Error('请使用支持设备连接的浏览器打开此页面。');
      let picked: HidDeviceDescriptor[];
      try {
        picked = await host.requestDevices([{ vendorId: sdkMousePreset.vendorId }]);
      } catch (error) {
        if (error instanceof Error && error.name === 'NotFoundError') return { kind: 'cancelled' };
        throw new Error('无法使用浏览器的设备选择器，请检查网站的设备连接权限。', { cause: error });
      }
      if (!picked.length) return { kind: 'cancelled' };
      if (disposed) throw new Error('连接已关闭。');
      const supported = picked.filter((item) => identify(item));
      if (!supported.length) throw new Error('所选设备暂不受支持，请选择 GX 设备。');
      for (const device of supported) sources.set(device.id, device);
      publish();
      // Some composite devices expose more than one selectable interface.
      if (supported.length > 1) return { kind: 'sources' };
      return connectSource(supported[0]!.id);
    },
    async disconnect(uid: string) {
      await manager.remove(uid);
      for (const [id, uids] of selected) {
        links.get(id)?.attached.delete(uid);
        if (!uids.delete(uid) || uids.size) continue;
        selected.delete(id);
        waiting.delete(id);
        if (targetSource === id) targetSource = '';
        await links.get(id)?.client.close();
      }
      publish();
    },
    async dispose() {
      disposed = true;
      stopDiscovery();
      await Promise.allSettled(opening.values());
      await manager.dispose();
      await Promise.allSettled([...links.values()].map((link) => link.client.close()));
      links.clear();
    },
  };
}
export type AppDriver = ReturnType<typeof createAppDriver>;
