import { describe, expect, it, vi } from 'vitest';
import { createWebHidHost } from '../src/webhid.js';

class NativeDevice extends EventTarget {
  opened = false;
  vendorId = 0x1234;
  productId = 0x5678;
  productName = 'Test fixture';
  collections = [
    {
      usagePage: 0xff00,
      usage: 1,
      inputReports: [{ reportId: 3 }],
      outputReports: [{ reportId: 4 }],
      featureReports: [{ reportId: 7 }],
      children: [],
    },
  ];
  writes: { type: string; id: number; data: number[] }[] = [];
  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
  }
  async sendReport(id: number, data: Uint8Array) {
    this.writes.push({ type: 'output', id, data: [...data] });
  }
  async sendFeatureReport(id: number, data: Uint8Array) {
    this.writes.push({ type: 'feature', id, data: [...data] });
  }
  async receiveFeatureReport() {
    return new DataView(new Uint8Array([0, 7, 11, 12, 0]).buffer, 1, 3);
  }
}

describe('WebHID platform adapter', () => {
  it('reports device changes without exposing native events and stops after unsubscribe', () => {
    const device = new NativeDevice();
    const api = Object.assign(new EventTarget(), {
      requestDevice: async () => [device],
      getDevices: async () => [device],
    });
    const host = createWebHidHost(api);
    const listener = vi.fn();
    const unsubscribe = host.onDevicesChanged(listener);
    api.dispatchEvent(Object.assign(new Event('connect'), { device }));
    api.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
    expect(listener.mock.calls).toEqual([[], []]);
    unsubscribe();
    api.dispatchEvent(Object.assign(new Event('connect'), { device }));
    api.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(device.opened).toBe(false);
    expect(device.writes).toEqual([]);
  });

  it('exposes opaque descriptors and sends only payload bytes to the native API', async () => {
    const device = new NativeDevice();
    const api = Object.assign(new EventTarget(), {
      requestDevice: async () => [device],
      getDevices: async () => [device],
    });
    const host = createWebHidHost(api);
    const [descriptor] = await host.requestDevices([{ vendorId: 0x1234 }]);
    expect(descriptor).toMatchObject({
      vendorId: 0x1234,
      productId: 0x5678,
      productName: 'Test fixture',
    });
    expect(descriptor!.collections[0]!.outputReportIds).toEqual([4]);
    const channel = await host.open(descriptor!.id);
    await channel.send({ type: 'output', id: 4, data: new Uint8Array([9, 10]) });
    await channel.send({ type: 'feature', id: 7, data: new Uint8Array([8]) });
    expect(device.writes).toEqual([
      { type: 'output', id: 4, data: [9, 10] },
      { type: 'feature', id: 7, data: [8] },
    ]);
    expect([...(await channel.readFeature(7))]).toEqual([7, 11, 12]);
    await channel.close();
    expect(device.opened).toBe(false);
  });

  it('copies input views and invalidates channels when their device disconnects', async () => {
    const device = new NativeDevice();
    const api = Object.assign(new EventTarget(), {
      requestDevice: async () => [device],
      getDevices: async () => [device],
    });
    const host = createWebHidHost(api);
    const [descriptor] = await host.authorizedDevices();
    const channel = await host.open(descriptor!.id);
    const seen: number[][] = [];
    channel.subscribe((report) => seen.push([...report.data]));
    const bytes = new Uint8Array([0, 4, 5, 0]);
    device.dispatchEvent(
      Object.assign(new Event('inputreport'), {
        reportId: 3,
        data: new DataView(bytes.buffer, 1, 2),
      }),
    );
    bytes[1] = 99;
    expect(seen).toEqual([[4, 5]]);
    api.dispatchEvent(Object.assign(new Event('disconnect'), { device }));
    await expect(channel.readFeature(7)).rejects.toThrow(/closed/i);
  });

  it('reserves a native handle across hosts so exclusive access cannot be bypassed', async () => {
    const device = new NativeDevice();
    const api = Object.assign(new EventTarget(), {
      requestDevice: async () => [device],
      getDevices: async () => [device],
    });
    const a = createWebHidHost(api);
    const b = createWebHidHost(api);
    const [first] = await a.authorizedDevices();
    const [second] = await b.authorizedDevices();
    const channel = await a.open(first!.id);
    const lease = await channel.acquireExclusive();
    await expect(b.open(second!.id)).rejects.toThrow(/owned/i);
    expect(device.writes).toEqual([]);
    await lease.release();
    await channel.close();
    const next = await b.open(second!.id);
    await next.send({ type: 'output', id: 4, data: new Uint8Array([2]) });
    expect(device.writes).toHaveLength(1);
    await next.close();
  });

  it('can reopen a handle after a native close failure has cleared', async () => {
    const device = new NativeDevice();
    const api = Object.assign(new EventTarget(), {
      requestDevice: async () => [device],
      getDevices: async () => [device],
    });
    const host = createWebHidHost(api);
    const [descriptor] = await host.authorizedDevices();
    const channel = await host.open(descriptor!.id);
    vi.spyOn(device, 'close').mockRejectedValueOnce(new Error('Platform close failed'));
    await expect(channel.close()).rejects.toThrow('Platform close failed');
    const recovered = await host.open(descriptor!.id);
    expect(recovered).not.toBe(channel);
    await recovered.send({ type: 'output', id: 4, data: new Uint8Array([2]) });
    await recovered.close();
    expect(device.opened).toBe(false);
  });
});
