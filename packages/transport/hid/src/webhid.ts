import {
  createReportChannel,
  type HidBackend,
  type HidReport,
  type ReportChannel,
} from './index.js';

interface NativeCollection {
  usagePage: number;
  usage: number;
  inputReports: readonly { reportId: number }[];
  outputReports: readonly { reportId: number }[];
  featureReports: readonly { reportId: number }[];
  children?: readonly NativeCollection[];
}
interface NativeDevice extends EventTarget {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: readonly NativeCollection[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(id: number, data: Uint8Array): Promise<void>;
  sendFeatureReport(id: number, data: Uint8Array): Promise<void>;
  receiveFeatureReport(id: number): Promise<DataView>;
}
export interface HidDeviceFilter {
  vendorId?: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
}
/** Injection point for a platform adapter or tests; handles remain private to the host. */
export interface BrowserHidApi extends EventTarget {
  requestDevice(options: { filters: HidDeviceFilter[] }): Promise<NativeDevice[]>;
  getDevices(): Promise<NativeDevice[]>;
}
export interface HidCollectionDescriptor {
  usagePage: number;
  usage: number;
  inputReportIds: number[];
  outputReportIds: number[];
  featureReportIds: number[];
  children: HidCollectionDescriptor[];
}
export interface HidDeviceDescriptor {
  /** Ephemeral host-local ID, never a stable device UID. */
  id: string;
  vendorId: number;
  productId: number;
  productName: string;
  collections: HidCollectionDescriptor[];
}

const copyView = (data: DataView) =>
  new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
const describeCollection = (c: NativeCollection): HidCollectionDescriptor => ({
  usagePage: c.usagePage,
  usage: c.usage,
  inputReportIds: c.inputReports.map((r) => r.reportId),
  outputReportIds: c.outputReports.map((r) => r.reportId),
  featureReportIds: c.featureReports.map((r) => r.reportId),
  children: (c.children ?? []).map(describeCollection),
});

// All hosts in this adapter share native-handle ownership and cannot bypass a lease.
const owners = new WeakMap<NativeDevice, symbol>();

export function createWebHidHost(suppliedApi?: BrowserHidApi) {
  const api =
    suppliedApi ??
    (typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & { hid?: BrowserHidApi }).hid);
  const devices = new Map<string, NativeDevice>();
  const ids = new WeakMap<NativeDevice, string>();
  const channels = new Map<string, ReportChannel>();
  const opening = new Map<string, Promise<ReportChannel>>();
  const closing = new Map<string, Promise<void>>();
  let sequence = 0;
  const requireApi = (): BrowserHidApi => {
    if (!api) throw new Error('WebHID is not supported in this context');
    return api;
  };
  const describe = (device: NativeDevice): HidDeviceDescriptor => {
    let id = ids.get(device);
    if (!id) {
      id = `hid:${++sequence}`;
      ids.set(device, id);
      devices.set(id, device);
    }
    return {
      id,
      vendorId: device.vendorId,
      productId: device.productId,
      productName: device.productName,
      collections: device.collections.map(describeCollection),
    };
  };
  const open = (id: string): Promise<ReportChannel> => {
    const previous = channels.get(id);
    if (previous) return Promise.resolve(previous);
    const pending = opening.get(id);
    if (pending) return pending;
    const result = (async () => {
      const platform = requireApi();
      const device = devices.get(id);
      if (!device) throw new Error('Unknown HID device');
      await closing.get(id)?.catch(() => {});
      if (owners.has(device)) throw new Error('HID device is already owned by another host');
      const owner = Symbol('WebHID owner');
      owners.set(device, owner);
      const releaseOwner = () => {
        if (owners.get(device) === owner) owners.delete(device);
      };
      try {
        if (!device.opened) await device.open();
      } catch (error) {
        releaseOwner();
        throw error;
      }
      const inputs = new Set<(report: HidReport) => void>();
      const disconnects = new Set<() => void>();
      const input = (event: Event) => {
        const report = event as Event & { reportId: number; data: DataView };
        for (const listener of inputs)
          listener({ type: 'input', id: report.reportId, data: copyView(report.data) });
      };
      const disconnected = (event: Event) => {
        if ((event as Event & { device: NativeDevice }).device === device)
          for (const fn of [...disconnects]) fn();
      };
      device.addEventListener('inputreport', input);
      platform.addEventListener('disconnect', disconnected);
      const backend: HidBackend = {
        async send(report) {
          if (report.type === 'output') await device.sendReport(report.id, report.data);
          else await device.sendFeatureReport(report.id, report.data);
        },
        async readFeature(reportId) {
          return copyView(await device.receiveFeatureReport(reportId));
        },
        subscribe(listener) {
          inputs.add(listener);
          return () => {
            inputs.delete(listener);
          };
        },
        onDisconnect(listener) {
          disconnects.add(listener);
          return () => {
            disconnects.delete(listener);
          };
        },
        async close() {
          device.removeEventListener('inputreport', input);
          platform.removeEventListener('disconnect', disconnected);
          try {
            if (device.opened) await device.close();
          } finally {
            releaseOwner();
          }
        },
      };
      const channel = createReportChannel(backend);
      channels.set(id, channel);
      channel.onDisconnect(() => {
        channels.delete(id);
        const done = channel.close();
        closing.set(id, done);
        const clear = () => {
          if (closing.get(id) === done) closing.delete(id);
        };
        void done.then(clear, clear);
      });
      return channel;
    })();
    opening.set(id, result);
    void result.then(
      () => opening.delete(id),
      () => opening.delete(id),
    );
    return result;
  };
  return {
    supported: Boolean(api),
    onDevicesChanged(listener: () => void) {
      const notify = () => listener();
      api?.addEventListener('connect', notify);
      api?.addEventListener('disconnect', notify);
      return () => {
        api?.removeEventListener('connect', notify);
        api?.removeEventListener('disconnect', notify);
      };
    },
    async requestDevices(filters: readonly HidDeviceFilter[]) {
      if (filters.length === 0 || filters.some((filter) => Object.keys(filter).length === 0))
        throw new Error('Explicit HID device filters are required');
      return (
        await requireApi().requestDevice({ filters: filters.map((filter) => ({ ...filter })) })
      ).map(describe);
    },
    async authorizedDevices() {
      return (await requireApi().getDevices()).map(describe);
    },
    open,
  };
}
